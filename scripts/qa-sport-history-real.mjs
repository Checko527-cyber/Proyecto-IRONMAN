import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {crearRepositorioDeportivo} from '../lib/sport-history-pg.js';
import {crearHistorialDeportivo} from '../lib/sport-history-service.js';

export async function comprobarHistorialReal({admin,conectar}){
 const migration=await readFile(new URL('../db/ironman_sport_history.sql',import.meta.url),'utf8');
 await admin.unsafe(migration);
 await admin.unsafe(migration);
 const a='00000000-0000-4000-8000-000000000001', b='00000000-0000-4000-8000-000000000002';
 const input={desde:'2026-12-11T00:00:00-05:00',hasta:'2026-12-12T00:00:00-05:00'};
 const principal={provider:'intervals',externalId:'fixture-primary',discipline:'bike',startedAt:'2026-12-11T12:00:00Z',durationS:3000,distanceM:22000};
 const respaldo={...principal,provider:'strava',externalId:'fixture-secondary',durationS:3100,distanceM:21300};
 const verificarSesion=async token=>token==='fixture-a'?{autorizada:true,athleteId:a}:token==='fixture-b'?{autorizada:true,athleteId:b}:null;
 const inicial=await conectar(), paralelo=await conectar();
 try{
   const servicio=(sql,items)=>crearHistorialDeportivo({verificarSesion,leerProveedor:async()=>items,repositorio:crearRepositorioDeportivo(sql)});
   await assert.rejects(servicio(inicial,[principal]).sincronizar('no acceso',input),{code:'no_autorizado'});
   const r=await Promise.all([servicio(inicial,[respaldo]).sincronizar('fixture-a',input),servicio(paralelo,[principal]).sincronizar('fixture-a',input)]);
   assert.equal(r.reduce((sum,x)=>sum+x.nuevas,0),1);
   assert.deepEqual(await servicio(inicial,[principal]).sincronizar('fixture-a',input),{sesiones:1,nuevas:0});
   assert.deepEqual(await servicio(inicial,[{...principal,startedAt:'2026-12-11T12:00:01Z'}]).sincronizar('fixture-a',input),{sesiones:1,nuevas:0});
   assert.deepEqual(await servicio(inicial,[respaldo]).sincronizar('fixture-a',input),{sesiones:1,nuevas:0});
   assert.deepEqual(await servicio(paralelo,[]).listar('fixture-b',input),[]);
   // Las dos sesiones SQL iniciales se cierran. La tercera debe releer el registro.
 }finally{
   await Promise.all([inicial.end({timeout:2}),paralelo.end({timeout:2})]);
 }
 const otra=await conectar();
 try{
   const servicio=crearHistorialDeportivo({verificarSesion,leerProveedor:async()=>[principal],repositorio:crearRepositorioDeportivo(otra)});
   const [sesion]=await servicio.listar('fixture-a',input);
   assert.equal(sesion.durationS,3000);
   assert.equal(sesion.distanceM,22000);
   assert.equal(sesion.preferredSource,'intervals');
   assert.equal((await servicio.listar('fixture-a',input)).length,1);
   assert.deepEqual(await servicio.sincronizar('fixture-b',input),{sesiones:1,nuevas:1});
   const [otro]=await servicio.listar('fixture-b',input);
   assert.notEqual(sesion.id,otro.id);
   const [p]=await admin`SELECT count(*)::integer AS cantidad FROM ironman_sport.source_ids WHERE athlete_id=${a}`;
   assert.equal(p.cantidad,2);
   for(const rol of ['anon','authenticated']){
      await assert.rejects(admin.begin(async tx=>{
        await tx.unsafe('SET LOCAL ROLE '+rol); // Rol fijo de la lista de fixtures.
        await tx`SELECT * FROM ironman_sport.sessions`;
      }),error=>error.code==='42501');
   }
 }finally{await otra.end({timeout:2});}
 console.log('PASS historial PostgreSQL: dos fuentes concurrentes, replay, sesión nueva, aislamiento, permisos por defecto');
}
