import test from 'node:test';
import assert from 'node:assert/strict';
import {crearHistorialDeportivo,normalizarSesion} from '../lib/sport-history-service.js';
import {fusionarCamposVerificados} from '../lib/sport-history-pg.js';
import {claveGrabacionFIT,crearLectorStagingFIT} from '../lib/fit-staging-reader.js';
const actor='00000000-0000-4000-8000-000000000001',otro='00000000-0000-4000-8000-000000000002';
const rango={desde:'2026-12-14T00:00:00-05:00',hasta:'2026-12-15T00:00:00-05:00'};
const p={origen:'intervals',linaje:['garmin_directo','intervals'],verificada:true,permisoAnalitica:true};
const propia={origen:'fit_original_atleta',linaje:['fit_original_atleta'],verificada:true};
const key=claveGrabacionFIT('a'.repeat(64),0);
const sesion={provider:'intervals',externalId:43,discipline:'bike',startedAt:'2026-12-14T09:30:00-05:00',durationS:3600,distanceM:19000,procedencia:p};
function fixture(datos=[sesion]){
 const llamadas=[];
 return {llamadas,servicio:crearHistorialDeportivo({
  verificarSesion:async s=>s==='verificada'?{autorizada:true,athleteId:actor}:null,
  leerProveedor:async q=>{llamadas.push(['externo',q]);return datos;},
  repositorio:{guardar:async(externo,items)=>{llamadas.push(['persistir',externo,items]);return {nuevas:1};},
   listar:async(externo,items)=>{llamadas.push(['listar',externo,items]);return [];}}
 })};
}
test('sin sesión autorizada no se consulta ni fuente ni base',async()=>{
 const {servicio,llamadas}=fixture();
 await assert.rejects(servicio.sincronizar({athleteId:actor},rango),{code:'no_autorizado'});
 await assert.rejects(servicio.listar('inválida',rango),{code:'no_autorizado'});
 assert.deepEqual(llamadas,[]);
});
test('el cliente no elige atleta, fuente, identidad ni datos; UTC y campos permitidos',async()=>{
 const {servicio,llamadas}=fixture([{...sesion,heartRate:145,latlng:[4,74],title:'privado'}]);
 await servicio.sincronizar('verificada',{...rango,athleteId:otro,observaciones:[{}],identidad:{clave:'b'.repeat(64)}});
 await servicio.listar('verificada',{...rango,athleteId:otro});
 assert.equal(llamadas[0][1].athleteId,actor);
 assert.equal(llamadas[1][1],actor);assert.equal(llamadas[2][1],actor);
 assert.deepEqual(llamadas[1][2],[{...sesion,externalId:'43',startedAt:'2026-12-14T14:30:00.000Z',identidad:null}]);
});
test('rechaza hora ambigua, medición inválida, lote excesivo, observación fuera del rango',async()=>{
 assert.throws(()=>normalizarSesion({...sesion,startedAt:'2026-12-14T10:00:00'}),{code:'fecha_invalida'});
 assert.throws(()=>normalizarSesion({...sesion,durationS:true}),{code:'medicion_invalida'});
 for(const [items,code] of [[Array(101).fill(sesion),'lote_invalido'],[[{...sesion,startedAt:rango.hasta}],'sesion_fuera_de_rango']]){
  const {servicio,llamadas}=fixture(items);
  await assert.rejects(servicio.sincronizar('verificada',rango),{code});assert.equal(llamadas.length,1);
 }
});
test('bloquea todo lote si aparece dato Strava directo o indirecto, linaje desconocido o permiso ausente',async()=>{
 for(const o of [{...sesion,provider:'strava'},{...sesion,procedencia:null},
  {...sesion,procedencia:{...p,linaje:['strava','intervals']}},{...sesion,procedencia:{...p,permisoAnalitica:false}},
  {...sesion,procedencia:{...p,origen:'fit_original_atleta'}}]){
   const f=fixture([sesion,o]);await assert.rejects(f.servicio.sincronizar('verificada',rango));
   assert.equal(f.llamadas.length,1);
 }
});
test('vínculo de grabación exige prueba explícita; horario coincidente no crea identity key',()=>{
 assert.equal(normalizarSesion(sesion).identidad,null);
 assert.throws(()=>normalizarSesion({...sesion,identidad:{verificada:false,tipo:'grabacion_verificada',clave:key}}),{code:'identidad_no_verificada'});
 assert.throws(()=>normalizarSesion({...sesion,identidad:{verificada:true,tipo:'proximidad',clave:key}}),{code:'identidad_no_verificada'});
 assert.equal(normalizarSesion({...sesion,identidad:{verificada:true,tipo:'grabacion_verificada',clave:key}}).identidad.clave,key);
});
test('preferencia FIT original por campo; ausencia no borra y cero real se conserva',()=>{
 const base={durationS:3000,durationSource:'intervals',durationLineage:'garmin_directo>intervals',distanceM:22000,distanceSource:'intervals',distanceLineage:'garmin_directo>intervals',preferredSource:'intervals'};
 const fit=normalizarSesion({...sesion,provider:'fit_original_atleta',externalId:'fit1',procedencia:propia,durationS:3100,distanceM:null});
 const a=fusionarCamposVerificados(base,fit);
 assert.deepEqual(a,{...base,durationS:3100,durationSource:'fit_original_atleta',durationLineage:'fit_original_atleta',preferredSource:'fit_original_atleta'});
 const b=fusionarCamposVerificados(a,normalizarSesion({...sesion,durationS:3500,distanceM:0}));
 assert.equal(b.durationS,3100);assert.equal(b.distanceM,0);assert.equal(b.distanceSource,'intervals');
 assert.throws(()=>fusionarCamposVerificados({...base,preferredSource:'strava'},fit),/historial_sin_linaje/);
});
test('lectura de staging solo por atleta, ventana, fuente propia y clave hash/índice; no transiciones',async()=>{
 const calls=[];
 const lector=crearLectorStagingFIT(async (s,...params)=>{calls.push({sql:s.join(''),params});
  return [{sha256:'a'.repeat(64),index:0,discipline:'bike',startedAt:new Date('2026-12-14T14:30:00Z'),durationS:3600,distanceM:19000.4}];});
 const [o]=await lector({athleteId:actor,desde:'2026-12-14T00:00:00Z',hasta:'2026-12-15T00:00:00Z'});
 assert.equal(o.provider,'fit_original_atleta');assert.equal(o.distanceM,19000);
 assert.equal(o.identidad.clave,key);assert.notEqual(key,claveGrabacionFIT('a'.repeat(64),1));
 assert.equal(calls[0].params[0],actor);assert.ok(calls[0].sql.includes("s.modality<>'transicion'"));
 await assert.rejects(lector({athleteId:'otro',desde:rango.desde,hasta:rango.hasta}),/lectura_no_autorizada/);
 assert.equal(calls.length,1);
});
