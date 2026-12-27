import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {Encoder,Profile} from '@garmin/fitsdk';
import {crearImportadorFIT} from '../lib/fit-original-import.js';
import {crearRepositorioImportacionesFIT} from '../lib/fit-import-pg.js';
import {claveGrabacionFIT,crearLectorStagingFIT} from '../lib/fit-staging-reader.js';
import {crearRepositorioDeportivo} from '../lib/sport-history-pg.js';
import {crearHistorialDeportivo} from '../lib/sport-history-service.js';

export async function comprobarHistorialReal({admin,conectar}){
 for(const path of ['ironman_sport_history.sql','ironman_fit_import_staging.sql']){
   const migration=await readFile(new URL('../db/'+path,import.meta.url),'utf8');await admin.unsafe(migration);await admin.unsafe(migration);
 }
 const a='00000000-0000-4000-8000-000000000001', b='00000000-0000-4000-8000-000000000002';
 const rango={desde:'2025-01-01T00:00:00Z',hasta:'2025-01-02T00:00:00Z'};
 const verificarSesion=async token=>token==='fixture-a'?{autorizada:true,athleteId:a}:token==='fixture-b'?{autorizada:true,athleteId:b}:null;
 const base=new Date('2025-01-01T12:00:00Z'),t=s=>new Date(+base+s*1000);
 const e=new Encoder(), M=Profile.MesgNum;
 e.writeMesg({mesgNum:M.FILE_ID,type:'activity',manufacturer:'garmin',timeCreated:base});
 for(const n of [0,10,60,65,70,130])e.writeMesg({mesgNum:M.RECORD,timestamp:t(n),heartRate:110,power:n<60?100:undefined});
 const series=[
  {sport:'cycling',subSport:'road',startTime:t(0),timestamp:t(60),totalElapsedTime:60,totalTimerTime:59},
  {sport:'transition',subSport:'bikeToRunTransition',startTime:t(60),timestamp:t(70),totalElapsedTime:10,totalTimerTime:10},
  {sport:'running',subSport:'track',startTime:t(70),timestamp:t(130),totalElapsedTime:60,totalTimerTime:58,totalDistance:150}
 ];
 for(const s of series){e.writeMesg({mesgNum:M.LAP,...s});e.writeMesg({mesgNum:M.SESSION,...s});}
 e.writeMesg({mesgNum:M.ACTIVITY,type:'manual',numSessions:3,totalTimerTime:127,timestamp:t(130)});
 const bytes=e.close(),hash=createHash('sha256').update(bytes).digest('hex');
 const ident={tipo:'grabacion_verificada',verificada:true,clave:claveGrabacionFIT(hash,0)};
 const procede={origen:'intervals',linaje:['garmin_directo','intervals'],verificada:true,permisoAnalitica:true};
 const respaldo={provider:'intervals',externalId:'fixture-secondary',discipline:'bike',startedAt:t(2).toISOString(),durationS:62,distanceM:210,procedencia:procede,identidad:ident};
 const ambiguo={...respaldo,externalId:'fixture-ambiguous',startedAt:t(1).toISOString(),identidad:null};
 const diferente={...respaldo,externalId:'fixture-distinct',startedAt:t(3600).toISOString(),identidad:null};
 const inicial=await conectar(),paralelo=await conectar();
 try{
   const importador=crearImportadorFIT({verificarSesion,verificarOrigen:async q=>({...q,origen:'fit_original_atleta',linaje:['fit_original_atleta'],verificada:true}),
      repositorio:crearRepositorioImportacionesFIT(inicial)});
   assert.equal((await importador.importar('fixture-a',{bytes,recibo:'original-fixture'})).sesiones,3);
   const servicio=(sql,items)=>crearHistorialDeportivo({verificarSesion,leerProveedor:items===undefined?crearLectorStagingFIT(sql):async()=>items,repositorio:crearRepositorioDeportivo(sql)});
   await assert.rejects(servicio(inicial).sincronizar('no acceso',rango),{code:'no_autorizado'});
   const r=await Promise.all([servicio(inicial).sincronizar('fixture-a',rango),servicio(paralelo,[respaldo]).sincronizar('fixture-a',rango)]);
   assert.equal(r.reduce((sum,x)=>sum+x.nuevas,0),2);
   assert.deepEqual(await servicio(inicial).sincronizar('fixture-a',rango),{sesiones:2,nuevas:0,pendientes:0});
   assert.deepEqual(await servicio(inicial,[ambiguo]).sincronizar('fixture-a',rango),{sesiones:0,nuevas:0,pendientes:1});
   assert.equal((await servicio(inicial,[]).listar('fixture-a',rango)).length,2);
   assert.deepEqual(await servicio(inicial,[{...ambiguo,identidad:ident}]).sincronizar('fixture-a',rango),{sesiones:1,nuevas:0,pendientes:0});
   const [resuelto]=await admin`SELECT resolved_session_id AS id FROM ironman_sport.pending_observations WHERE athlete_id=${a} AND external_id='fixture-ambiguous'`;
   assert.ok(resuelto.id);
   assert.deepEqual(await servicio(inicial,[diferente]).sincronizar('fixture-a',rango),{sesiones:1,nuevas:1,pendientes:0});
   await assert.rejects(servicio(inicial,[{...diferente,identidad:ident}]).sincronizar('fixture-a',rango),/identidad_de_sesion_en_conflicto/);
   await assert.rejects(servicio(inicial,[{...respaldo,procedencia:{...procede,linaje:['strava','intervals']}}]).sincronizar('fixture-a',rango),{code:'procedencia_no_autorizada'});
   assert.deepEqual(await servicio(paralelo).sincronizar('fixture-b',rango),{sesiones:0,nuevas:0,pendientes:0});
   assert.deepEqual(await servicio(paralelo,[]).listar('fixture-b',rango),[]);
 }finally{await Promise.all([inicial.end({timeout:2}),paralelo.end({timeout:2})]);}
 const otra=await conectar();
 try{
   const servicio=items=>crearHistorialDeportivo({verificarSesion,leerProveedor:async()=>items,repositorio:crearRepositorioDeportivo(otra)});
   const rows=await servicio([]).listar('fixture-a',rango);
   assert.equal(rows.length,3);
   const bike=rows.find(r=>r.discipline==='bike'&&r.preferredSource==='fit_original_atleta');
   assert.equal(bike.durationS,59);assert.equal(bike.distanceM,210);
   assert.equal(bike.durationSource,'fit_original_atleta');assert.equal(bike.distanceSource,'intervals');
   const [lineage]=await admin`SELECT duration_lineage,distance_lineage FROM ironman_sport.sessions WHERE athlete_id=${a} AND id=${bike.id}`;
   assert.deepEqual([lineage.duration_lineage,lineage.distance_lineage],['fit_original_atleta','garmin_directo>intervals']);
   assert.deepEqual(await servicio([respaldo]).sincronizar('fixture-b',rango),{sesiones:1,nuevas:1,pendientes:0});
   const [otro]=await servicio([]).listar('fixture-b',rango);assert.notEqual(bike.id,otro.id);
   for(const rol of ['anon','authenticated'])await assert.rejects(admin.begin(async tx=>{
     await tx.unsafe('SET LOCAL ROLE '+rol);await tx`SELECT * FROM ironman_sport.sessions`;
   }),error=>error.code==='42501');
 }finally{await otra.end({timeout:2});}
 console.log('PASS historial PostgreSQL: FIT staging -> canonical, atomic original identity, per-field lineage, ambiguous quarantine, reconnect, subject isolation');
}
