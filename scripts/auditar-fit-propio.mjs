// Local tool for the owner; no upload or network. Do not use for files from
// an API whose terms restrict access or analysis.
import {open} from 'node:fs/promises';
import {auditarFITOriginal} from '../lib/fit-original-import.js';
const [confirmacion,ruta,...rest]=process.argv.slice(2);
if(confirmacion!=='--original-propio'||!ruta||rest.length){
 console.error('Uso: node scripts/auditar-fit-propio.mjs --original-propio actividad.fit');
 process.exitCode=2;
}else{
 let handle;
 try{
   handle=await open(ruta,'r');
   const info=await handle.stat();
   if(!info.isFile()||info.size>16*1024*1024||info.size<14)throw Error('archivo_invalido');
   const bytes=Buffer.alloc(info.size+1);
   let offset=0;
   while(offset<bytes.length){const r=await handle.read(bytes,offset,bytes.length-offset,offset);if(!r.bytesRead)break;offset+=r.bytesRead;}
   if(offset!==info.size)throw Error('archivo_cambio_durante_lectura');
   const result=auditarFITOriginal(bytes.subarray(0,offset),{origen:'fit_original_atleta',linaje:['fit_original_atleta'],verificada:true});
   console.log(JSON.stringify(result,null,2));
 }catch(e){
   // No path, samples, original bytes, or error details from SDK in output.
   console.error('No se pudo auditar el archivo original. '+(e?.code&&/^[a-z_]+$/.test(e.code)?e.code:'archivo_no_verificado'));
   process.exitCode=1;
 }finally{if(handle)await handle.close();}
}
