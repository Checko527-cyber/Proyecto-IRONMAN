// Internal reader for Garmin Personal API, NOT an endpoint, sync job or write.
// Provider metadata alone cannot prove an activity's original recording source.
import {normalizarSesion} from './sport-history-service.js';
const BASE='https://personal.connectapi.garmin.com';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const ID=/^[1-9][0-9]{0,19}$/;
const JWT=/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const bad=code=>Object.assign(new Error(code),{code});
const limit=30, maxPages=3, day=86400000, offset=5*3600000;
const deportes=new Map(Object.entries({
 cycling:'bike',road_biking:'bike',mountain_biking:'bike',indoor_cycling:'bike',virtual_ride:'bike',gravel_cycling:'bike',
 running:'run',trail_running:'run',track_running:'run',treadmill_running:'run',indoor_running:'run',virtual_running:'run',
 swimming:'swim',lap_swimming:'swim',open_water_swimming:'swim',strength_training:'other',walking:'other',yoga:'other'
}));
function instanteGMT(v){
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z?$/.test(v))throw bad('garmin_fecha_no_verificada');
 const s=v.replace(' ','T').replace(/Z?$/,'Z'),date=new Date(s);
 if(!Number.isFinite(+date)||date.toISOString().slice(0,19)!==s.slice(0,19))throw bad('garmin_fecha_no_verificada');
 return date.toISOString();
}
function id(v){if(typeof v==='number'&&Number.isSafeInteger(v))v=String(v);if(typeof v!=='string'||!ID.test(v))throw bad('garmin_respuesta_invalida');return v;}
function medida(v,min,max){if(v==null)return null;if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>max)throw bad('garmin_medicion_invalida');const x=Math.round(v);return x<min?null:x;}
function rango({desde,hasta}){
 const valid=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
 if(!valid(desde)||!valid(hasta))throw bad('garmin_rango_invalido');
 const a=Date.parse(desde),b=Date.parse(hasta);
 // The canonical service passes normalized UTC instants. Garmin date search
 // is widened to local dates; exact bounds are then applied to UTC startTimeGMT.
 const localStart=new Date(a-offset).toISOString().slice(0,10),localEnd=new Date(b-1-offset).toISOString().slice(0,10);
 // Travel can shift a provider's local calendar date by a day in either
 // direction; include both adjacent dates and filter exact UTC afterwards.
 if(a>=b||b-a>5*day||Date.parse(localEnd)-Date.parse(localStart)>4*day||localStart<'2000-01-02'||localEnd>'2100-12-30')throw bad('garmin_rango_invalido');
 const s=new Date(Date.parse(localStart)-day).toISOString().slice(0,10),e=new Date(Date.parse(localEnd)+day).toISOString().slice(0,10);
 return {s,e};
}
async function bodyLimit(response,max){
 if(!response.body||typeof response.body.getReader!=='function')throw bad('garmin_respuesta_invalida');
 const length=response.headers.get('content-length');
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>max))throw bad('garmin_respuesta_excesiva');
 const reader=response.body.getReader(),chunks=[];let size=0;
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();throw bad('garmin_respuesta_excesiva');}chunks.push(Buffer.from(value));}
  return Buffer.concat(chunks,size).toString('utf8');
 }finally{reader.releaseLock();}
}
export function crearLectorGarminPersonal({env=process.env,fetcher=fetch,verificarVinculo,verificarOrigenActividad}={}){
 const titular=env.IRONMAN_GARMIN_PERSONAL_OWNER_ID,key=env.GARMIN_PERSONAL_API_KEY;
 if(env.IRONMAN_GARMIN_PERSONAL_ENABLED!=='true'||typeof titular!=='string'||!UUID.test(titular)||
    typeof key!=='string'||key.length<8||key.length>4096||/\s/.test(key)||
    typeof verificarVinculo!=='function'||typeof verificarOrigenActividad!=='function')throw bad('garmin_no_configurado');
 const owner=titular.toLowerCase();
 async function solicitar(path,options,max){
  let resp;
  try{resp=await fetcher(BASE+path,{...options,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});}
  catch{throw bad('garmin_no_disponible');}
  if(resp.status===429)throw bad('garmin_limite_temporal');
  if(resp.status===401||resp.status===403)throw bad('garmin_acceso_no_verificado');
  if(!resp.ok)throw bad('garmin_no_disponible');
  try{return await bodyLimit(resp,max);}catch(e){throw bad(e?.code==='garmin_respuesta_excesiva'?e.code:'garmin_respuesta_invalida');}
 }
 return async ({athleteId,desde,hasta}={})=>{
   if(typeof athleteId!=='string'||athleteId.toLowerCase()!==owner)throw bad('garmin_titular_no_autorizado');
   const {s,e}=rango({desde,hasta});
   // Server-side proof must bind the configured personal key to this owner and
   // confirm permission for personal analytics. A client assertion is not proof.
   const vinculo=await verificarVinculo({athleteId:owner});
   if(vinculo?.autorizada!==true||vinculo.athleteId!==owner||vinculo.permisoAnalitica!==true)throw bad('garmin_vinculo_no_verificado');
   const token=(await solicitar('/personalapitoken-service/personal-api/personal-api-key/token',{method:'POST',headers:{Authorization:'ApiKey '+key}},8192)).trim();
   if(!JWT.test(token))throw bad('garmin_acceso_no_verificado');
   const seen=new Set(),rows=[];let completo=false;
   for(let page=0;page<maxPages;page++){
     const qs=new URLSearchParams({start:String(page*limit),limit:String(limit),startDate:s,endDate:e});
     const raw=await solicitar('/activitylist-service/activities/search/activities?'+qs,{method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json'}},2*1024*1024);
     let list;try{list=JSON.parse(raw);}catch{throw bad('garmin_respuesta_invalida');}
     if(!Array.isArray(list)||list.length>limit)throw bad('garmin_respuesta_invalida');
     for(const item of list){
       const externalId=id(item?.activityId),startedAt=instanteGMT(item?.startTimeGMT);
       if(seen.has(externalId))throw bad('garmin_paginacion_inestable');
       seen.add(externalId);
       if(startedAt<desde||startedAt>=hasta)continue;
       const discipline=deportes.get(item?.activityType?.typeKey);
       // No parent summary or ambiguous leg until verified membership. Reject
       // the entire batch rather than return a deceptively complete history.
       if(!discipline||item.parent===true||item.isMultiSport===true||item.parentActivityId!=null)throw bad('garmin_sesion_requiere_revision');
       const proof=await verificarOrigenActividad({athleteId:owner,activityId:externalId});
       if(proof?.athleteId!==owner||proof.activityId!==externalId||proof.grabacionIndependienteVerificada!==true||
          proof.origen!=='garmin_directo'||proof.verificada!==true||proof.permisoAnalitica!==true||!Array.isArray(proof.linaje))throw bad('garmin_origen_no_verificado');
       rows.push(normalizarSesion({provider:'garmin_directo',externalId,discipline,startedAt,
         durationS:medida(item.duration,1,172800),distanceM:medida(item.distance,0,2000000),
         procedencia:{origen:proof.origen,verificada:true,permisoAnalitica:true,linaje:proof.linaje},
         identidad:null}));
     }
     if(list.length<limit){completo=true;break;}
   }
   if(!completo)throw bad('garmin_ventana_demasiado_amplia');
   return rows;
 };
}
