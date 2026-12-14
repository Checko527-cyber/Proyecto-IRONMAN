const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const REMOTE=/^[a-z0-9][a-z0-9_.:-]{0,95}$/i;
const OFFSET=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/i;
const fuentes=new Set(['intervals','strava']);
const deportes=new Set(['bike','run','swim','other']);
const maxDias=31;
const maxLote=100;

function utc(value){
 if(typeof value!=='string'||!OFFSET.test(value)||!Number.isFinite(Date.parse(value)))throw bad('fecha_invalida');
 const fechaLocal=value.slice(0,10);
 const medianoche=new Date(fechaLocal+'T00:00:00Z');
 if(!Number.isFinite(medianoche.getTime())||medianoche.toISOString().slice(0,10)!==fechaLocal)throw bad('fecha_invalida');
 return new Date(value).toISOString();
}
function bad(code){
 const error=new Error(code);
 error.code=code;
 return error;
}
function enteroOpt(valor,min,max){
 if(valor==null)return null;
 if(!Number.isSafeInteger(valor)||valor<min||valor>max)throw bad('medicion_invalida');
 return valor;
}

export function normalizarSesion(item){
 if(!item||!fuentes.has(item.provider)||!deportes.has(item.discipline))throw bad('sesion_invalida');
 const externalId=Number.isSafeInteger(item.externalId)?String(item.externalId):item.externalId;
 if(typeof externalId!=='string'||!REMOTE.test(externalId))throw bad('id_fuente_invalido');
 return {
   provider:item.provider, externalId, discipline:item.discipline, startedAt:utc(item.startedAt),
   durationS:enteroOpt(item.durationS,1,172800), distanceM:enteroOpt(item.distanceM,0,2000000),
 };
}

// Además de verificar la sesión, las observaciones vienen solo del proveedor
// confiable configurado en servidor; el cliente no entrega observaciones ni athleteId.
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
     const athlete=await propietario(session);
     const ventana=rango(input);
     const items=await leerProveedor({athleteId:athlete,...ventana});
     if(!Array.isArray(items)||items.length>maxLote)throw bad('lote_invalido');
     const datos=items.map(normalizarSesion);
     if(datos.some(x=>x.startedAt<ventana.desde||x.startedAt>=ventana.hasta))throw bad('sesion_fuera_de_rango');
     return repositorio.guardar(athlete,datos);
   },
   async listar(session,input){
     const athlete=await propietario(session);
     return repositorio.listar(athlete,rango(input));
   },
 });
}
