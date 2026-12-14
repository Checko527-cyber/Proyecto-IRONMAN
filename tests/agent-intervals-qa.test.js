import test from 'node:test';
import assert from 'node:assert/strict';
import {crearLecturaIntervalsQA} from '../lib/agent-intervals-qa.js';
const config={proyectoId:'ironman-qa',supabaseRef:'hifnimutdifkuchxdkrj',entorno:'qa',infraestructura:'independiente'};
const env={INTERVALS_API_KEY:'synthetic-only',INTERVALS_ATHLETE_ID:'i123'};
const args={proyectoId:'ironman-qa',dias:7};
const crear=fetcher=>crearLecturaIntervalsQA({config,env,fetcher,reloj:()=>new Date('2026-11-28T12:00:00Z')});
test('lectura GET acotada, unidades normalizadas y campos privados omitidos',async()=>{
 const r=await crear(async(url,opts)=>{
  assert.equal(url.origin,'https://intervals.icu');
  assert.equal(url.searchParams.get('oldest'),'2026-11-21');
  assert.equal(url.searchParams.get('newest'),'2026-11-28');
  assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');
  return {ok:true,json:async()=>[{id:1,type:'Ride',moving_time:3600,distance:30000,name:'synthetic-private'}]};
 })(args);
 assert.deepEqual(r,{completa:true,corte:'2026-11-28T12:00:00.000Z',actividades:[{id:'1',sport:'bike',min:60,km:30}]});
});
test('destino y ventana inválidos no llaman a la fuente',async()=>{
 let llamadas=0;const f=async()=>{llamadas++;};
 assert.throws(()=>crearLecturaIntervalsQA({config:{...config,proyectoId:'otro'},env,fetcher:f}));
 await assert.rejects(crear(f)({...args,dias:8}));
 await assert.rejects(crear(f)({...args,proyectoId:'otro'}));
 assert.equal(llamadas,0);
});
test('fallos de fuente no se convierten en actividad cero',async()=>{
 for(const f of [async()=>({ok:false}),async()=>({ok:true,json:async()=>({})}),async()=>{throw Error('synthetic-private');}]){
  await assert.rejects(crear(f)(args),{message:'Fuente deportiva QA no disponible'});
 }
});
