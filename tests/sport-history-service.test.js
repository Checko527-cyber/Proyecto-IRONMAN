import test from 'node:test';
import assert from 'node:assert/strict';
import {crearHistorialDeportivo,normalizarSesion} from '../lib/sport-history-service.js';

const actor='00000000-0000-4000-8000-000000000001';
const otro='00000000-0000-4000-8000-000000000002';
const rango={desde:'2026-12-14T00:00:00-05:00',hasta:'2026-12-15T00:00:00-05:00'};
const sesion={provider:'intervals',externalId:43,discipline:'bike',startedAt:'2026-12-14T09:30:00-05:00',durationS:3600,distanceM:19000};

function fixture(datos=[sesion]){
 const llamadas=[];
 const servicio=crearHistorialDeportivo({
  verificarSesion:async s=>s==='verificada'?{autorizada:true,athleteId:actor}:null,
  leerProveedor:async q=>{llamadas.push(['externo',q]);return datos;},
  repositorio:{
   guardar:async(externo,items)=>{llamadas.push(['persistir',externo,items]);return {nuevas:1};},
   listar:async(externo,items)=>{llamadas.push(['listar',externo,items]);return [];},
  }
 });
 return {servicio,llamadas};
}

test('sin sesión autorizada no se consulta ni fuente ni base',async()=>{
 const {servicio,llamadas}=fixture();
 await assert.rejects(servicio.sincronizar({athleteId:actor},rango),{code:'no_autorizado'});
 await assert.rejects(servicio.listar('inválida',rango),{code:'no_autorizado'});
 assert.deepEqual(llamadas,[]);
});

test('solo se usa la identidad del verificador y la fuente confiable, no los campos del cliente',async()=>{
 const {servicio,llamadas}=fixture([{...sesion,heartRate:145,latlng:[4,74],title:'privado'}]);
 await servicio.sincronizar('verificada',{...rango,athleteId:otro,observaciones:[{}]});
 await servicio.listar('verificada',{...rango,athleteId:otro});
 assert.equal(llamadas[0][1].athleteId,actor);
 assert.equal(llamadas[1][1],actor);
 assert.equal(llamadas[2][1],actor);
 assert.deepEqual(llamadas[1][2],[{...sesion,externalId:'43',startedAt:'2026-12-14T14:30:00.000Z'}]);
});

test('rechaza hora ambigua, medición inválida, lote excesivo y observación fuera del rango',async()=>{
 assert.throws(()=>normalizarSesion({...sesion,startedAt:'2026-12-14T10:00:00'}),{code:'fecha_invalida'});
 assert.throws(()=>normalizarSesion({...sesion,durationS:true}),{code:'medicion_invalida'});
 for(const [items,code] of [[Array(101).fill(sesion),'lote_invalido'],[[{...sesion,startedAt:rango.hasta}],'sesion_fuera_de_rango']]){
  const {servicio,llamadas}=fixture(items);
  await assert.rejects(servicio.sincronizar('verificada',rango),{code});
  assert.equal(llamadas.length,1);
 }
});
