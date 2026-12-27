import test from 'node:test';
import assert from 'node:assert/strict';
import {Encoder, Profile} from '@garmin/fitsdk';
import {auditarFITOriginal,crearImportadorFIT} from '../lib/fit-original-import.js';
import {balanceIzquierdoFIT} from '../lib/sport-data-engine.js';
const M=Profile.MesgNum;
const base=new Date('2025-01-01T00:00:00Z'),t=s=>new Date(+base+s*1000);
const propia={origen:'fit_original_atleta',linaje:['fit_original_atleta'],verificada:true};
const idA='00000000-0000-4000-8000-000000000001',idB='00000000-0000-4000-8000-000000000002';
function fit({tipo='activity',solape=false,summaryFirst=false}={}){
 const e=new Encoder();
 e.writeMesg({mesgNum:M.FILE_ID,type:tipo,manufacturer:'garmin',timeCreated:base});
 const sesiones=[
  {sport:'cycling',subSport:'road',startTime:t(0),totalElapsedTime:10,totalTimerTime:9,totalDistance:100,timestamp:t(10)},
  {sport:'transition',subSport:'bikeToRunTransition',startTime:t(10),totalElapsedTime:3,totalTimerTime:3,timestamp:t(13)},
  {sport:'running',subSport:'track',startTime:t(solape?12:13),totalElapsedTime:12,totalTimerTime:11,totalDistance:40,timestamp:t(25)}
 ];
 const resumen=()=>{for (const s of sesiones) {
  const {sport,subSport,startTime,totalElapsedTime,totalTimerTime,totalDistance,timestamp}=s;
  e.writeMesg({mesgNum:M.LAP,sport,subSport,startTime,totalElapsedTime,totalTimerTime,totalDistance,timestamp});
  e.writeMesg({mesgNum:M.SESSION,...s});
 }};
 if(summaryFirst)resumen();
 for(const [seg,power,balance,hr] of [[0,0,179,110],[1,210,180,114],[9,220,55,120],[10,undefined,undefined,118],[13,undefined,undefined,125],[14,undefined,undefined,130],[25,undefined,undefined,133],[30,undefined,undefined,136]]){
   const r={mesgNum:M.RECORD,timestamp:t(seg),positionLat:25000000+seg*100,positionLong:30000000+seg*100,heartRate:hr};
   if(power!==undefined)r.power=power;if(balance!==undefined)r.leftRightBalance=balance;
   e.writeMesg(r);
 }
 if(!summaryFirst)resumen();
 e.writeMesg({mesgNum:M.ACTIVITY,type:'manual',numSessions:3,totalTimerTime:23,timestamp:t(25)});
 return e.close();
}
test('archivo binario real: SDK valida CRC, sesiones bici/transición/carrera y frontera sin duplicar',()=>{
 const r=auditarFITOriginal(fit(),propia);
 assert.deepEqual(r.sesiones.map(x=>x.disciplina),['bike','other','run']);
 assert.deepEqual(r.sesiones.map(x=>x.modalidad),['bici_exterior','transicion','pista']);
 assert.deepEqual(r.sesiones.map(x=>x.auditoria.muestras),[3,1,3]);
 assert.equal(r.noAsignados,1);
 assert.deepEqual(r.sesiones[0].auditoria.cobertura.potenciaW,{muestras:3,pct:100});
 assert.deepEqual(r.sesiones[0].auditoria.cobertura.izquierdaPct,{muestras:2,pct:66.7});
 assert.equal(r.sesiones[2].auditoria.cobertura.potenciaW.muestras,0);
 assert.equal(JSON.stringify(r).includes('2025-01-01'),false);
 assert.equal(r.sesiones[0].auditoria.ruta.estado,'registrada');
});
test('resumen primero o al final producen la misma auditoría de sesiones',()=>{
 assert.deepEqual(auditarFITOriginal(fit({summaryFirst:true}),propia),auditarFITOriginal(fit(),propia));
});
test('bit de contribución derecha FIT: no deduce lado de una bandera ausente',()=>{
 assert.equal(balanceIzquierdoFIT(179),49);
 assert.equal(balanceIzquierdoFIT(180),48);
 assert.equal(balanceIzquierdoFIT(55),null);
 assert.equal(balanceIzquierdoFIT(255),null);
 assert.equal(balanceIzquierdoFIT(229),null);
});
test('rechaza CRC alterado, truncado, concatenado, curso y solapamiento',()=>{
 const bytes=fit(), roto=Uint8Array.from(bytes);roto[roto.length-1]^=0xff;
 for(const [b,code] of [[roto,'integridad_fit_invalida'],[bytes.subarray(0,bytes.length-1),'estructura_fit_invalida'],[Buffer.concat([bytes,bytes]),'estructura_fit_invalida'],[fit({tipo:'course'}),'fit_no_es_actividad'],[fit({solape:true}),'sesiones_fit_solapadas']]){
   assert.throws(()=>auditarFITOriginal(b,propia),{code});
 }
});
test('origen restringido impide decodificar el FIT aunque el binario sea correcto',()=>{
 assert.throws(()=>auditarFITOriginal(fit(),{...propia,linaje:['fit_original_atleta','strava']}),{code:'origen_fit_no_autorizado'});
 assert.throws(()=>auditarFITOriginal(fit(),{origen:'intervals',linaje:['intervals'],verificada:true,permisoAnalitica:true}),{code:'origen_fit_no_autorizado'});
});
function fixture({invalidOrigin=false}={}){
 const registros=new Map(),llamadas=[];
 const s=crearImportadorFIT({
  verificarSesion:async session=>session==='A'?{autorizada:true,athleteId:idA}:session==='B'?{autorizada:true,athleteId:idB}:null,
  verificarOrigen:async input=>{llamadas.push(['origen',input]);return {...propia,...input,...(invalidOrigin?{hash:'errado'}:{})};},
  repositorio:{guardarImportacion:async(athlete,data)=>{
    llamadas.push(['guardar',athlete,data]);const k=athlete+':'+data.hash;
    const duplicado=registros.has(k);if(!duplicado)registros.set(k,data);return {duplicado};
  }}
 });
 return {s,registros,llamadas};
}
test('sin identidad no se autoriza ni se guarda; recibo debe coincidir con archivo',async()=>{
 const f=fixture(),g=fixture({invalidOrigin:true});
 await assert.rejects(f.s.importar('intruso',{bytes:fit(),recibo:'original'}),{code:'no_autorizado'});
 assert.equal(f.llamadas.length,0);
 await assert.rejects(g.s.importar('A',{bytes:fit(),recibo:'original'}),{code:'origen_fit_no_autorizado'});
 assert.equal(g.registros.size,0);
});
test('contrato importador: repetición exacta y concurrente + separación por atleta; sin bytes ni GPS persistidos',async()=>{
 const f=fixture(),bytes=fit();
 const resultados=await Promise.all([f.s.importar('A',{bytes,recibo:'original'}),f.s.importar('A',{bytes,recibo:'original'})]);
 assert.equal(resultados.filter(x=>x.duplicado).length,1);assert.equal(f.registros.size,1);
 assert.deepEqual(resultados.map(x=>x.sesiones),[3,3]);
 const b=await f.s.importar('B',{bytes,recibo:'original'});assert.equal(b.duplicado,false);assert.equal(f.registros.size,2);
 const dato=[...f.registros.values()][0],json=JSON.stringify(dato);
 assert.equal(dato.hash.length,64);assert.equal(dato.grupos.length,3);
 assert.equal(dato.grupos[0].durationS,9);assert.equal(dato.grupos[0].elapsedS,10);
 for(const key of ['positionLat','positionLong','recordMesgs','deviceId','bytes'])assert.equal(json.includes(key),false);
});
