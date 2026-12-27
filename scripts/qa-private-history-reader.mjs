// Synthetic disposable DB only. Never execute this fixture against production.
import assert from 'node:assert/strict';
import {crearLectorHistorialPrivado} from '../lib/private-history-reader.js';
import {crearVerificadorPropietario} from '../lib/ironman-owner-auth.js';
import {crearConsumidorHistorial} from '../lib/private-history-consumer.js';
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002';
const ra='ironman_sport_reader_qa_a',rb='ironman_sport_reader_qa_b',group='ironman_sport_reader_qa_group';
export async function comprobarConsumidorPrivado({admin,conectar}){
 if(process.env.GITHUB_ACTIONS!=='true')throw Error('Solo para PostgreSQL efímero del runner CI');
 await admin.unsafe(`
 CREATE ROLE ${group} NOLOGIN;
 CREATE ROLE ${ra} LOGIN INHERIT PASSWORD 'synthetic-sport-reader-ci-only';
 CREATE ROLE ${rb} LOGIN INHERIT PASSWORD 'synthetic-sport-reader-ci-only';
 GRANT ${group} TO ${ra},${rb};
 CREATE TABLE ironman_sport.reader_bindings(role_name text PRIMARY KEY,athlete_id uuid NOT NULL);
 ALTER TABLE ironman_sport.reader_bindings ENABLE ROW LEVEL SECURITY;
 ALTER TABLE ironman_sport.reader_bindings FORCE ROW LEVEL SECURITY;
 REVOKE ALL ON ironman_sport.reader_bindings FROM PUBLIC,anon,authenticated;
 INSERT INTO ironman_sport.reader_bindings VALUES ('${ra}','${A}'),('${rb}','${B}');
 GRANT USAGE ON SCHEMA ironman_sport TO ${group};
 GRANT SELECT(role_name,athlete_id) ON ironman_sport.reader_bindings TO ${group};
 GRANT SELECT(id,athlete_id,started_at,discipline,duration_s,distance_m,preferred_source,duration_source,distance_source,last_changed_at) ON ironman_sport.sessions TO ${group};
 GRANT SELECT(athlete_id,started_at,resolved_session_id) ON ironman_sport.pending_observations TO ${group};
 CREATE POLICY qa_binding ON ironman_sport.reader_bindings FOR SELECT TO ${group} USING(role_name=current_user::text);
 CREATE POLICY qa_sessions ON ironman_sport.sessions FOR SELECT TO ${group} USING(
 EXISTS(SELECT 1 FROM ironman_sport.reader_bindings b WHERE b.role_name=current_user::text AND b.athlete_id=sessions.athlete_id));
 CREATE POLICY qa_pending ON ironman_sport.pending_observations FOR SELECT TO ${group} USING(
 EXISTS(SELECT 1 FROM ironman_sport.reader_bindings b WHERE b.role_name=current_user::text AND b.athlete_id=pending_observations.athlete_id));
 `);
 const rango={desde:'2025-01-01T05:00:00.000Z',hasta:'2025-01-02T05:00:00.000Z'};
 const lector=role=>crearLectorHistorialPrivado({rolEsperado:role,conectar:()=>conectar(role)});
 assert.equal((await lector(ra)({athleteId:A,...rango})).rows.length,3);
 assert.equal((await lector(rb)({athleteId:B,...rango})).rows.length,1);
 await assert.rejects(lector(ra)({athleteId:B,...rango}),{code:'titular_bd_no_autorizado'});
 const db=conectar(ra);
 try{
  const rows=await db`SELECT athlete_id::text AS a FROM ironman_sport.sessions`;
  assert.equal(rows.length,3);assert.ok(rows.every(r=>r.a===A));
  await assert.rejects(db`UPDATE ironman_sport.sessions SET duration_s=55`,{code:'42501'});
  await assert.rejects(db`SELECT * FROM ironman_sport.source_ids`,{code:'42501'});
  await assert.rejects(db.unsafe('SET ROLE '+rb),{code:'42501'});
 }finally{await db.end({timeout:2});}
 const verify=crearVerificadorPropietario({env:{IRONMAN_AUTH_URL:'https://hifnimutdifkuchxdkrj.supabase.co',IRONMAN_AUTH_OWNER_ID:A,IRONMAN_AUTH_PUBLISHABLE_KEY:'sb_publishable_synthetic_fixture_only'},fetcher:async()=>({ok:true,status:200,json:async()=>({id:A,role:'authenticated'})})});
 let consultas=0;
 const handler=crearConsumidorHistorial({verificarSesion:verify,leerHistorial:async q=>{consultas++;return lector(ra)(q)}});
 const response=()=>({setHeader(){},status(code){this.code=code;return this},json(body){this.body=body;return this}});
 const req={method:'GET',query:{desde:'2025-01-01',hasta:'2025-01-01'},headers:{}};
 assert.equal((await handler(req,response())).code,401);assert.equal(consultas,0);
 req.headers.authorization='Bearer fixture.payload.signature';
 const r=await handler(req,response());assert.equal(r.code,200);assert.equal(r.body.sesiones.length,3);assert.equal(consultas,1);
 // An accidentally elevated read-only role must fail closed even if RLS exists.
 await admin.unsafe('GRANT SELECT ON ironman_sport.source_ids TO '+group);
 try{await assert.rejects(lector(ra)({athleteId:A,...rango}),{code:'rol_lector_no_autorizado'});}
 finally{await admin.unsafe('REVOKE SELECT ON ironman_sport.source_ids FROM '+group);}
 console.log('PASS PostgreSQL private consumer: authenticated owner, independent role binding and RLS, no cross-owner reads, privilege drift rejection, no write access');
}
