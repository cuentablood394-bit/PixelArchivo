require('dotenv').config();
const {createClient}=require('@supabase/supabase-js');
let singleton;
function getStore(){
 if(!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw Object.assign(new Error('Configura Supabase en las variables de Netlify y ejecuta supabase/schema.sql.'),{status:503});
 if(!singleton) singleton=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:(url,options={})=>fetch(url,{...options,signal:options.signal?AbortSignal.any([options.signal,AbortSignal.timeout(12000)]):AbortSignal.timeout(12000)})}});
 return singleton;
}
function authClient(){return createClient(process.env.SUPABASE_URL,process.env.SUPABASE_ANON_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:(url,options={})=>fetch(url,{...options,signal:options.signal?AbortSignal.any([options.signal,AbortSignal.timeout(10000)]):AbortSignal.timeout(10000)})}});}
async function result(query){const {data,error}=await query;if(error)throw Object.assign(new Error(error.message),{code:error.code});return data;}
const slugify=s=>String(s||'juego').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,80)||'juego';
async function audit(sb,action,detail=''){await result(sb.from('audit_log').insert({action,detail:String(detail).slice(0,1500)}));}
async function notify(sb,type,message){await result(sb.from('notifications').insert({type,message:String(message).slice(0,1500)}));}
module.exports={getStore,authClient,result,slugify,audit,notify};
