// Transport contract (not mounted in api/). GET only, explicit date range.
// No new frontend/login or production route is activated by this module.
import {extraerBearer} from './ironman-owner-auth.js';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const DATE=/^\d{4}-\d{2}-\d{2}$/;
const FUENTES=new Set(['fit_original_atleta','intervals','garmin_directo','mywhoosh_directo']);
const deportes=new Set(['bike','run','swim','other']);
const zona='America/Bogota',dia=86400000;
const bad=code=>Object.assign(new Error(code),{code});
function fecha(v){
 if(typeof v!=='string'||!DATE.test(v)||v<'2000-01-01'||v>'2100-12-31')throw bad('rango_invalido');
 const d=new Date(v+'T00:00:00.000Z');
 if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==v)throw bad('rango_invalido');
 return d;
}
export function rangoBogota(query){
 if(!query||Object.keys(query).some(k=>!['desde','hasta'].includes(k)))throw bad('rango_invalido');
 const a=fecha(query.desde),b=fecha(query.hasta);
 const days=(+b-+a)/dia+1;
 if(days<1||days>31)throw bad('rango_invalido');
 // Modern Colombia local day: start inclusive, next day after 'hasta' exclusive.
 return {desde:new Date(+a+5*3600000).toISOString(),hasta:new Date(+b+dia+5*3600000).toISOString(),
   desdeLocal:query.desde,hastaLocal:query.hasta,zona};
}
function dateTime(v){
 if(v==null)return null;
 // Require an instant, not a locale-dependent SQL timestamp string.
 if(!(v instanceof Date)&&(typeof v!=='string'||!/(?:Z|[+-]\d{2}:\d{2})$/i.test(v)))throw bad('respuesta_invalida');
 const d=new Date(v);if(!Number.isFinite(+d))throw bad('respuesta_invalida');
 return d.toISOString();
}
const medida=(v,min,max)=>{if(v==null)return null;if(!Number.isSafeInteger(v)||v<min||v>max)throw bad('respuesta_invalida');return v;};
function proyectar(raw,ventana){
 if(!raw||typeof raw.id!=='string'||!UUID.test(raw.id)||!deportes.has(raw.discipline)||!FUENTES.has(raw.preferredSource))throw bad('respuesta_invalida');
 const inicio=dateTime(raw.startedAt);
 if(inicio===null||inicio<ventana.desde||inicio>=ventana.hasta)throw bad('respuesta_invalida');
 const dur=medida(raw.durationS,1,172800),dist=medida(raw.distanceM,0,2000000);
 if((dur!==null&&!FUENTES.has(raw.durationSource))||(dist!==null&&!FUENTES.has(raw.distanceSource))||
    (dur===null&&raw.durationSource!=null)||(dist===null&&raw.distanceSource!=null))throw bad('respuesta_invalida');
 return {id:raw.id,disciplina:raw.discipline,inicioUtc:inicio,fechaLocal:new Date(Date.parse(inicio)-5*3600000).toISOString().slice(0,10),
   segundos:dur,metros:dist,fuente:raw.preferredSource,fuenteDuracion:raw.durationSource??null,fuenteDistancia:raw.distanceSource??null,
   cambioRegistradoUtc:dateTime(raw.lastChangedAt)};
}
export function prepararHistorialVisible(resultado,ventana){
 if(!resultado||!Array.isArray(resultado.rows)||resultado.rows.length>200||
    !Number.isSafeInteger(resultado.pendientes)||resultado.pendientes<0)throw bad('respuesta_invalida');
 const sesiones=resultado.rows.map(r=>proyectar(r,ventana));
 if(new Set(sesiones.map(x=>x.id)).size!==sesiones.length)throw bad('respuesta_invalida');
 let ultima=null;
 for(const s of sesiones)if(s.cambioRegistradoUtc&&(!ultima||s.cambioRegistradoUtc>ultima))ultima=s.cambioRegistradoUtc;
 const resumen=Object.fromEntries([...deportes].map(dep=>{
   const xs=sesiones.filter(x=>x.disciplina===dep);
   const conDur=xs.filter(x=>x.segundos!==null),conDist=xs.filter(x=>x.metros!==null);
   return [dep,{sesiones:xs.length,segundos:conDur.length?conDur.reduce((a,b)=>a+b.segundos,0):null,
     metros:conDist.length?conDist.reduce((a,b)=>a+b.metros,0):null,
     duracionCompleta:xs.length>0&&conDur.length===xs.length,distanciaCompleta:xs.length>0&&conDist.length===xs.length}];
 }));
 return {estado:sesiones.length?'historial_disponible':'sin_registros_guardados',
   periodo:{desde:ventana.desdeLocal,hasta:ventana.hastaLocal,zona},sesiones,resumen,
   pendientesRevision:resultado.pendientes,ultimoCambioGuardadoUtc:ultima,
   sincronizacionProveedor:'no_verificada_en_esta_lectura'};
}
export function crearConsumidorHistorial({verificarSesion,leerHistorial}){
 if(typeof verificarSesion!=='function'||typeof leerHistorial!=='function')throw TypeError('consumidor_no_configurado');
 return async (req,res)=>{
   res.setHeader('Cache-Control','private, no-store, max-age=0');
   res.setHeader('Vary','Authorization');
   res.setHeader('X-Content-Type-Options','nosniff');
   if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({error:'metodo_no_permitido'});}
   if(!extraerBearer(req.headers?.authorization))return res.status(401).json({error:'no_autorizado'});
   let actor;
   try{actor=await verificarSesion(req.headers.authorization);}catch{return res.status(503).json({error:'autenticacion_no_disponible'});}
   if(actor?.autorizada!==true||typeof actor.athleteId!=='string'||!UUID.test(actor.athleteId))return res.status(401).json({error:'no_autorizado'});
   let ventana;
   try{ventana=rangoBogota(req.query);}catch{return res.status(400).json({error:'rango_invalido'});}
   try{
     const data=await leerHistorial({athleteId:actor.athleteId.toLowerCase(),desde:ventana.desde,hasta:ventana.hasta});
     return res.status(200).json(prepararHistorialVisible(data,ventana));
   }catch(e){
     if(e?.code==='ventana_demasiado_amplia')return res.status(422).json({error:'reduce_el_periodo'});
     return res.status(503).json({error:'historial_no_disponible'});
   }
 };
}
