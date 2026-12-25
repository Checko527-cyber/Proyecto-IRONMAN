import {desplazarFecha, enRango, fechaBogota} from './fecha-bogota.js';

// Proyección general V1.1. No contiene sesiones importadas ni datos de salud.
export const VERSION_PLAN_BASE = '1.1';
const sesiones = [
 ['Fuerza A','fuerza',null], ['Rodillo','bici',null],
 ['Carrera','carrera','Miércoles'], ['Ascenso','bici','Jueves'],
 ['Fuerza B','fuerza',null], ['Natación técnica','natación',null],
 ['Ascenso','bici','Sábado'], ['Carrera','carrera','Sábado'],
 ['Bicicleta','bici','Domingo'], ['Carrera','carrera','Domingo'],
];
export const PLAN_BASE = Object.freeze([
 ['2026-12-01','Base',40,55,55,70,40,45,55,20,80,20],
 ['2026-12-07','Base',45,55,65,85,45,60,60,25,100,30],
 ['2026-12-14','Carga',45,70,80,90,45,60,65,35,105,35],
 ['2026-12-21','Descarga',35,50,60,70,35,50,60,20,80,20],
 ['2026-12-28','Transición',45,65,70,90,45,60,60,30,100,35],
 ['2027-01-04','Carga',45,75,85,95,45,60,65,30,115,45],
 ['2027-01-11','Carga',45,75,85,100,45,60,65,35,110,40],
 ['2027-01-18','Descarga',35,55,65,80,35,55,60,25,100,30],
 ['2027-01-25','Evaluación',40,70,75,90,40,60,65,30,115,45],
].map(([inicio,fase,...minutos],i)=>Object.freeze({
 numero:i+1, inicio, fin:desplazarFecha(inicio,i===0?5:6), fase,
 total:minutos.reduce((a,b)=>a+b,0),
 sesiones:Object.freeze(sesiones.map(([nombre,disciplina,dia],j)=>Object.freeze({nombre,disciplina,dia,minutos:minutos[j]}))),
})));

export function semanaEnBogota(ahora=new Date()){
 const fecha=fechaBogota(ahora);
 return PLAN_BASE.find(s=>enRango(fecha,s.inicio,s.fin))??null;
}

export function volumenPorDisciplina(semana){
 return semana.sesiones.reduce((grupos,{disciplina,minutos})=>{
   grupos[disciplina]=(grupos[disciplina]??0)+minutos;
   return grupos;
 },{});
}

export function duracionPlan(minutos){
 const horas=Math.floor(minutos/60), resto=minutos%60;
 return [horas&&horas+' h',resto&&resto+' min'].filter(Boolean).join(' ')||'0 min';
}

// Distribución de la rutina vigente por día, sin alterar minutos ni histórico.
export function aplicarSemanaBase(week){
 const base=PLAN_BASE.find(s=>s.inicio===week.start&&s.inicio>='2026-12-21');
 if(!base)return week;
 const byDay=[[],[0,1],[2],[3,4],[5],[6,7],[8,9]];
 const dias=['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'];
 const sportMap={fuerza:'strength',bici:'bike',carrera:'run','natación':'swim'};
 const tagMap={strength:'str',bike:'bike',run:'run',swim:'swim'};
 const days=byDay.map((ids,i)=>{
   const ss=ids.map(n=>base.sesiones[n]);
   if(!ss.length)return {...week.days[i],d:dias[i],t:'Descanso',dmin:0,grupos:[]};
   const grupos=ss.map(s=>({sport:sportMap[s.disciplina],min:s.minutos}));
   const main=grupos.reduce((a,b)=>a.min>=b.min?a:b);
   return {d:dias[i],t:ss.map(s=>s.nombre+' '+s.minutos+' min').join(' + '),tag:'<span class="tag t-'+tagMap[main.sport]+'">'+ss.map(s=>s.disciplina).join(' + ')+'</span>',dmin:ss.reduce((n,s)=>n+s.minutos,0),grupos,
     detail:ss.map(s=>s.nombre+' · '+s.minutos+' min (incluye calentamiento y vuelta a la calma)').join('<br>'),
     obj:'Plan base V1.1 · intensidad según recuperación y prescripción vigente. No compensar sesiones perdidas.',tip:'Prioridad a las prescripciones importadas del entrenador.'};
 });
 return {...week,days,volMin:base.total,vol:duracionPlan(base.total),focus:base.fase,note:'Plan base V1.1 · '+base.fase+' · '+duracionPlan(base.total)+' orientativas. Prescripciones importadas prevalecen.'};
}
