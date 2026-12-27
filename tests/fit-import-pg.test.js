import test from 'node:test';
import assert from 'node:assert/strict';
import {crearRepositorioImportacionesFIT} from '../lib/fit-import-pg.js';
import {auditarSeries} from '../lib/sport-data-engine.js';
const a='00000000-0000-4000-8000-000000000001';
const procedencia={origen:'fit_original_atleta',linaje:['fit_original_atleta'],verificada:true};
const auditoria=auditarSeries({procedencia,sesion:{sport:'cycling',subSport:'road'},muestras:[{t:0,potenciaW:0,gps:[10,20]},{t:1,potenciaW:150,gps:[11,21]}]});
const g={index:0,disciplina:'bike',modalidad:'bici_exterior',startedAt:'2025-01-01T00:00:00.000Z',durationS:1,elapsedS:1,distanceM:null,auditoria};
const dato={version:1,hash:'a'.repeat(64),origen:'fit_original_atleta',grupos:[g],noAsignados:0};
function fake({duplicate=false}={}){
 const calls=[];
 const sql=()=>{throw Error('fuera de transaccion');};
 sql.begin=async f=>f(async (s,...args)=>{calls.push({strings:s.join(''),args});return calls.length===1&&!duplicate?[{sha256:dato.hash}]:[];});
 return {repo:crearRepositorioImportacionesFIT(sql),calls};
}
test('repositorio proyecta columnas, no guarda objetos ni latitudes; duplicado no escribe filas hijas',async()=>{
 const f=fake(),d=fake({duplicate:true});
 assert.deepEqual(await f.repo.guardarImportacion(a,{...dato,bytes:new Uint8Array([1,2]),grupos:[{...g,gps:[10,20]}]}),{duplicado:false});
 assert.equal(f.calls.length,2);
 assert.ok(f.calls.every(x=>x.args.every(v=>v===null||typeof v==='number'||typeof v==='string')));
 assert.equal(f.calls[1].args.includes('2025-01-01T00:00:00.000Z'),true);
 assert.equal(f.calls[1].args.includes(20),false);
 assert.deepEqual(await d.repo.guardarImportacion(a,dato),{duplicado:true});
 assert.equal(d.calls.length,1);
});
test('validación del origen, conteos y tiempo ocurre antes de abrir transacción',async()=>{
 const f=fake();
 for(const d of [{...dato,origen:'strava'},{...dato,hash:'x'},{...dato,grupos:[{...g,startedAt:'invalido'}]},{...dato,grupos:[{...g,auditoria:{...auditoria,muestras:-1}}]}]){
   await assert.rejects(f.repo.guardarImportacion(a,d),/importacion_fit_invalida/);
 }
 assert.equal(f.calls.length,0);
});
