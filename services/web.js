// Bounded public metadata requests. Never a proxy or a downloader of game binaries.
const dns=require('node:dns').promises,https=require('node:https'),http=require('node:http');
const {publicAddress}=require('./links');
async function safeRead(value,{accept='text/html, application/json, application/rss+xml, application/atom+xml, application/xml, text/xml',limit=600000,timeout=10000,headers={}}={}){
 const signal=AbortSignal.timeout(timeout);let current=value,forwardHeaders={...headers};
 for(let hop=0;hop<5;hop++){
  signal.throwIfAborted();const u=new URL(current),host=u.hostname.replace(/^\[|\]$/g,'');
  if(/\.(?:apk|aab|iso|bin|cue|rom|nes|sfc|smc|gba|gbc?|nds|3ds|cia|cso|chd|zip|7z|rar|exe|msi|dmg|tar|gz)(?:$|\/)/i.test(u.pathname))throw Error('Archivo binario: solo se consultan metadatos de páginas');
  if(!['http:','https:'].includes(u.protocol)||u.username||u.password||(u.port&&!['80','443'].includes(u.port))||/^(localhost)$|\.(local|internal|localhost)$/i.test(host))throw Error('Destino de metadatos bloqueado');
  const records=await Promise.race([dns.lookup(host,{all:true}),new Promise((_,reject)=>{signal.addEventListener('abort',()=>reject(Error('Timeout DNS')),{once:true});})]);
  if(!records.length||records.some(r=>!publicAddress(r.address)))throw Error('SSRF: destino no público');
  const r=await new Promise((resolve,reject)=>{
   const req=(u.protocol==='https:'?https:http).request(u,{method:'GET',agent:false,signal,headers:{'User-Agent':'PixelArchivo/3.0 metadata','Accept':accept,...forwardHeaders},lookup:(h,o,cb)=>o.all?cb(null,[records[0]]):cb(null,records[0].address,records[0].family)},res=>{
    const status=res.statusCode,type=String(res.headers['content-type']||'').toLowerCase();
    if([301,302,303,307,308].includes(status)&&res.headers.location){res.destroy();return resolve({redirect:res.headers.location,status});}
    if(status<200||status>=300){res.destroy();return reject(Error('HTTP '+status));}
    const allowed=accept.split(',').map(s=>s.trim().split(';')[0]);
    if(!allowed.some(t=>type.includes(t))){res.destroy();return reject(Error('No se descarga este tipo de archivo: '+type));}
    if(Number(res.headers['content-length']||0)>limit){res.destroy();return reject(Error('Metadatos demasiado grandes'));}
    let size=0,chunks=[];res.on('data',b=>{size+=b.length;if(size>limit){res.destroy();reject(Error('Límite de metadatos'));}else chunks.push(b);});
    res.on('end',()=>resolve({status,type,buffer:Buffer.concat(chunks),url:current}));res.on('error',reject);
   });req.on('error',reject);req.end();
  });
  if(r.redirect){const next=new URL(r.redirect,current);if(u.protocol==='https:'&&next.protocol!=='https:')throw Error('Redirección insegura');if(next.origin!==u.origin)forwardHeaders=Object.fromEntries(Object.entries(forwardHeaders).filter(([k])=>!(/authorization|cookie|api.?key|token/i.test(k))));current=next.href;continue;}
  return {...r,text:r.buffer.toString('utf8')};
 }
 throw Error('Demasiadas redirecciones de metadatos');
}
module.exports={safeRead};
