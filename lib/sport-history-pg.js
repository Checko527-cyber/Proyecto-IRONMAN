// Conexión reservada al backend. No importar desde código cliente.
export function crearRepositorioDeportivo(sql){
 if(typeof sql!=='function'||typeof sql.begin!=='function')throw new TypeError('Se requiere una conexión transaccional');
 return Object.freeze({
   async guardar(athleteId,observaciones){
     if(!observaciones.length)return {sesiones:0,nuevas:0};
     return sql.begin(async tx=>{
       // Todos los escritores del repositorio serializan por atleta, incluso si
       // entran a la vez observaciones de proveedores distintos.
       await tx`SELECT pg_advisory_xact_lock(hashtextextended(${athleteId}::text,4271::bigint))`;
       const ids=new Set();
       let nuevas=0;
       for(const o of observaciones){
         const vinculo=await tx`
           SELECT session_id AS id FROM ironman_sport.source_ids
            WHERE athlete_id=${athleteId} AND provider=${o.provider} AND external_id=${o.externalId}`;
         let id=vinculo[0]?.id;
         if(!id){
           const coincide=await tx`
             SELECT id FROM ironman_sport.sessions
              WHERE athlete_id=${athleteId} AND started_at=${o.startedAt} AND discipline=${o.discipline}`;
           id=coincide[0]?.id;
         }
         if(!id){
           const [creada]=await tx`
             INSERT INTO ironman_sport.sessions
                (athlete_id,started_at,discipline,duration_s,distance_m,preferred_source)
             VALUES (${athleteId},${o.startedAt},${o.discipline},${o.durationS},${o.distanceM},${o.provider})
             RETURNING id`;
           id=creada.id;
           nuevas++;
         }else{
           await tx`
             WITH entrada AS (
               SELECT ${o.provider}::text AS fuente,${o.durationS}::integer AS duracion,${o.distanceM}::integer AS distancia
             ), candidato AS (
               SELECT s.id,
                      CASE WHEN entrada.fuente='intervals' OR s.preferred_source='strava'
                           THEN coalesce(entrada.duracion,s.duration_s) ELSE coalesce(s.duration_s,entrada.duracion) END AS duracion,
                      CASE WHEN entrada.fuente='intervals' OR s.preferred_source='strava'
                           THEN coalesce(entrada.distancia,s.distance_m) ELSE coalesce(s.distance_m,entrada.distancia) END AS distancia,
                      CASE WHEN entrada.fuente='intervals' THEN entrada.fuente ELSE s.preferred_source END AS fuente
               FROM ironman_sport.sessions s CROSS JOIN entrada
               WHERE s.athlete_id=${athleteId} AND s.id=${id} AND s.discipline=${o.discipline}
             )
             UPDATE ironman_sport.sessions s SET duration_s=c.duracion,distance_m=c.distancia,preferred_source=c.fuente,
                last_changed_at=now()
               FROM candidato c WHERE s.id=c.id AND s.athlete_id=${athleteId}
                AND (s.duration_s,s.distance_m,s.preferred_source) IS DISTINCT FROM (c.duracion,c.distancia,c.fuente)`;
           // Un alias no puede cambiar de disciplina silenciosamente. La sesión
           // canónica conserva la hora original si la fuente retoca sus metadatos.
           const [identidad]=await tx`SELECT discipline FROM ironman_sport.sessions WHERE athlete_id=${athleteId} AND id=${id}`;
           if(identidad?.discipline!==o.discipline)throw new Error('identidad_de_sesion_en_conflicto');
         }
         if(!vinculo.length)await tx`
           INSERT INTO ironman_sport.source_ids(athlete_id,provider,external_id,session_id)
            VALUES (${athleteId},${o.provider},${o.externalId},${id})`;
         ids.add(id);
       }
       return {sesiones:ids.size,nuevas};
     });
   },
   async listar(athleteId,{desde,hasta}){
     const rows=await sql`SELECT id,started_at AS "startedAt",discipline,duration_s AS "durationS",
                       distance_m AS "distanceM",preferred_source AS "preferredSource"
                 FROM ironman_sport.sessions
                 WHERE athlete_id=${athleteId} AND started_at>=${desde} AND started_at<${hasta}
                 ORDER BY started_at DESC,id DESC LIMIT 200`;
     return Array.from(rows);
   },
 });
}
