import test from 'node:test';
import assert from 'node:assert/strict';
import {crearLectorGarminPersonal} from '../lib/garmin-personal-reader.js';
import {crearHistorialDeportivo} from '../lib/sport-history-service.js';
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002';
const env={IRONMAN_GARMIN_PERSONAL_ENABLED:'true',IRONMAN_GARMIN_PERSONAL_OWNER_ID:A,GARMIN_PERSONAL_API_KEY:'synthetic_fixture_only'};
const q={athleteId:A,desde:'2026-12-24T05:00:00.000Z',hasta:'2026-12-25T05:00:00.000Z'};
const row={activityId:123,startTimeGMT:'2026-12-24 14:02:03',activityType:{typeKey:'track_running'},duration:3600.4,distance:0,activityName:'not exposed',averageHR:120};
const proof=async p=>({...p,grabacionIndependienteVerificada:true,origen:'garmin_directo',verificada:true,permisoAnalitica:true,linaje:['garmin_directo']});
const vínculo=async({athleteId})=>({athleteId,autorizada:true,permisoAnalitica:true});
const json=x=>new Response(JSON.stringify(x),{status:200});
function fixture(pages=[[row]],over={}){
 const calls=[];
 const fetcher=async(u,o)=>{calls.push([u,o]);assert.equal(o.redirect,'error');assert.equal(o.cache,'no-store');if(o.method==='POST')return new Response('fixture.valid.token');const page=Number(new URL(u).searchParams.get('start'))/30;return pages[page] instanceof Response?pages[page]:json(pages[page]);};
 const reader=crearLectorGarminPersonal({env,fetcher,verificarVinculo:vínculo,verificarOrigenActividad:proof,...over});return {reader,calls};
}
test('direct Garmin reader only uses official host, maps verified UTC, preserves zero and drops raw fields',async()=>{
 const {reader,calls}=fixture();
 const [r]=await reader(q);assert.equal(r.externalId,'123');assert.equal(r.startedAt,'2026-12-24T14:02:03.000Z');assert.equal(r.discipline,'run');assert.equal(r.durationS,3600);assert.equal(r.distanceM,0);assert.equal(r.activityName,undefined);assert.equal(r.averageHR,undefined);assert.equal(r.identidad,null);
 assert.equal(calls.length,2);const search=new URL(calls[1][0]);assert.equal(search.searchParams.get('startDate'),'2026-12-23');assert.equal(search.searchParams.get('endDate'),'2026-12-25');assert.ok(calls.every(([u])=>new URL(u).hostname==='personal.connectapi.garmin.com'));assert.equal(calls[0][1].headers.Authorization,'ApiKey synthetic_fixture_only');assert.equal(calls[1][1].headers.Authorization,'Bearer fixture.valid.token');
});
test('disabled, unbound, wrong owner and invalid window do not call Garmin',async()=>{
 assert.throws(()=>fixture([], {env:{...env,IRONMAN_GARMIN_PERSONAL_ENABLED:'false'}}),{code:'garmin_no_configurado'});
 const f=fixture();await assert.rejects(f.reader({...q,athleteId:B}),{code:'garmin_titular_no_autorizado'});await assert.rejects(f.reader({...q,hasta:'2027-01-10T05:00:00.000Z'}),{code:'garmin_rango_invalido'});assert.equal(f.calls.length,0);
 const unbound=fixture([], {verificarVinculo:async()=>({autorizada:true,athleteId:B,permisoAnalitica:true})});await assert.rejects(unbound.reader(q),{code:'garmin_vinculo_no_verificado'});assert.equal(unbound.calls.length,0);
});
test('unknown or restricted activity lineage, time, multisport and unstable pagination fail whole batch',async()=>{
 for(const [x,code] of [[{...row,parent:true},'garmin_sesion_requiere_revision'],[{...row,parentActivityId:99},'garmin_sesion_requiere_revision'],[{...row,activityType:{typeKey:'multisport'}},'garmin_sesion_requiere_revision'],[{...row,startTimeGMT:'2026-02-30 10:00:00'},'garmin_fecha_no_verificada'],[{...row,duration:-5},'garmin_medicion_invalida']])await assert.rejects(fixture([[x]]).reader(q),{code});
 await assert.rejects(fixture([[row,row]]).reader(q),{code:'garmin_paginacion_inestable'});
 await assert.rejects(fixture([[row]],{verificarOrigenActividad:async p=>({...await proof(p),linaje:['strava','garmin_directo']})}).reader(q),{code:'procedencia_no_autorizada'});
 await assert.rejects(fixture([[row]],{verificarOrigenActividad:async p=>({...await proof(p),grabacionIndependienteVerificada:false})}).reader(q),{code:'garmin_origen_no_verificado'});
});
test('pagination bounded, exact UTC boundaries, no partial result on rate limit',async()=>{
 const page=n=>Array.from({length:30},(_,i)=>({...row,activityId:1000+n*30+i}));
 const f=fixture([page(0),[{...row,activityId:42,startTimeGMT:'2026-12-25 05:00:00'}]]);assert.equal((await f.reader(q)).length,30);assert.equal(f.calls.length,3);
 await assert.rejects(fixture([page(0),page(1),page(2)]).reader(q),{code:'garmin_ventana_demasiado_amplia'});
 await assert.rejects(fixture([page(0),new Response('',{status:429})]).reader(q),{code:'garmin_limite_temporal'});
});
test('connects to canonical history service without persisting partial or unauthorized batches',async()=>{
 let writes=0;
 const service=reader=>crearHistorialDeportivo({verificarSesion:async()=>({autorizada:true,athleteId:A}),leerProveedor:reader,repositorio:{listar:async()=>[],guardar:async(a,rows)=>{writes++;assert.equal(a,A);assert.equal(rows.length,1);return {sesiones:1};}}});
 assert.deepEqual(await service(fixture().reader).sincronizar('synthetic-session',q),{sesiones:1});
 await assert.rejects(service(fixture([[row,{...row,activityId:124,parent:true}]]).reader).sincronizar('synthetic-session',q),{code:'garmin_sesion_requiere_revision'});
 assert.equal(writes,1);
});
