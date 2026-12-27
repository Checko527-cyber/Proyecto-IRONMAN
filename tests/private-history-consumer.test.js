import test from 'node:test';
import assert from 'node:assert/strict';
import {crearVerificadorPropietario,extraerBearer} from '../lib/ironman-owner-auth.js';
import {crearConsumidorHistorial,rangoBogota,prepararHistorialVisible} from '../lib/private-history-consumer.js';
import {opcionesLectorPropietario,crearRuntimeHistorialPrivado} from '../lib/private-history-runtime.js';
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002';
const base='https://hifnimutdifkuchxdkrj.supabase.co',auth='Bearer fixture.payload.signature';
const env={IRONMAN_AUTH_URL:base,IRONMAN_AUTH_OWNER_ID:A,IRONMAN_AUTH_PUBLISHABLE_KEY:'sb_publishable_synthetic_fixture_only'};
const user={id:A,role:'authenticated',is_anonymous:false};
const resp=(status,body)=>({status,ok:status>=200&&status<300,json:async()=>body});
const rq={method:'GET',headers:{authorization:auth},query:{desde:'2026-12-24',hasta:'2026-12-24'}};
const rev={rows:[],pendientes:0};
function response(){return {headers:{},setHeader(k,v){this.headers[k]=v;},status(s){this.code=s;return this;},json(x){this.body=x;return this;}};}
const row={id:A,startedAt:'2026-12-24T05:00:00Z',discipline:'swim',durationS:null,distanceM:0,preferredSource:'fit_original_atleta',durationSource:null,distanceSource:'fit_original_atleta',lastChangedAt:'2026-12-24T12:01:00Z',rawLocation:'never returned'};
test('auth accepts only server-verified owner, no redirect, no metadata trust',async()=>{
 const f=crearVerificadorPropietario({env,fetcher:async(u,o)=>{assert.equal(u,base+'/auth/v1/user');assert.equal(o.redirect,'error');assert.equal(o.headers.Authorization,auth);return resp(200,user);}});
 assert.deepEqual(await f(auth),{autorizada:true,athleteId:A});
 for(const x of [{...user,id:B,user_metadata:{role:'owner'}},{...user,is_anonymous:true},{...user,role:'service_role'}]){
  assert.deepEqual(await crearVerificadorPropietario({env,fetcher:async()=>resp(200,x)})(auth),{autorizada:false});
 }
});
test('rejects invalid headers locally and distinguishes auth outage',async()=>{
 const f=crearVerificadorPropietario({env,fetcher:async()=>{throw Error('private detail');}});
 for(const x of [null,[], 'Bearer x','Bearer a.b.c extra','Bearer a.b.c,d.e.f']){assert.equal(extraerBearer(x),null);assert.deepEqual(await f(x),{autorizada:false});}
 await assert.rejects(f(auth),{code:'auth_no_disponible'});
 for(const status of [401,403])assert.deepEqual(await crearVerificadorPropietario({env,fetcher:async()=>resp(status,undefined)})(auth),{autorizada:false});
});
test('auth cannot be configured with another project or privileged key',()=>{
 for(const e of [{...env,IRONMAN_AUTH_URL:'https://example.invalid'},{...env,IRONMAN_AUTH_PUBLISHABLE_KEY:'sb_secret_fixture_value'},{...env,IRONMAN_AUTH_OWNER_ID:'not-a-uuid'}])assert.throws(()=>crearVerificadorPropietario({env:e}),{code:'auth_no_configurada'});
});
test('Bogota inclusive date range, rejects other parameters and invalid calendar',()=>{
 assert.deepEqual(rangoBogota(rq.query),{desde:'2026-12-24T05:00:00.000Z',hasta:'2026-12-25T05:00:00.000Z',desdeLocal:'2026-12-24',hastaLocal:'2026-12-24',zona:'America/Bogota'});
 for(const q of [{...rq.query,athleteId:B},{...rq.query,token:'fixture'},{desde:'2026-02-30',hasta:'2026-03-01'},{desde:'2026-01-01',hasta:'2026-02-01'},{desde:'2026-02-01',hasta:'2026-01-01'},{desde:['2026-12-24'],hasta:'2026-12-24'}])assert.throws(()=>rangoBogota(q),{code:'rango_invalido'});
});
test('transport never opens reader if request or owner is invalid',async()=>{
 let calls=0;
 const handler=crearConsumidorHistorial({verificarSesion:async()=>({autorizada:true,athleteId:A}),leerHistorial:async()=>{calls++;return rev;}});
 for(const [r,s] of [[{...rq,method:'POST'},405],[{...rq,headers:{}},401],[{...rq,query:{...rq.query,athleteId:B}},400]]){
  const result=await handler(r,response());assert.equal(result.code,s);assert.equal(result.headers['Cache-Control'],'private, no-store, max-age=0');
 }
 assert.equal(calls,0);
 const result=await crearConsumidorHistorial({verificarSesion:async()=>({autorizada:false}),leerHistorial:async()=>{calls++;}})(rq,response());
 assert.equal(result.code,401);assert.equal(calls,0);
});
test('project responds with authenticated owner data, not unfiltered fields or absent metrics',async()=>{
 const handler=crearConsumidorHistorial({verificarSesion:async()=>({autorizada:true,athleteId:A}),leerHistorial:async q=>{
   assert.deepEqual(q,{athleteId:A,desde:'2026-12-24T05:00:00.000Z',hasta:'2026-12-25T05:00:00.000Z'});return {rows:[row],pendientes:2};
 }});
 const r=await handler(rq,response());assert.equal(r.code,200);
 assert.equal(r.body.sesiones[0].rawLocation,undefined);assert.equal(r.body.sesiones[0].fechaLocal,'2026-12-24');
 assert.deepEqual(r.body.resumen.swim,{sesiones:1,segundos:null,metros:0,duracionCompleta:false,distanciaCompleta:true});
 assert.equal(r.body.resumen.bike.metros,null);assert.equal(r.body.pendientesRevision,2);assert.equal(r.body.sincronizacionProveedor,'no_verificada_en_esta_lectura');
});
test('empty is not rest, invalid data never yields a misleading success',()=>{
 const v=rangoBogota(rq.query);assert.equal(prepararHistorialVisible(rev,v).estado,'sin_registros_guardados');
 for(const rows of [[row,row],[{...row,startedAt:'2026-12-25T05:00:00Z'}],[{...row,preferredSource:'strava'}],[{...row,distanceM:-1}],[{...row,distanceSource:null}],[{...row,durationS:0,durationSource:'intervals'}]])assert.throws(()=>prepararHistorialVisible({rows,pendientes:0},v),{code:'respuesta_invalida'});
});
test('handler sanitizes authentication, storage and capacity failures',async()=>{
 let status=await crearConsumidorHistorial({verificarSesion:async()=>{throw Error('private fixture')},leerHistorial:async()=>rev})(rq,response());assert.equal(status.code,503);assert.deepEqual(status.body,{error:'autenticacion_no_disponible'});
 for(const [e,code,body] of [[Error('private db fixture'),503,'historial_no_disponible'],[Object.assign(Error('private'),{code:'ventana_demasiado_amplia'}),422,'reduce_el_periodo']]){
  status=await crearConsumidorHistorial({verificarSesion:async()=>({autorizada:true,athleteId:A}),leerHistorial:async()=>{throw e}})(rq,response());assert.equal(status.code,code);assert.deepEqual(status.body,{error:body});
 }
});
const uri='postgresql://ironman_sport_reader_owner_login:synthetic@db.hifnimutdifkuchxdkrj.supabase.co:5432/postgres?sslmode=verify-full';
test('runtime strictly validates dedicated database login and TLS, disabled by default',()=>{
 const o=opcionesLectorPropietario(uri);assert.equal(o.ssl.rejectUnauthorized,true);assert.equal(o.max,1);
 for(const u of [uri.replace('db.hifnimutdifkuchxdkrj.supabase.co','example.invalid'),uri.replace('owner_login','other_login'),uri.replace('verify-full','disable'),uri+'&foo=bar',uri.replace(':5432',':6543')])assert.throws(()=>opcionesLectorPropietario(u),/lectura_privada_no_configurada/);
 assert.throws(()=>crearRuntimeHistorialPrivado({env}),/lectura_privada_no_configurada/);
});
test('runtime does not load driver or CA for unauthorized request',async()=>{
 let calls=0;const handler=crearRuntimeHistorialPrivado({env:{...env,IRONMAN_PRIVATE_READ_ENABLED:'true',IRONMAN_SPORT_READER_DATABASE_URL:uri},fetcher:async()=>resp(200,{...user,id:B}),cargarDriver:async()=>{calls++;},cargarCA:async()=>{calls++;}});
 const r=await handler(rq,response());assert.equal(r.code,401);assert.equal(calls,0);
});
