import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import postgres from 'postgres';
import {Encoder,Profile} from '@garmin/fitsdk';
import {crearImportadorFIT} from '../lib/fit-original-import.js';
import {crearRepositorioImportacionesFIT} from '../lib/fit-import-pg.js';

// Connection fixed to a disposable CI service, never real project env.
if(process.env.GITHUB_ACTIONS!=='true')throw Error('Solo PostgreSQL efimero CI');
const opts={host:'127.0.0.1',port:5432,database:'postgres',username:'postgres',
 password:'synthetic-ci-only',max:1,prepare:false,connect_timeout:5,ssl:false};
const connect=()=>postgres(opts);
const admin=connect(),a=connect(),b=connect();
const idA='00000000-0000-4000-8000-000000000011',idB='00000000-0000-4000-8000-000000000012';
const M=Profile.MesgNum,start=new Date('2025-01-01T01:00:00.000Z'),end=new Date(+start+10000);
const e=new Encoder();
e.writeMesg({mesgNum:M.FILE_ID,type:'activity',manufacturer:'garmin',timeCreated:start});
e.writeMesg({mesgNum:M.RECORD,timestamp:start,power:0,heartRate:100,positionLat:500000,positionLong:500000});
e.writeMesg({mesgNum:M.RECORD,timestamp:end,power:100,heartRate:110,positionLat:500100,positionLong:500100});
const summary={startTime:start,timestamp:end,sport:'cycling',subSport:'road',totalElapsedTime:10,totalTimerTime:9,totalDistance:30};
e.writeMesg({mesgNum:M.LAP,...summary});e.writeMesg({mesgNum:M.SESSION,...summary});
e.writeMesg({mesgNum:M.ACTIVITY,type:'manual',timestamp:end,numSessions:1,totalTimerTime:9});
const bytes=e.close(), recibo='fixture-origen';
const servicio=sql=>crearImportadorFIT({
 verificarSesion:async s=>s==='a'?{autorizada:true,athleteId:idA}:s==='b'?{autorizada:true,athleteId:idB}:null,
 verificarOrigen:async args=>({...args,origen:'fit_original_atleta',linaje:['fit_original_atleta'],verificada:true}),
 repositorio:crearRepositorioImportacionesFIT(sql)
});
try{
 for(const role of ['anon','authenticated'])await admin.unsafe("DO $$ BEGIN CREATE ROLE "+role+" NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$");
 const ddl=await readFile(new URL('../db/ironman_fit_import_staging.sql',import.meta.url),'utf8');
 await admin.unsafe(ddl);
 await admin.unsafe(ddl); // idempotent setup
 await assert.rejects(servicio(a).importar('intruso',{bytes,recibo}),{code:'no_autorizado'});
 const results=await Promise.all([servicio(a).importar('a',{bytes,recibo}),servicio(b).importar('a',{bytes,recibo})]);
 assert.equal(results.filter(x=>x.duplicado).length,1);
 assert.equal((await servicio(b).importar('b',{bytes,recibo})).duplicado,false);
 await a.end({timeout:2});await b.end({timeout:2});
 const otra=connect();
 try{
   assert.equal((await servicio(otra).importar('a',{bytes,recibo})).duplicado,true);
   const rows=await otra`SELECT athlete_id, count(*)::int AS n FROM ironman_sport.fit_import_sessions WHERE athlete_id IN (${idA},${idB}) GROUP BY athlete_id ORDER BY athlete_id`;
   assert.deepEqual(rows.map(r=>[r.athlete_id,r.n]),[[idA,1],[idB,1]]);
   const [row]=await otra`SELECT duration_s,power_count,gps_count FROM ironman_sport.fit_import_sessions WHERE athlete_id=${idA}`;
   assert.equal(row.duration_s,9);assert.equal(row.power_count,2);assert.equal(row.gps_count,2);
   for(const role of ['anon','authenticated'])await assert.rejects(otra.begin(async tx=>{
     await tx.unsafe('SET LOCAL ROLE '+role);
     await tx`SELECT count(*) FROM ironman_sport.fit_import_sessions`;
   }),err=>err.code==='42501');
 }finally{await otra.end({timeout:2});}
 console.log('PASS FIT staging real PostgreSQL: binary, concurrency, idempotence, subject isolation, reconnection, default denial');
}finally{await Promise.allSettled([a.end({timeout:2}),b.end({timeout:2}),admin.end({timeout:2})]);}
