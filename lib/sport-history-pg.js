import {normalizarSesion} from './sport-history-service.js';
// A verified original wins over other sources, but a null never overwrites a
// recorded value. Keep the source of each numeric field individually.
const RANK={fit_original_atleta:4,garmin_directo:3,mywhoosh_directo:2,intervals:1};
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const allowed=v=>Object.hasOwn(RANK,v);
function checkActor(v){if(typeof v!=='string'||!UUID.test(v))throw Error('atleta_invalido');}
const reemplazar=(prev,src,nuevo,fuente)=>nuevo!=null&&(prev==null||RANK[fuente]>=(RANK[src]??0));
export function fusionarCamposVerificados(prev,o){
 if(!allowed(prev.preferredSource)||!allowed(o.provider)||
    (prev.durationS!=null&&!allowed(prev.durationSource))||(prev.distanceM!=null&&!allowed(prev.distanceSource)))throw Error('historial_sin_linaje');
 const linaje=o.procedencia.linaje.join('>');
 const dur=reemplazar(prev.durationS,prev.durationSource,o.durationS,o.provider);
 const dist=reemplazar(prev.distanceM,prev.distanceSource,o.distanceM,o.provider);
 return {durationS:dur?o.durationS:prev.durationS,durationSource:dur?o.provider:prev.durationSource,durationLineage:dur?linaje:prev.durationLineage,
   distanceM:dist?o.distanceM:prev.distanceM,distanceSource:dist?o.provider:prev.distanceSource,distanceLineage:dist?linaje:prev.distanceLineage,
   preferredSource:RANK[o.provider]>RANK[prev.preferredSource]?o.provider:prev.preferredSource};
}
export function crearRepositorioDeportivo(sql){
 if(typeof sql!=='function'||typeof sql.begin!=='function')throw new TypeError('conexion_transaccional_requerida');
 return Object.freeze({
   async guardar(athleteId,observaciones){
     checkActor(athleteId);
     if(!Array.isArray(observaciones)||observaciones.length>100)throw Error('lote_invalido');
     // Recheck origin at persistence boundary. A mixed or restricted batch never
     // partially enters the store. All writers serialize by athlete.
     const datos=observaciones.map(normalizarSesion);
     if(!datos.length)return {sesiones:0,nuevas:0,pendientes:0};
     return sql.begin(async tx=>{
       await tx`SELECT pg_advisory_xact_lock(hashtextextended(${athleteId}::text,4271::bigint))`;
       const ids=new Set(), pendientes=new Set();
       let nuevas=0;
       // Stable ordering means the canonical candidate is predictable within
       // a batch; evidence, not input order, decides links.
       datos.sort((a,b)=>a.startedAt.localeCompare(b.startedAt)||RANK[b.provider]-RANK[a.provider]||a.externalId.localeCompare(b.externalId));
       for(const o of datos){
         const alias=o.provider+':'+o.externalId, key=o.identidad?.clave??null, lineage=o.procedencia.linaje.join('>');
         const [vinculo]=await tx`SELECT session_id AS id FROM ironman_sport.source_ids
          WHERE athlete_id=${athleteId} AND provider=${o.provider} AND external_id=${o.externalId}`;
         const [grabacion]=key?await tx`SELECT session_id AS id FROM ironman_sport.recording_keys
           WHERE athlete_id=${athleteId} AND recording_key=${key}`:[];
         if(vinculo&&grabacion&&vinculo.id!==grabacion.id)throw Error('identidad_de_sesion_en_conflicto');
         let id=vinculo?.id??grabacion?.id;
         if(!id){
           // Not identity: only a conservative review trigger. No canonical
           // merge on exact time, proximity, distance, or name.
           const [candidato]=await tx`SELECT id FROM ironman_sport.sessions
             WHERE athlete_id=${athleteId} AND discipline=${o.discipline}
             AND (started_at BETWEEN ${o.startedAt}::timestamptz - interval '180 seconds'
                                  AND ${o.startedAt}::timestamptz + interval '180 seconds'
               OR (duration_s IS NOT NULL AND ${o.durationS}::integer IS NOT NULL
                   AND started_at < ${o.startedAt}::timestamptz+make_interval(secs=>${o.durationS}::double precision)
                   AND started_at+make_interval(secs=>duration_s::double precision)>${o.startedAt}::timestamptz))
             LIMIT 1`;
           if(candidato){
             await tx`INSERT INTO ironman_sport.pending_observations
               (athlete_id,provider,external_id,discipline,started_at,duration_s,distance_m,lineage,reason)
               VALUES (${athleteId},${o.provider},${o.externalId},${o.discipline},${o.startedAt},${o.durationS},${o.distanceM},${lineage},'coincidencia_sin_identidad')
               ON CONFLICT (athlete_id,provider,external_id) DO NOTHING`;
             pendientes.add(alias);continue;
           }
           const [creada]=await tx`INSERT INTO ironman_sport.sessions
             (athlete_id,started_at,discipline,duration_s,distance_m,preferred_source,duration_source,distance_source,duration_lineage,distance_lineage)
             VALUES (${athleteId},${o.startedAt},${o.discipline},${o.durationS},${o.distanceM},${o.provider},
               ${o.durationS==null?null:o.provider},${o.distanceM==null?null:o.provider},${o.durationS==null?null:lineage},${o.distanceM==null?null:lineage}) RETURNING id`;
           id=creada.id;nuevas++;
         }else{
           const [prev]=await tx`SELECT discipline,duration_s AS "durationS",distance_m AS "distanceM",
             preferred_source AS "preferredSource",duration_source AS "durationSource",distance_source AS "distanceSource",duration_lineage AS "durationLineage",distance_lineage AS "distanceLineage"
             FROM ironman_sport.sessions WHERE athlete_id=${athleteId} AND id=${id}`;
           if(!prev||prev.discipline!==o.discipline)throw Error('identidad_de_sesion_en_conflicto');
           const f=fusionarCamposVerificados(prev,o);
           await tx`UPDATE ironman_sport.sessions
             SET duration_s=${f.durationS},distance_m=${f.distanceM},preferred_source=${f.preferredSource},
                 duration_source=${f.durationSource},distance_source=${f.distanceSource},duration_lineage=${f.durationLineage},distance_lineage=${f.distanceLineage},last_changed_at=now()
             WHERE athlete_id=${athleteId} AND id=${id}
             AND (duration_s,distance_m,preferred_source,duration_source,distance_source,duration_lineage,distance_lineage)
             IS DISTINCT FROM (${f.durationS},${f.distanceM},${f.preferredSource},${f.durationSource},${f.distanceSource},${f.durationLineage},${f.distanceLineage})`;
         }
         if(!vinculo)await tx`INSERT INTO ironman_sport.source_ids(athlete_id,provider,external_id,session_id,lineage)
           VALUES (${athleteId},${o.provider},${o.externalId},${id},${lineage})`;
         if(vinculo)await tx`UPDATE ironman_sport.source_ids SET lineage=${lineage},last_verified_at=now()
           WHERE athlete_id=${athleteId} AND provider=${o.provider} AND external_id=${o.externalId} AND lineage IS DISTINCT FROM ${lineage}`;
         if(key&&!grabacion)await tx`INSERT INTO ironman_sport.recording_keys(athlete_id,recording_key,session_id)
           VALUES (${athleteId},${key},${id})`;
         // Keep the pending audit trail instead of deleting it.
         await tx`UPDATE ironman_sport.pending_observations SET resolved_session_id=${id},resolved_at=now()
           WHERE athlete_id=${athleteId} AND provider=${o.provider} AND external_id=${o.externalId} AND resolved_session_id IS NULL`;
         pendientes.delete(alias);ids.add(id);
       }
       return {sesiones:ids.size,nuevas,pendientes:pendientes.size};
     });
   },
   async listar(athleteId,{desde,hasta}){
     checkActor(athleteId);
     return Array.from(await sql`SELECT id,started_at AS "startedAt",discipline,duration_s AS "durationS",
       distance_m AS "distanceM",preferred_source AS "preferredSource",duration_source AS "durationSource",
       distance_source AS "distanceSource" FROM ironman_sport.sessions
       WHERE athlete_id=${athleteId} AND started_at>=${desde} AND started_at<${hasta}
       AND preferred_source IN ('fit_original_atleta','intervals','garmin_directo','mywhoosh_directo')
       ORDER BY started_at DESC,id DESC LIMIT 200`);
   }
 });
}
