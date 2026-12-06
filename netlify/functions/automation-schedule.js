const {getStore}=require('../../lib/store');
const {enqueue}=require('../../lib/jobs');
exports.handler=async()=>{
 const sb=getStore();
 const {data,error}=await sb.from('automation_config').select('enabled').eq('id',1).single();
 if(error)throw new Error('No se pudo leer automation_config. Ejecuta supabase/schema.sql.');
 if(data.enabled)await enqueue(sb,'automation');
 return {statusCode:200};
};
