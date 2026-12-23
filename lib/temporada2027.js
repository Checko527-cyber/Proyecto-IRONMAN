import {fechaBogota,diasEntre} from './fecha-bogota.js';

// Calendario maestro. Fechas proyectadas no equivalen a fechas oficiales ni a inscripciones.
export const VERSION_TEMPORADA='2027.2';
export const RACES_2027=Object.freeze({
 victoria:{id:'victoria',date:'2027-05-30',name:'IRONMAN 70.3 Victoria',priority:'A',peak:'A1',discipline:'triathlon',status:'programada',distances:[1.9,90,21.1],goalMinutes:390,goal:'6 h 30 (escenario)',exig:78},
 narino:{id:'narino',date:'2027-06-12',name:'Nariño Challenge · Mortales',priority:'B',discipline:'triathlon',status:'programada',conditional:true,distances:[1.5,40,11],goalMinutes:183,goal:'3 h 03 (referencia; recorrido de 11 km a pie)',exig:52},
 mmb:{id:'mmb',date:'2027-07-25',name:'Media Maratón de Bogotá 21K',priority:'B',discipline:'run',status:'programada',distances:[21.1],goalMinutes:120,goal:'Sub 2 h (escenario)',exig:45},
 allianz:{id:'allianz',date:'2027-10-17',name:'Allianz 15K Bogotá',priority:'B',discipline:'run',status:'fecha_proyectada',distances:[15],goalMinutes:null,goal:'Control de ritmo y umbral; sin tiempo objetivo fijado',exig:42},
 cartagena:{id:'cartagena',date:'2027-11-28',name:'IRONMAN 70.3 Cartagena',priority:'A',peak:'A2',discipline:'triathlon',status:'programada',distances:[1.9,90,21.1],goalMinutes:375,goal:'6 h 15 (escenario provisional)',exig:78}
});
export const OPTIONAL_2027=Object.freeze({id:'adidas28',date:'2027-11-07',name:'Adidas Split 28K',status:'opcional_no_programada',discipline:'run',distances:[28],rule:'Revisar después de Allianz. Si continúa la fatiga, hay molestias o interfiere con el específico o afinamiento de Cartagena, descartar. No añadir al calendario, volumen ni taper sin decisión explícita.'});
export const PHASES_2027=Object.freeze([
 {from:'2026-11-09',to:'2026-12-20',title:'Transición y recuperación',main:'Recuperación y reinicio gradual.',focus:'recuperacion',vol:[5,8],bikeL:[60,100],runL:[30,55],foco:'base',easy:true},
 {from:'2026-12-21',to:'2027-01-31',title:'Base de invierno',main:'Conservar plan base V1.1 diciembre–enero; técnica, fuerza, bicicleta aeróbica y carrera fácil. Descargar según recuperación.',focus:'base',vol:[8,10.5],bikeL:[85,140],runL:[55,85],foco:'base'},
 {from:'2027-02-01',to:'2027-03-14',title:'Construcción aeróbica',main:'Progresar natación, bici y carrera sin sacrificar fuerza ni sueño.',focus:'base',vol:[9,11],bikeL:[120,180],runL:[65,95],foco:'tri'},
 {from:'2027-03-15',to:'2027-05-09',title:'Específico Victoria',main:'Bricks progresivos, pacing, nutrición y aguas abiertas con seguridad.',focus:'70.3',vol:[10,12],bikeL:[150,240],runL:[65,105],foco:'tri'},
 {from:'2027-05-10',to:'2027-05-30',title:'Afinamiento y Victoria',main:'Reducir volumen, conservar estímulos breves y llegar recuperado al primer 70.3.',focus:'competencia',vol:[6,9],bikeL:[90,150],runL:[40,65],foco:'tri'},
 {from:'2027-05-31',to:'2027-06-13',title:'Recuperación Victoria / Nariño',main:'Solo 13 días entre carreras. Nada de sobrecarga ni tests máximos; Nariño condicionado a recuperación y confirmación antes de competir.',focus:'recuperacion',vol:[0,5],bikeL:[30,60],runL:[0,30],foco:'base',easy:true},
 {from:'2027-06-14',to:'2027-06-20',title:'Recuperación y retorno',main:'Reintroducir carga progresiva según respuesta al esfuerzo; no recuperar sesiones perdidas.',focus:'recuperacion',vol:[0,6],bikeL:[30,75],runL:[0,35],foco:'base',easy:true},
 {from:'2027-06-21',to:'2027-07-11',title:'Construcción MMB',main:'Ritmo de media maratón, técnica, fuerza y mantenimiento de las tres disciplinas.',focus:'mmb',vol:[8,10],bikeL:[90,150],runL:[65,100],foco:'run'},
 {from:'2027-07-12',to:'2027-07-25',title:'Afinamiento MMB',main:'Conservar ritmo específico sin fatiga extra; media maratón objetivo B.',focus:'mmb',vol:[6,8],bikeL:[60,120],runL:[40,65],foco:'run'},
 {from:'2027-07-26',to:'2027-08-01',title:'Recuperación MMB',main:'Retorno fácil y sin impacto si hay molestias.',focus:'recuperacion',vol:[0,6],bikeL:[30,75],runL:[0,35],foco:'base',easy:true},
 {from:'2027-08-02',to:'2027-09-19',title:'Reconstrucción 70.3',main:'Priorizar bici sostenible, técnica de natación, fuerza y carrera estable.',focus:'base',vol:[9,11],bikeL:[120,195],runL:[65,95],foco:'tri'},
 {from:'2027-09-20',to:'2027-10-17',title:'Específico Cartagena / Allianz',main:'Allianz como control de ritmo, fecha provisional; no perder continuidad en ciclismo y natación.',focus:'70.3',vol:[9,11],bikeL:[150,210],runL:[65,95],foco:'tri'},
 {from:'2027-10-18',to:'2027-11-07',title:'Bloque específico Cartagena',main:'Recuperar tras Allianz; progresar bricks y practicar nutrición. El 28K no figura como sesión ni carrera.',focus:'70.3',vol:[10,12],bikeL:[150,240],runL:[65,105],foco:'tri'},
 {from:'2027-11-08',to:'2027-11-28',title:'Afinamiento y Cartagena',main:'Reducir carga hacia el segundo pico; aclimatación al calor progresiva y estrategia ensayada.',focus:'competencia',vol:[6,9],bikeL:[90,150],runL:[40,65],foco:'tri'},
 {from:'2027-11-29',to:'2027-12-31',title:'Recuperación y transición',main:'Descanso y retorno flexible; evaluar temporada antes de objetivos posteriores.',focus:'recuperacion',vol:[0,6],bikeL:[30,75],runL:[0,35],foco:'base',easy:true}
]);
export function daysUntil(date,now=new Date()){return diasEntre(fechaBogota(now),date);}
export function contextoTemporada(fecha=fechaBogota()){
 const phase=PHASES_2027.find(p=>p.from<=fecha&&p.to>=fecha)||null;
 const races=Object.values(RACES_2027);
 const next=races.find(r=>r.date>=fecha)||null;
 return {version:VERSION_TEMPORADA,fecha,phase,next,daysToNext:next?diasEntre(fecha,next.date):null,optional:OPTIONAL_2027};
}
export function plan2027(){return {version:VERSION_TEMPORADA,phases:PHASES_2027,races:RACES_2027,optional:OPTIONAL_2027,locked:true};}
// Adapter shared by the classic dashboard and the season view.
export function carrerasDashboard(){
 return Object.values(RACES_2027).map(r=>({...r,prio:r.priority,dmin:r.goalMinutes||undefined,corto:r.discipline==='triathlon'?(r.id==='narino'?'Mortales':'70.3'):r.id==='mmb'?'21K':'15K',dist:r.distances.join(' / ')+' km',approx:r.status==='fecha_proyectada',tag:r.discipline==='triathlon'?'<span class="tag t-tri">Triatlón</span>':'<span class="tag t-run">Carrera</span>',meta:r.goal+(r.conditional?' · Sujeta a recuperación tras Victoria.':'')+(r.status==='fecha_proyectada'?' · Fecha orientativa, pendiente de confirmación.':'')}));
}
