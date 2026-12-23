import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PLAN_BASE, semanaEnBogota, volumenPorDisciplina, duracionPlan, aplicarSemanaBase} from '../lib/plan-base-invierno.js';

test('las nueve semanas y sus sesiones reflejan la revisión vigente del plan documentado',()=>{
 const texto=readFileSync(new URL('../docs/training/2026-12_2027-01-plan-base.md',import.meta.url),'utf8').split('## V1.1')[1];
 const filas=texto.split('\n').filter(linea=>/^\| \d \|/.test(linea)).map(linea=>linea.split('|').slice(3,-1).map(Number));
 assert.deepEqual(PLAN_BASE.map(semana=>[...semana.sesiones.map(x=>x.minutos),semana.total]),filas);
 assert.equal(PLAN_BASE.reduce((a,s)=>a+s.total,0),5250);
 assert.deepEqual(PLAN_BASE.filter(s=>s.fase==='Descarga').map(s=>s.numero),[4,8]);
});

test('los límites de semana siguen Bogotá y no marcan como actual fuera del plan',()=>{
 assert.equal(semanaEnBogota(new Date('2026-12-14T04:59:59Z')).numero,2);
 assert.equal(semanaEnBogota(new Date('2026-12-14T05:00:00Z')).numero,3);
 assert.equal(semanaEnBogota(new Date('2027-02-01T04:59:59Z')).numero,9);
 assert.equal(semanaEnBogota(new Date('2027-02-01T05:00:00Z')),null);
 assert.equal(semanaEnBogota(new Date('2026-12-01T04:59:59Z')),null);
});

test('el resumen suma cada sesión una vez y no asigna días desconocidos',()=>{
 for(const s of PLAN_BASE){
   assert.equal(Object.values(volumenPorDisciplina(s)).reduce((a,b)=>a+b,0),s.total);
   assert.equal(s.sesiones.filter(s=>s.dia===null).length,4);
 }
 assert.deepEqual(volumenPorDisciplina(PLAN_BASE[2]),{fuerza:90,bici:330,carrera:150,'natación':60});
 assert.equal(duracionPlan(630),'10 h 30 min');
 assert.equal(duracionPlan(480),'8 h');
});

test('programación semanal usa el total y los grupos separados del plan base vigente',()=>{const base=PLAN_BASE[3];const row=aplicarSemanaBase({start:base.inicio,days:Array.from({length:7},()=>({}))});assert.equal(row.volMin,480);assert.equal(row.days.reduce((s,d)=>s+d.dmin,0),480);assert.deepEqual(row.days[1].grupos,[{sport:'strength',min:35},{sport:'bike',min:50}]);assert.equal(row.days[0].dmin,0);assert.equal(row.days[6].grupos.length,2);});
