const serverless=require('serverless-http');
const {createApp}=require('../../lib/app');
const handle=serverless(createApp(),{basePath:'/.netlify/functions/api'});
exports.handler=async(event,context)=>{
 // Supported both through rewrites and the canonical Function URL.
 context.callbackWaitsForEmptyEventLoop=false;
 return handle(event,context);
};
