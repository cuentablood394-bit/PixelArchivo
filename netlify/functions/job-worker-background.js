const {getStore}=require('../../lib/store');
const {executeJob,same}=require('../../lib/jobs');
exports.handler=async event=>{
 if(event.httpMethod!=='POST' || !same(event.headers?.['x-pixel-cron-secret'],process.env.CRON_SECRET))return {statusCode:403,body:''};
 let input;try{input=JSON.parse(event.body||'{}');}catch{return {statusCode:400,body:''};}
 if(!/^[0-9a-f-]{36}$/i.test(input.job_id||''))return {statusCode:400,body:''};
 await executeJob(getStore(),input.job_id);
 return {statusCode:200,body:''};
};
