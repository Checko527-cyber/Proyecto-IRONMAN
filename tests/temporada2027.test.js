import test from 'node:test';
import assert from 'node:assert/strict';
import {RACES_2027,PHASES_2027,OPTIONAL_2027,plan2027,contextoTemporada,daysUntil,carrerasDashboard} from '../lib/temporada2027.js';
import {desplazarFecha} from '../lib/fecha-bogota.js';
test('exactamente cinco carreras, dos picos A; opciones antiguas no reactivan maratones',()=>{
 assert.deepEqual(Object.keys(RACES_2027),['victoria','narino','mmb','allianz','cartagena']);
 assert.deepEqual(Object.values(RACES_2027).filter(r=>r.priority==='A').map(r=>r.id),['victoria','cartagena']);
 for(const legacy of ['berlin','chicago','pendiente'])assert.equal(Object.keys(plan2027(legacy).races).length,5);
 assert.equal(RACES_2027.allianz.status,'fecha_proyectada');
 assert.equal(OPTIONAL_2027.status,'opcional_no_programada');
 assert.ok(!carrerasDashboard().some(r=>r.id===OPTIONAL_2027.id));
 assert.equal(RACES_2027.narino.conditional,true);
 assert.deepEqual(RACES_2027.narino.distances,[1.5,40,11]);
});
test('periodización continua, fechas de carrera y recuperación',()=>{
 PHASES_2027.forEach((p,i)=>{assert.ok(p.from<=p.to);if(i)assert.equal(desplazarFecha(PHASES_2027[i-1].to,1),p.from);});
 assert.equal(contextoTemporada('2027-05-31').phase.easy,true);
 assert.equal(contextoTemporada('2027-06-12').phase.easy,true);
 assert.equal(contextoTemporada('2027-07-25').phase.focus,'mmb');
 assert.equal(contextoTemporada('2027-11-29').next,null);
 assert.equal(daysUntil(RACES_2027.narino.date,new Date('2027-05-30T12:00:00Z')),13);
});
test('cuenta atrás Bogotá, incluidas horas antes de medianoche local',()=>{
 assert.equal(daysUntil('2027-05-30',new Date('2026-11-08T12:00:00Z')),203);
 assert.equal(daysUntil('2027-05-30',new Date('2027-05-30T03:00:00Z')),1);
 assert.equal(daysUntil('2027-05-30',new Date('2027-05-30T05:00:00Z')),0);
});
