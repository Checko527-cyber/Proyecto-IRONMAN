// Trusted backend adapter: only verified original FIT staging, only the
// authenticated athlete/window passed by crearHistorialDeportivo.
import {createHash} from 'node:crypto';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const HASH=/^[a-f0-9]{64}$/;
export function claveGrabacionFIT(hash,index){
 if(typeof hash!=='string'||!HASH.test(hash)||!Number.isInteger(index)||index<0||index>31)throw Error('identidad_fit_invalida');
 return createHash('sha256').update('ironman-original-fit:v1:'+hash+':'+index).digest('hex');
}
export function crearLectorStagingFIT(sql){
 if(typeof sql!=='function')throw Error('conexion_requerida');
 return async ({athleteId,desde,hasta})=>{
   if(typeof athleteId!=='string'||!UUID.test(athleteId)||
      typeof desde!=='string'||typeof hasta!=='string'||!Number.isFinite(Date.parse(desde))||!Number.isFinite(Date.parse(hasta))||
      Date.parse(hasta)<=Date.parse(desde)||Date.parse(hasta)-Date.parse(desde)>31*86400000)throw Error('lectura_no_autorizada');
   const rows=await sql`SELECT s.sha256,s.session_index AS "index",s.discipline,s.started_at AS "startedAt",
      s.duration_s AS "durationS",s.distance_m AS "distanceM"
      FROM ironman_sport.fit_import_sessions s JOIN ironman_sport.fit_imports f
        ON f.athlete_id=s.athlete_id AND f.sha256=s.sha256
      WHERE s.athlete_id=${athleteId} AND f.origin='fit_original_atleta' AND f.schema_version=1
        AND s.started_at>=${desde} AND s.started_at<${hasta} AND s.modality<>'transicion'
      ORDER BY s.started_at,s.sha256,s.session_index LIMIT 101`;
   if(rows.length>100)throw Error('ventana_fit_demasiado_amplia');
   return Array.from(rows,r=>({
     provider:'fit_original_atleta',externalId:r.sha256+':'+r.index,discipline:r.discipline,
     startedAt:new Date(r.startedAt).toISOString(),
     durationS:r.durationS!=null&&r.durationS>0?Math.max(1,Math.round(r.durationS)):null,
     distanceM:r.distanceM==null?null:Math.round(r.distanceM),
     procedencia:{origen:'fit_original_atleta',linaje:['fit_original_atleta'],verificada:true},
     identidad:{tipo:'grabacion_verificada',verificada:true,clave:claveGrabacionFIT(r.sha256,r.index)}
   }));
 };
}
