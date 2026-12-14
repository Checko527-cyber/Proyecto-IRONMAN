import test from 'node:test';
import assert from 'node:assert/strict';
import actividades from '../api/actividades.js';
import wellness from '../api/wellness.js';

const fecha = '2026-12-14T04:59:59Z'; // Todavía es domingo 13 en Bogotá.
const req = query => ({query});
const response = () => ({
 statusCode: null, body: null,
 setHeader(){}, status(n){this.statusCode=n;return this;},
 json(v){this.body=v;return this;},
});
const activity=(id,start_date)=>({id,start_date,type:'Ride',moving_time:3600,distance:24000});

function fixtures(t){
 t.mock.timers.enable({apis:['Date'],now:new Date(fecha)});
 const env={INTERVALS_API_KEY:'fixture-only',INTERVALS_ATHLETE_ID:'fixture',STRAVA_CLIENT_ID:'',STRAVA_CLIENT_SECRET:'',STRAVA_REFRESH_TOKEN:''};
 const antes=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));
 Object.assign(process.env,env);
 t.after(()=>{for(const [k,v] of Object.entries(antes)) v===undefined?delete process.env[k]:process.env[k]=v;});
}

function rango(url){
 const p=new URL(url).searchParams;
 assert.equal(p.get('oldest'),'2026-12-07');
 assert.equal(p.get('newest'),'2026-12-13');
}

test('actividades: alias days, exactamente siete fechas locales y exclusión de futuro',async t=>{
 fixtures(t);
 t.mock.method(globalThis,'fetch',async url=>{
   rango(url);
   return Response.json([activity('fuera','2026-12-07T04:59:59Z'),activity('límite','2026-12-07T05:00:00Z'),activity('actual','2026-12-14T04:00:00Z'),activity('futuro','2026-12-14T05:00:00Z')]);
 });
 const res=response();
 await actividades(req({days:'7'}),res);
 assert.equal(res.statusCode,200);
 assert.deepEqual(res.body.actividades.map(x=>x.id),['actual','límite']);
 assert.deepEqual(res.body.rango,{desde:'2026-12-07',hasta:'2026-12-13',zona:'America/Bogota'});
});

test('bienestar: alias dias, métricas parciales y peso exacto, sin convertir campos técnicos en kilos',async t=>{
 fixtures(t);
 t.mock.method(globalThis,'fetch',async url=>{
   rango(url);
   return Response.json([
    {id:'2026-12-06',weight:75},{id:'2026-12-07',sleepSecs:25200,tempWeight:1},
    {id:'2026-12-12',tempWeight:1},{id:'2026-12-13',hrv:41,weight:82},
    {id:'2026-12-14',weight:85}
   ]);
 });
 const res=response();
 await wellness(req({dias:'7'}),res);
 assert.equal(res.statusCode,200);
 assert.deepEqual(res.body.wellness.map(x=>[x.date,x.sleep,x.weight]),[
  ['2026-12-13',null,82],['2026-12-07',7,null]
 ]);
});

test('un fallo de fuente no devuelve el cuerpo privado del proveedor',async t=>{
 fixtures(t);
 t.mock.method(globalThis,'fetch',async()=>new Response('MARCA_SINTETICA_SOLO_TEST',{status:503}));
 for(const handler of [actividades,wellness]){
   const res=response();
   await handler(req({}),res);
   assert.equal(res.statusCode,502);
   assert.equal(Object.hasOwn(res.body,'detail'),false);
   assert.equal(JSON.stringify(res.body).includes('MARCA_SINTETICA_SOLO_TEST'),false);
 }
});

test('una sesión de respaldo de Strava no se presenta como actividad de Intervals',async t=>{
 fixtures(t);
 Object.assign(process.env,{STRAVA_CLIENT_ID:'fixture',STRAVA_CLIENT_SECRET:'fixture',STRAVA_REFRESH_TOKEN:'fixture'});
 t.mock.method(globalThis,'fetch',async url=>{
   const host=new URL(url).hostname;
   if(host==='intervals.icu')return Response.json([]);
   if(url.includes('/oauth/token'))return Response.json({access_token:'fixture'});
   return Response.json([activity(432,'2026-12-13T17:00:00Z')]);
 });
 const res=response();
 await actividades(req({dias:'7'}),res);
 assert.equal(res.statusCode,200);
 assert.equal(res.body.actividades.length,1);
 assert.equal(res.body.actividades[0].fuente,'strava');
 assert.equal(res.body.sincronizacion.ultima_de_intervals,null);
 assert.equal(res.body.sincronizacion.aviso,null);
});
