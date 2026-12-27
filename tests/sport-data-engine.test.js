import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluarProcedencia,clasificarSesion,adaptarRegistrosFIT,auditarSeries} from '../lib/sport-data-engine.js';
const propia={origen:'fit_original_atleta',linaje:['fit_original_atleta'],verificada:true};
const muestra=(t,gps=[12,25])=>({t,gps,potenciaW:0,pulso:130,cadencia:0});
const audit=(muestras,sesion={sport:'cycling',subSport:'road'},procedencia=propia)=>auditarSeries({procedencia,sesion,muestras});
test('el origen Strava directo, indirecto o mixto no entra en analítica',()=>{
 for(const p of [{...propia,origen:'strava'},{...propia,linaje:['fit_original_atleta','Strava API']},{origen:'intervals',linaje:['strava','intervals'],verificada:true,permisoAnalitica:true}])
   assert.deepEqual(audit([muestra(0)],undefined,p),{estado:'bloqueado',razon:'origen_strava_restringido'});
});
test('procedencia desconocida, permiso no confirmado y etiquetas cliente no autorizan',()=>{
 for(const p of [{},{...propia,verificada:false},{origen:'intervals',linaje:['garmin_directo','intervals'],verificada:true},{...propia,linaje:['desconocido']}])
   assert.equal(evaluarProcedencia(p).permitida,false);
 assert.equal(evaluarProcedencia({origen:'intervals',linaje:['garmin_directo','intervals'],verificada:true,permisoAnalitica:true}).permitida,true);
});
test('la clasificación usa deporte y subtipo, no calendario ni forma inventada',()=>{
 assert.equal(clasificarSesion({sport:'swimming',subSport:'lapSwimming'}),'piscina');
 assert.equal(clasificarSesion({sport:'swimming',subSport:'openWater'}),'aguas_abiertas');
 assert.equal(clasificarSesion({sport:'running',subSport:'track'}),'pista');
 assert.equal(clasificarSesion({sport:'running'}),'carrera_no_especificada');
 assert.equal(clasificarSesion({sport:'cycling',subSport:'virtualActivity'}),'bici_indoor');
});
test('el cero de potencia/cadencia medido no se confunde con ausencia',()=>{
 const r=audit([muestra(0),{t:1,potenciaW:null,pulso:0},muestra(2)]);
 assert.deepEqual(r.cobertura.potenciaW,{muestras:2,pct:66.7});
 assert.deepEqual(r.cobertura.pulso,{muestras:2,pct:66.7});
 assert.equal(r.cobertura.izquierdaPct.muestras,0);
});
test('GPS sin conectar huecos, descartar coordenadas inválidas y nunca revelar posiciones',()=>{
 const r=audit([muestra(0),muestra(1),muestra(72),muestra(73),muestra(74,[92,25]),muestra(75),muestra(76)]);
 assert.deepEqual(r.ruta,{estado:'registrada',muestras:6,segmentos:3,tramos:3});
 assert.equal(JSON.stringify(r).includes('[12,25]'),false);
 assert.equal(audit([muestra(0),muestra(1)],{sport:'swimming',subSport:'lap_swimming'}).ruta.estado,'no_aplica');
 assert.equal(audit([{t:0},{t:1}]).ruta.estado,'no_disponible');
 assert.equal(audit([muestra(0)]).ruta.estado,'insuficiente');
});
test('no se fabrican muestras fuera de orden o duplicadas',()=>{
 const r=audit([muestra(0),muestra(0),muestra(1),muestra(0),{t:null},muestra(3)]);
 assert.equal(r.muestras,3);assert.equal(r.descartadas,3);
 assert.equal(audit([]).estado,'sin_muestras');
});
test('adaptador de registros FIT utiliza segundos, semicircunferencias y unidades del SDK',()=>{
 const d=new Date('2025-01-01T00:00:00Z');
 const r=adaptarRegistrosFIT([{timestamp:d,positionLat:1073741824,positionLong:-1073741824,power:0},{timestamp:new Date(+d+1000),heartRate:135,enhancedSpeed:5}]);
 assert.deepEqual(r[0].gps,[90,-90]);assert.equal(r[0].potenciaW,0);assert.equal(r[1].t,1);
 assert.equal(r[1].velocidadMps,5);assert.deepEqual(r[1].gps,[null,null]);
 assert.deepEqual(adaptarRegistrosFIT([{timestamp:'sin_fecha'}]),[]);
});
test('límite de lote evita trabajo no acotado',()=>assert.throws(()=>audit(new Array(200001)),/lote_invalido/));

test('cobertura conjunta exige potencia positiva y balance válido en la misma muestra única',()=>{
 const casos=[
  [{t:0,potenciaW:200},{t:1,izquierdaPct:50}],
  [{t:0,potenciaW:200,izquierdaPct:50},{t:1}],
  [{t:0,potenciaW:0,izquierdaPct:50},{t:1}]
 ];
 for(const [i,m] of casos.entries()){
  const r=audit(m);
  assert.equal(r.cobertura.potenciaW.pct,50);
  assert.equal(r.cobertura.izquierdaPct.pct,50);
  assert.deepEqual(r.coberturaConjuntaPotenciaBalance,{muestras:i===1?1:0,pct:i===1?50:0});
 }
 assert.deepEqual(audit([{t:0,potenciaW:200,izquierdaPct:101},{t:0,potenciaW:200,izquierdaPct:50},{t:null,potenciaW:200,izquierdaPct:50}]).coberturaConjuntaPotenciaBalance,{muestras:0,pct:0});
 assert.deepEqual(audit([]).coberturaConjuntaPotenciaBalance,{muestras:0,pct:null});
});
