// Backend/CLI only. No network, public endpoint, or database connection here.
import {createHash} from 'node:crypto';
import {Decoder, Stream} from '@garmin/fitsdk';
import {adaptarRegistrosFIT,auditarSeries,evaluarProcedencia} from './sport-data-engine.js';

const MAX_BYTES=16*1024*1024, MAX_RECORDS=200_000, MAX_SESIONES=32;
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const RECEIPT=/^[a-zA-Z0-9_-]{1,96}$/;
const fallo=code=>Object.assign(new Error(code),{code});
const fecha=d=>d instanceof Date&&Number.isFinite(d.getTime())?d.getTime():null;
const numero=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const opt=(v,max)=>numero(v,0,max)?v:null;

function bytesValidos(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.byteLength<14||bytes.byteLength>MAX_BYTES)throw fallo('tamano_fit_invalido');
 // Snapshot exact bytes; a change to the caller's buffer cannot change what is decoded.
 return Buffer.from(bytes);
}
function leerFIT(bytes){
 // SDK supports concatenated FIT files, but this contract imports exactly one.
 const h=bytes[0];
 if(![12,14].includes(h)||bytes.readUInt32LE(4)+h+2!==bytes.length)throw fallo('estructura_fit_invalida');
 let result;
 try{
   const decoder=new Decoder(Stream.fromBuffer(bytes));
   if(!decoder.isFIT()||!decoder.checkIntegrity())throw fallo('integridad_fit_invalida');
   result=decoder.read({applyScaleAndOffset:true,convertDateTimesToDates:true,convertTypesToStrings:true,includeUnknownData:false,mergeHeartRates:false});
 }catch(e){throw fallo(e?.code==='integridad_fit_invalida'?e.code:'decodificacion_fit_fallida');}
 if(result.errors?.length)throw fallo('decodificacion_fit_fallida');
 const m=result.messages;
 if(m?.fileIdMesgs?.length!==1||m.fileIdMesgs[0]?.type!=='activity'||m.activityMesgs?.length!==1)throw fallo('fit_no_es_actividad');
 const sesiones=m.sessionMesgs, registros=m.recordMesgs??[];
 if(!Array.isArray(sesiones)||!sesiones.length||sesiones.length>MAX_SESIONES||
    (m.activityMesgs[0].numSessions!=null&&m.activityMesgs[0].numSessions!==sesiones.length)||
    !Array.isArray(registros)||registros.length>MAX_RECORDS)throw fallo('lote_fit_invalido');
 return {sesiones,registros};
}

function separar(sesiones,registros){
 const orden=sesiones.map(s=>{
   const inicio=fecha(s.startTime),duracion=s.totalElapsedTime;
   if(inicio===null||!numero(duracion,0,172800))throw fallo('ventana_fit_invalida');
   const fin=inicio+Math.round(duracion*1000);
   // FIT session timestamp is the time when the summary was written, not
   // necessarily the exact end; temporal grouping uses start + elapsed time.
   return {s,inicio,fin,registros:[]};
 }).sort((a,b)=>a.inicio-b.inicio);
 for(let i=1;i<orden.length;i++)if(orden[i].inicio<orden[i-1].fin||orden[i].inicio===orden[i-1].inicio)throw fallo('sesiones_fit_solapadas');
 let noAsignados=0;
 for(const r of registros){
   const t=fecha(r.timestamp);
   if(t===null){noAsignados++;continue;}
   // Last session beginning at or before sample; a shared boundary belongs to
   // the next session, never both. A sample in a real gap is kept out.
   let lo=0,hi=orden.length;
   while(lo<hi){const mid=(lo+hi)>>1;if(orden[mid].inicio<=t)lo=mid+1;else hi=mid;}
   const grupo=orden[lo-1];
   if(!grupo||t>grupo.fin){noAsignados++;continue;}
   grupo.registros.push(r);
 }
 return {orden,noAsignados};
}
const disciplina=s=>/swim/i.test(s)?'swim':/cycl|ride|bike/i.test(s)?'bike':/run/i.test(s)?'run':'other';

// Input must be an original athlete-supplied FIT, not an API export ingested
// through a restricted lineage. A FIT header is not proof of ownership.
function preparar(bytes,procedencia){
 const p=evaluarProcedencia(procedencia);
 if(!p.permitida||p.razon!=='archivo_propio')throw fallo('origen_fit_no_autorizado');
 const {sesiones,registros}=leerFIT(bytes);
 const {orden,noAsignados}=separar(sesiones,registros);
 const grupos=orden.map(({s,inicio,registros},index)=>{
   const muestras=adaptarRegistrosFIT(registros);
   const auditoria=auditarSeries({procedencia,sesion:s,muestras});
   const transicion=/transition/i.test(s.sport??'')||/transition/i.test(s.subSport??'');
   return {index,disciplina:transicion?'other':disciplina(s.sport??''),modalidad:transicion?'transicion':auditoria.tipo,
     startedAt:new Date(inicio).toISOString(),durationS:opt(s.totalTimerTime,172800),
     elapsedS:opt(s.totalElapsedTime,172800),distanceM:opt(s.totalDistance,2000000),
     auditoria};
 });
 return {grupos,noAsignados};
}

// Safe aggregate audit; never includes original bytes, hash, identity, precise
// location or dates. Caller is a private, trusted service or a local owner.
export function auditarFITOriginal(bytes,procedencia){
 const {grupos,noAsignados}=preparar(bytesValidos(bytes),procedencia);
 return {sesiones:grupos.map(({disciplina,modalidad,auditoria})=>({disciplina,modalidad,auditoria})),noAsignados};
}

// P0 adapter contract only; no real DB writes are wired here. Origin verifier
// must match a trusted receipt to BOTH authenticated athlete and exact SHA256.
// Repository must atomically enforce an athlete+hash uniqueness key. No FIT
// bytes, coordinates, device identifiers, or raw sample arrays are persisted.
export function crearImportadorFIT({verificarSesion,verificarOrigen,repositorio}){
 if(typeof verificarSesion!=='function'||typeof verificarOrigen!=='function'||typeof repositorio?.guardarImportacion!=='function')throw fallo('configuracion_invalida');
 return Object.freeze({async importar(session,{bytes,recibo}={}){
   const actor=await verificarSesion(session);
   if(actor?.autorizada!==true||typeof actor.athleteId!=='string'||!UUID.test(actor.athleteId))throw fallo('no_autorizado');
   const athleteId=actor.athleteId.toLowerCase();
   if(typeof recibo!=='string'||!RECEIPT.test(recibo))throw fallo('recibo_invalido');
   const file=bytesValidos(bytes), hash=createHash('sha256').update(file).digest('hex');
   const procedencia=await verificarOrigen({athleteId,recibo,hash});
   // An authorization for a different receipt/file/subject can't be reused.
   if(procedencia?.athleteId!==athleteId||procedencia?.hash!==hash||procedencia?.recibo!==recibo)throw fallo('origen_fit_no_autorizado');
   const resumen=preparar(file,procedencia);
   const r=await repositorio.guardarImportacion(athleteId,{hash,version:1,origen:'fit_original_atleta',...resumen});
   if(typeof r?.duplicado!=='boolean')throw fallo('respuesta_repositorio_invalida');
   return {duplicado:r.duplicado,sesiones:resumen.grupos.length,noAsignados:resumen.noAsignados};
 }});
}
