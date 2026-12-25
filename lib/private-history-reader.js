// Server-only. Connector must independently validate the dedicated database
// host, TLS and login credential before opening the connection. No role creation.
// RLS independently constrains the effective DB login to a fixed athlete.
const ROLE=/^ironman_sport_reader_[a-z0-9_]{1,32}$/;
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const readTables=new Set(['sessions','pending_observations','reader_bindings']);
const bad=code=>Object.assign(new Error(code),{code});
async function verificarRol(tx,expected,athlete){
 const [rol]=await tx`SELECT current_user::text AS rol,session_user::text AS sesion,
    (r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication) AS privilegiado,
    has_schema_privilege(current_user,'ironman_sport','CREATE') AS crear
    FROM pg_roles r WHERE r.rolname=current_user`;
 if(!rol||rol.rol!==expected||rol.sesion!==expected||rol.privilegiado!==false||rol.crear!==false)throw bad('rol_lector_no_autorizado');
 const tables=await tx`SELECT c.relname AS tabla,(c.relrowsecurity AND c.relforcerowsecurity) AS rls,
    pg_has_role(current_user,c.relowner,'USAGE') AS dueno,
    has_any_column_privilege(current_user,c.oid,'SELECT') AS lectura,
    (has_table_privilege(current_user,c.oid,'DELETE,TRUNCATE,TRIGGER,INSERT,UPDATE,REFERENCES')
     OR has_any_column_privilege(current_user,c.oid,'INSERT,UPDATE,REFERENCES')) AS escritura
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='ironman_sport' AND c.relkind IN ('r','p')`;
 if(!Array.isArray(tables)||[...readTables].some(t=>!tables.some(x=>x.tabla===t))||
    tables.some(x=>x.rls!==true||x.dueno!==false||x.escritura!==false||x.lectura!==readTables.has(x.tabla)))throw bad('rol_lector_no_autorizado');
 // The mapping is itself isolated by RLS. No client-supplied setting grants
 // access to a different owner, even for a direct connection with this role.
 const bindings=await tx`SELECT athlete_id::text AS atleta,role_name AS rol FROM ironman_sport.reader_bindings`;
 if(bindings.length!==1||bindings[0].atleta!==athlete||bindings[0].rol!==expected)throw bad('titular_bd_no_autorizado');
}
export function crearLectorHistorialPrivado({conectar,rolEsperado}){
 if(typeof conectar!=='function'||typeof rolEsperado!=='string'||!ROLE.test(rolEsperado))throw TypeError('lector_no_configurado');
 return async ({athleteId,desde,hasta})=>{
   if(typeof athleteId!=='string'||!UUID.test(athleteId)||typeof desde!=='string'||typeof hasta!=='string'||
      !Number.isFinite(Date.parse(desde))||!Number.isFinite(Date.parse(hasta))||Date.parse(hasta)<=Date.parse(desde)||
      Date.parse(hasta)-Date.parse(desde)>31*86400000)throw bad('lectura_no_autorizada');
   let sql;
   try{
     sql=await conectar();
     if(typeof sql!=='function'||typeof sql.begin!=='function'||typeof sql.end!=='function')throw bad('conexion_no_autorizada');
     return await sql.begin(async tx=>{
       await tx`SET TRANSACTION READ ONLY`;
       await verificarRol(tx,rolEsperado,athleteId);
       const rows=await tx`SELECT id,started_at AS "startedAt",discipline,duration_s AS "durationS",
         distance_m AS "distanceM",preferred_source AS "preferredSource",duration_source AS "durationSource",
         distance_source AS "distanceSource",last_changed_at AS "lastChangedAt"
         FROM ironman_sport.sessions
         WHERE athlete_id=${athleteId} AND started_at>=${desde} AND started_at<${hasta}
           AND preferred_source IN ('fit_original_atleta','intervals','garmin_directo','mywhoosh_directo')
         ORDER BY started_at DESC,id DESC LIMIT 201`;
       if(rows.length>200)throw bad('ventana_demasiado_amplia');
       const [pending]=await tx`SELECT count(*)::int AS total FROM ironman_sport.pending_observations
         WHERE athlete_id=${athleteId} AND started_at>=${desde} AND started_at<${hasta} AND resolved_session_id IS NULL`;
       if(!Number.isSafeInteger(pending?.total)||pending.total<0)throw bad('respuesta_invalida');
       return {rows:Array.from(rows),pendientes:pending.total};
     });
   }finally{if(typeof sql?.end==='function')await sql.end({timeout:2});}
 };
}
