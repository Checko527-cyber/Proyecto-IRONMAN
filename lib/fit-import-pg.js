// Only server-side repository. The real connection/role is deliberately not
// configured; staging is distinct from canonical session counts.
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const HASH=/^[a-f0-9]{64}$/;
const invalid=()=>new Error('importacion_fit_invalida');
const count=(x,max=200000)=>{
 if(!Number.isSafeInteger(x)||x<0||x>max)throw invalid();
 return x;
};
const value=(x,max)=>{
 if(x===null)return null;
 if(typeof x!=='number'||!Number.isFinite(x)||x<0||x>max)throw invalid();
 return x;
};
const disciplines=new Set(['bike','swim','run','other']);
const modes=new Set(['piscina','aguas_abiertas','natacion_no_especificada','bici_indoor','bici_exterior','bici_no_especificada','pista','cinta_o_indoor','carrera_exterior','carrera_no_especificada','otro','transicion']);
const UTC=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
function proyectar(g,i){
 const a=g?.auditoria;
 if(!g||g.index!==i||!disciplines.has(g.disciplina)||!modes.has(g.modalidad)||
    typeof g.startedAt!=='string'||!UTC.test(g.startedAt)||!Number.isFinite(Date.parse(g.startedAt))||
    new Date(g.startedAt).toISOString()!==g.startedAt||!['disponible','sin_muestras'].includes(a?.estado))throw invalid();
 const total=count(a.muestras),c=k=>count(a.cobertura?.[k]?.muestras,total);
 const gps=count(a.ruta?.muestras,total),segmentos=count(a.ruta?.segmentos,gps);
 return {i,disciplina:g.disciplina,modalidad:g.modalidad,fecha:g.startedAt,duration:value(g.durationS,172800),
   elapsed:value(g.elapsedS,172800),distance:value(g.distanceM,2000000),
   total,descartadas:count(a.descartadas),distancia:c('distanciaM'),pulso:c('pulso'),
   watts:c('potenciaW'),cadencia:c('cadencia'),altura:c('alturaM'),velocidad:c('velocidadMps'),
   balance:c('izquierdaPct'),gps,segmentos,tramos:count(a.ruta?.tramos,segmentos)};
}
export function crearRepositorioImportacionesFIT(sql){
 if(typeof sql!=='function'||typeof sql.begin!=='function')throw new TypeError('conexion_transaccional_requerida');
 return Object.freeze({async guardarImportacion(athlete,data){
   if(typeof athlete!=='string'||!UUID.test(athlete)||!data||!HASH.test(data.hash??'')||
      data.version!==1||data.origen!=='fit_original_atleta'||!Array.isArray(data.grupos)||
      !data.grupos.length||data.grupos.length>32)throw invalid();
   const grupos=data.grupos.map(proyectar),noAsignados=count(data.noAsignados);
   // All rows are projected before any SQL call: arbitrary object keys, raw FIT,
   // GPS coordinates and source IDs never become a SQL payload.
   return sql.begin(async tx=>{
     const [nueva]=await tx`INSERT INTO ironman_sport.fit_imports
       (athlete_id,sha256,schema_version,origin,session_count,unassigned_count)
       VALUES (${athlete},${data.hash},1,'fit_original_atleta',${grupos.length},${noAsignados})
       ON CONFLICT (athlete_id,sha256) DO NOTHING RETURNING sha256`;
     if(!nueva)return {duplicado:true};
     for(const g of grupos)await tx`INSERT INTO ironman_sport.fit_import_sessions
       (athlete_id,sha256,session_index,discipline,modality,started_at,duration_s,elapsed_s,distance_m,
        sample_count,discarded_count,distance_count,heart_rate_count,power_count,cadence_count,altitude_count,
        speed_count,balance_count,gps_count,gps_segments,gps_traversable_segments)
       VALUES (${athlete},${data.hash},${g.i},${g.disciplina},${g.modalidad},${g.fecha},${g.duration},${g.elapsed},${g.distance},
        ${g.total},${g.descartadas},${g.distancia},${g.pulso},${g.watts},${g.cadencia},${g.altura},${g.velocidad},
        ${g.balance},${g.gps},${g.segmentos},${g.tramos})`;
     return {duplicado:false};
   });
 }});
}
