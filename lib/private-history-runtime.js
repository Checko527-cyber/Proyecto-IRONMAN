// Factory only, intentionally not exported as a deployed API route. Explicit
// activation and owner/DB role provisioning are separate approval gates.
import {crearVerificadorPropietario} from './ironman-owner-auth.js';
import {crearConsumidorHistorial} from './private-history-consumer.js';
import {crearLectorHistorialPrivado} from './private-history-reader.js';
import {cargarRaizSupabaseQA} from './agent-supabase-ca.js';
const REF='hifnimutdifkuchxdkrj',ROLE='ironman_sport_reader_owner_login';
const bad=()=>new Error('lectura_privada_no_configurada');
export function opcionesLectorPropietario(uri){
 if(typeof uri!=='string'||!uri)throw bad();
 try{
   const u=new URL(uri),pool=u.hostname==='aws-0-us-east-2.pooler.supabase.com';
   if(!['postgres:','postgresql:'].includes(u.protocol)||(!pool&&u.hostname!=='db.'+REF+'.supabase.co')||
      (u.port&&u.port!=='5432')||u.pathname!=='/postgres'||u.hash||
      decodeURIComponent(u.username)!==ROLE+(pool?'.'+REF:'')||!u.password||
      [...u.searchParams].some(([k,v])=>k!=='sslmode'||v!=='verify-full')||u.searchParams.getAll('sslmode').length>1)throw bad();
   return {host:u.hostname,port:5432,database:'postgres',username:decodeURIComponent(u.username),
     password:decodeURIComponent(u.password),ssl:{rejectUnauthorized:true,servername:u.hostname},
     max:1,prepare:false,connect_timeout:5,idle_timeout:5,max_lifetime:30,
     connection:{statement_timeout:5000}};
 }catch{throw bad();}
}
export function crearRuntimeHistorialPrivado({env=process.env,fetcher=fetch,
 cargarDriver=async()=> (await import('postgres')).default,cargarCA=cargarRaizSupabaseQA}={}){
 if(env.IRONMAN_PRIVATE_READ_ENABLED!=='true')throw bad();
 // Validate before starting any network connection. Option values never leave
 // this process; auth is verified before the reader opens Postgres.
 const verificadora=crearVerificadorPropietario({env,fetcher});
 opcionesLectorPropietario(env.IRONMAN_SPORT_READER_DATABASE_URL);
 const leerHistorial=crearLectorHistorialPrivado({rolEsperado:ROLE,conectar:async()=>{
   const opciones=opcionesLectorPropietario(env.IRONMAN_SPORT_READER_DATABASE_URL);
   const ca=await cargarCA();
   if(typeof ca!=='string'||!ca.includes('-----BEGIN CERTIFICATE-----'))throw bad();
   opciones.ssl.ca=ca;
   const driver=await cargarDriver();
   return driver(opciones);
 }});
 return crearConsumidorHistorial({verificarSesion:verificadora,leerHistorial});
}
