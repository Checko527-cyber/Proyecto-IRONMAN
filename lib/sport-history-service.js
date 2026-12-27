import {evaluarProcedencia} from './sport-data-engine.js';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const REMOTE=/^[a-z0-9][a-z0-9_.:-]{0,95}$/i;
const KEY=/^[a-f0-9]{64}$/;
const OFFSET=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/i;
const fuentes=new Set(['fit_original_atleta','intervals','garmin_directo','mywhoosh_directo']);
const deportes=new Set(['bike','run','swim','other']);
const maxDias=31,maxLote=100;
function utc(value){
 if(typeof value!=='string'||!OFFSET.test(value)||!Number.isFinite(Date.parse(value)))throw bad('fecha_invalida');
 const fechaLocal=value.slice(0,10),medianoche=new Date(fechaLocal+'T00:00:00Z');
 if(!Number.isFinite(medianoche.getTime())||medianoche.toISOString().slice(0,10)!==fechaLocal)throw bad('fecha_invalida');
 return new Date(value).toISOString();
}
function bad(code){return Object.assign(new Error(code),{code});}
function enteroOpt(valor,min,max){
 if(valor==null)return null;
 if(!Number.isSafeInteger(valor)||valor<min||valor>max)throw bad('medicion_invalida');
 return valor;
}
// No source labels alone: trusted server adapter verifies lineage of all fields
// supplied by each observation before giving it to this service. Never client JSON.
export function normalizarSesion(item){
 if(!item||!fuentes.has(item.provider)||!deportes.has(item.discipline))throw bad('sesion_invalida');
 const p=item.procedencia;
 if(!p||p.origen!==item.provider||!Array.isArray(p.linaje)||p.linaje.length>8||!evaluarProcedencia(p).permitida)throw bad('procedencia_no_autorizada');
 const externalId=Number.isSafeInteger(item.externalId)?String(item.externalId):item.externalId;
 if(typeof externalId!=='string'||!REMOTE.test(externalId))throw bad('id_fuente_invalido');
 // A common recording key comes exclusively from verified evidence, e.g.
 // original FIT hash+session index. Never infer it from time/name/distance.
 const ident=item.identidad;
 if(ident!=null&&(ident.verificada!==true||ident.tipo!=='grabacion_verificada'||typeof ident.clave!=='string'||!KEY.test(ident.clave)))throw bad('identidad_no_verificada');
 return {provider:item.provider, externalId, discipline:item.discipline, startedAt:utc(item.startedAt),
   durationS:enteroOpt(item.durationS,1,172800),distanceM:enteroOpt(item.distanceM,0,2000000),
   procedencia:{origen:p.origen,linaje:[...p.linaje],verificada:true,permisoAnalitica:p.permisoAnalitica===true},
   identidad:ident?{tipo:'grabacion_verificada',verificada:true,clave:ident.clave}:null };
}
export function crearHistorialDeportivo({verificarSesion,leerProveedor,repositorio}){
 if(typeof verificarSesion!=='function'||typeof leerProveedor!=='function'||
    typeof repositorio?.guardar!=='function'||typeof repositorio?.listar!=='function')throw bad('configuracion_invalida');
 async function propietario(session){
   const verificada=await verificarSesion(session);
   if(verificada?.autorizada!==true||typeof verificada.athleteId!=='string'||!UUID.test(verificada.athleteId))throw bad('no_autorizado');
   return verificada.athleteId.toLowerCase();
 }
 function rango(input){
   const desde=utc(input?.desde),hasta=utc(input?.hasta);
   if(desde>=hasta||Date.parse(hasta)-Date.parse(desde)>maxDias*86400000)throw bad('rango_invalido');
   return {desde,hasta};
 }
 return Object.freeze({
   async sincronizar(session,input){
     const athlete=await propietario(session),ventana=rango(input);
     const items=await leerProveedor({athleteId:athlete,...ventana});
     if(!Array.isArray(items)||items.length>maxLote)throw bad('lote_invalido');
     // Fail the complete batch before persistence rather than hide restricted
     // or partially failed provider data as successful synchronization.
     const datos=items.map(normalizarSesion);
     if(datos.some(x=>x.startedAt<ventana.desde||x.startedAt>=ventana.hasta))throw bad('sesion_fuera_de_rango');
     return repositorio.guardar(athlete,datos);
   },
   async listar(session,input){
     const athlete=await propietario(session);
     return repositorio.listar(athlete,rango(input));
   }
 });
}
