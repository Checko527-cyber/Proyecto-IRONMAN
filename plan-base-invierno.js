import {PLAN_BASE, VERSION_PLAN_BASE, duracionPlan, semanaEnBogota, volumenPorDisciplina} from './lib/plan-base-invierno.js';

const root=document.getElementById('planBaseInvierno');
if(root){
 const fmt=new Intl.DateTimeFormat('es-CO',{day:'numeric',month:'short',timeZone:'UTC'});
 const fecha=d=>fmt.format(new Date(d+'T12:00:00Z'));
 const tramo=s=>fecha(s.inicio)+' a '+fecha(s.fin);
 const actual=semanaEnBogota();
 const selector=root.querySelector('select');
 const anterior=root.querySelector('[data-plan-step="-1"]');
 const siguiente=root.querySelector('[data-plan-step="1"]');
 const panel=root.querySelector('[data-plan-resumen]');
 const lista=root.querySelector('[data-plan-sesiones]');
 for(const semana of PLAN_BASE){
   const option=document.createElement('option');
   option.value=semana.numero;
   option.textContent='Semana '+semana.numero+' · '+tramo(semana);
   selector.append(option);
 }
 selector.value=actual?.numero ?? (Date.now()<Date.parse(PLAN_BASE[0].inicio+'T05:00:00Z')?1:PLAN_BASE.at(-1).numero);
 root.querySelector('[data-plan-version]').textContent='Proyección base · v'+VERSION_PLAN_BASE;
 function render(){
   const semana=PLAN_BASE[Number(selector.value)-1];
   if(!semana)return;
   anterior.disabled=semana===PLAN_BASE[0];
   siguiente.disabled=semana===PLAN_BASE.at(-1);
   panel.querySelector('strong').textContent=duracionPlan(semana.total)+' previstas';
   panel.querySelector('span').textContent=semana.fase+(actual===semana?' · Semana actual':'');
   panel.querySelector('small').textContent=Object.entries(volumenPorDisciplina(semana)).map(([deporte,minutos])=>deporte+' '+duracionPlan(minutos)).join(' · ');
   const dias=['Miércoles','Jueves','Sábado','Domingo',null];
   lista.replaceChildren(...dias.map(dia=>{
     const group=document.createElement('div');
     const title=document.createElement('h4');
     title.textContent=dia??'Día por definir con tu entrenador';
     group.append(title);
     for(const sesion of semana.sesiones.filter(s=>s.dia===dia)){
       const row=document.createElement('p');
       const name=document.createElement('span'), time=document.createElement('b');
       name.textContent=sesion.nombre;
       time.textContent=duracionPlan(sesion.minutos);
       row.append(name,time);
       group.append(row);
     }
     return group;
   }));
 }
 selector.addEventListener('change',render);
 for(const control of [anterior,siguiente]){
   control.addEventListener('click',()=>{
     const index=selector.selectedIndex+Number(control.dataset.planStep);
     if(index>=0&&index<selector.options.length){selector.selectedIndex=index;render();}
   });
 }
 render();
}
