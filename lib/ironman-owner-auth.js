// Server-only. Uses the official Auth user endpoint; never trusts a decoded
// client JWT, configurable client identity, user_metadata, or COACH_TOKEN.
const REF='hifnimutdifkuchxdkrj';
const BASE='https://'+REF+'.supabase.co';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const JWT=/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const bad=code=>Object.assign(new Error(code),{code});
export function extraerBearer(header){
 if(typeof header!=='string'||header.length>8192)return null;
 const m=header.match(/^Bearer ([A-Za-z0-9_.-]+)$/);
 return m&&JWT.test(m[1])?m[1]:null;
}
export function crearVerificadorPropietario({env=process.env,fetcher=fetch}={}){
 const url=env.IRONMAN_AUTH_URL,owner=env.IRONMAN_AUTH_OWNER_ID,key=env.IRONMAN_AUTH_PUBLISHABLE_KEY;
 // Dedicated project and low-privilege publishable key only; no arbitrary
 // destination or service_role credential can be passed to this verifier.
 if(url!==BASE||typeof owner!=='string'||!UUID.test(owner)||
    typeof key!=='string'||!/^sb_publishable_[A-Za-z0-9_-]{12,256}$/.test(key))throw bad('auth_no_configurada');
 const titular=owner.toLowerCase();
 return async header=>{
   const token=extraerBearer(header);
   if(!token)return {autorizada:false};
   let resp,user;
   try{
     resp=await fetcher(BASE+'/auth/v1/user',{method:'GET',headers:{apikey:key,Authorization:'Bearer '+token,Accept:'application/json'},
       redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)});
     if(resp.status===401||resp.status===403)return {autorizada:false};
     if(!resp.ok)throw bad('auth_no_disponible');
     user=await resp.json();
   }catch{throw bad('auth_no_disponible');}
   // Only the authenticated user's server-verified immutable ID counts.
   // Anonymous logins are excluded even if a forged fixture used that ID.
   if(typeof user?.id!=='string'||!UUID.test(user.id)||user.id.toLowerCase()!==titular||
      user.role!=='authenticated'||user.is_anonymous===true)return {autorizada:false};
   return {autorizada:true,athleteId:titular};
 };
}
