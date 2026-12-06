const {getStore}=require('../../lib/store');
const {enqueue}=require('../../lib/jobs');
exports.handler=async()=>{await enqueue(getStore(),'links');return {statusCode:200};};
