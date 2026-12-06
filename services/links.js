const dns = require('node:dns').promises;
const http = require('node:http');
const https = require('node:https');
const ipaddr = require('ipaddr.js');

async function withAbort(promise,signal){
 if(!signal)return promise;
 return new Promise((resolve,reject)=>{
  const abort=()=>reject(new Error('Tiempo de espera DNS agotado'));
  if(signal.aborted)return abort();
  signal.addEventListener('abort',abort,{once:true});
  promise.then(resolve,reject).finally(()=>signal.removeEventListener('abort',abort));
 });
}
function publicAddress(address) {
  try { return ipaddr.process(address).range() === 'unicast'; } catch { return false; }
}
async function resolveTarget(value, signal) {
  signal?.throwIfAborted();
  const url = new URL(value);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || (url.port && !['80','443'].includes(url.port))) throw new Error('URL o puerto no permitido');
  if (host === 'localhost' || /\.(local|internal|localhost)$/i.test(host)) throw new Error('Destino interno bloqueado (SSRF)');
  const records = ipaddr.isValid(host) ? [{address:host,family:ipaddr.parse(host).kind()==='ipv6'?6:4}] : await withAbort(dns.lookup(host,{all:true,verbatim:true}),signal);
  if (!records.length || records.some(r=>!publicAddress(r.address))) throw new Error('Destino interno bloqueado (SSRF/DNS)');
  return {url,record:records[0]};
}
async function requestOnce(value, method='HEAD', signal) {
  // Each hop is validated BEFORE requesting. lookup pins the validated IP to prevent DNS rebinding.
  const {url,record} = await resolveTarget(value,signal);
  return new Promise((resolve,reject)=>{
    const client = url.protocol === 'https:' ? https : http;
    const req = client.request(url, {
      method, timeout:4000, agent:false, signal,
      headers:{'User-Agent':'PixelArchivo-LinkChecker/1.0',...(method==='GET'?{'Range':'bytes=0-0'}:{})},
      lookup:(hostname,options,callback)=>options.all ? callback(null,[record]) : callback(null,record.address,record.family)
    },res=>{ resolve({status:res.statusCode,location:res.headers.location}); res.destroy(); });
    req.on('timeout',()=>req.destroy(new Error('Tiempo de espera agotado')));
    req.on('error',reject); req.end();
  });
}
async function follow(value,signal) {
  let url=value;
  const seen = new Set();
  for(let hop=0;hop<6;hop++) {
    if(seen.has(url)) throw new Error('Bucle de redirecciones');
    seen.add(url);
    let r=await requestOnce(url,'HEAD',signal);
    if([405,501].includes(r.status)) r=await requestOnce(url,'GET',signal);
    if([301,302,303,307,308].includes(r.status) && r.location) {
      const target=new URL(r.location,url);
      if(new URL(url).protocol==='https:' && target.protocol!=='https:') throw new Error('Redirección insegura HTTPS a HTTP');
      await resolveTarget(target.href,signal);
      const normalized=host=>host.toLowerCase().replace(/^www\./,'');
      const allowed=(process.env.LINK_REDIRECT_ALLOWLIST||'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean);
      if(normalized(target.hostname)!==normalized(new URL(value).hostname) && !allowed.includes(target.hostname.toLowerCase())) return {ok:false,status:r.status,confirmed:false,final_url:target.href,note:'Cambio de dominio no autorizado: '+target.hostname+'. Requiere revisión.'};
      url=target.href; continue;
    }
    return {ok:r.status>=200 && r.status<300,status:r.status,final_url:url,confirmed:[404,410].includes(r.status),note:r.status<300?'Respuesta HTTP correcta':`HTTP ${r.status}`};
  }
  throw new Error('Demasiadas redirecciones');
}
async function checkUrl(url) {
  const signal=AbortSignal.timeout(12000);
  let last;
  for(let n=0;n<3;n++) {
    try {
      last=await follow(url,signal);
      if(last.ok || ![429,500,502,503,504].includes(last.status)) return last;
    } catch(e) {
      const blocked=/bloqueado|permitido|insegura|Bucle|redirecciones/i.test(e.message);
      last={ok:false,status:0,confirmed:blocked,final_url:'',note:e.message.slice(0,180)};
      if(blocked) return last;
    }
    if(signal.aborted) break;
    if(n<2) await new Promise(r=>setTimeout(r,300*(n+1)));
  }
  return last;
}
module.exports={checkUrl,publicAddress,resolveTarget};
