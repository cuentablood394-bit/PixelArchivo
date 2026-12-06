// Deterministic service tests. DNS/HTTP are controlled test doubles, not live integrations.
const fs=require('fs');const path=require('path');const dns=require('dns').promises;const https=require('https');const http=require('http');const {EventEmitter}=require('events');
const {checkUrl,publicAddress}=require('../services/links');
const original={lookup:dns.lookup,https:https.request,http:http.request};
let replies=[],calls=[],dnsRecords=[{address:'93.184.216.34',family:4}],lookups=0;
dns.lookup=async()=>{lookups++;return dnsRecords;};
function mock(url,opts,cb){
 const req=new EventEmitter();req.end=()=>queueMicrotask(()=>{
  calls.push({url:url.href,method:opts.method,headers:opts.headers});
  opts.lookup(url.hostname,{all:true},(err,addresses)=>{if(err)return req.emit('error',err);if(!Array.isArray(addresses)||addresses[0].address!==dnsRecords[0].address) return req.emit('error',new Error('Unpinned lookup'));const data=replies.shift()||{status:200};const res=new EventEmitter();res.statusCode=data.status;res.headers=data.location?{location:data.location}:{};res.destroy=()=>{};cb(res);});
 });req.destroy=e=>req.emit('error',e);return req;
}
https.request=mock;http.request=mock;
const results=[];function assert(v,msg){if(!v)throw new Error(msg||'Resultado inesperado');}
async function test(name,fn){calls=[];replies=[];lookups=0;dnsRecords=[{address:'93.184.216.34',family:4}];try{await fn();results.push({name,ok:true});console.log('✓ '+name);}catch(e){results.push({name,ok:false,error:e.message});console.error('✗ '+name+': '+e.message);}}
(async()=>{try{
 await test('Bloquea IPv4 privadas, loopback, link-local, multicast y CGNAT',async()=>{for(const ip of ['127.0.0.1','10.0.0.1','172.16.0.1','192.168.0.1','169.254.169.254','0.0.0.0','100.64.0.1','224.0.0.1'])assert(!publicAddress(ip),ip);});
 await test('Bloquea IPv6 local y direcciones IPv4 mapeadas',async()=>{for(const ip of ['::1','::','fe80::1','fc00::1','fd00::1','::ffff:127.0.0.1'])assert(!publicAddress(ip),ip);assert(publicAddress('2606:4700:4700::1111'));});
 await test('URL interna: ninguna conexión HTTP',async()=>{for(const u of ['http://localhost','http://127.1','https://[::1]','http://169.254.169.254','https://[::ffff:127.0.0.1]']){const r=await checkUrl(u);assert(!r.ok&&!r.confirmed,u);}assert(calls.length===0);});
 await test('Protocolos, puertos y credenciales rechazados',async()=>{for(const u of ['file:///etc/passwd','ftp://example.org','https://example.org:8080','https://name:pass@example.org'])assert(!(await checkUrl(u)).ok);assert(calls.length===0);});
 await test('DNS público que resuelve a IP privada: bloqueado antes de conectar',async()=>{dnsRecords=[{address:'10.0.0.2',family:4}];assert(!(await checkUrl('https://public.example')).ok);assert(calls.length===0);});
 await test('DNS mixto público/privado: bloqueado',async()=>{dnsRecords.push({address:'127.0.0.1',family:4});assert(!(await checkUrl('https://public.example')).ok);assert(calls.length===0);});
 await test('IP validada fijada en lookup: prevención de DNS rebinding',async()=>{const r=await checkUrl('https://public.example');assert(r.ok&&lookups===1&&calls.length===1);});
 await test('Redirección a metadatos internos: no se solicita el destino',async()=>{replies=[{status:302,location:'http://169.254.169.254/latest/meta-data/'}];const r=await checkUrl('http://public.example');assert(!r.ok&&!r.confirmed&&r.note.includes("SSRF")&&calls.length===1);});
 await test('Redirección HTTPS → HTTP se considera insegura',async()=>{replies=[{status:302,location:'http://other.example/'}];const r=await checkUrl('https://public.example');assert(!r.ok&&r.note.includes('insegura')&&calls.length===1);});
 await test('Sigue redirecciones públicas validando cada salto',async()=>{replies=[{status:302,location:'https://www.public.example/file'},{status:200}];const r=await checkUrl('https://public.example');assert(r.ok&&r.final_url==='https://www.public.example/file'&&lookups>=2);});
 await test('Cambio de dominio no autorizado: exige revisión',async()=>{replies=[{status:302,location:'https://other.example/file'}];const r=await checkUrl('https://public.example');assert(!r.ok&&!r.confirmed&&r.note.includes('Cambio de dominio')&&calls.length===1);});
 await test('HEAD no permitido: GET acotado con Range',async()=>{replies=[{status:405},{status:206}];const r=await checkUrl('https://public.example');assert(r.ok&&calls[1].method==='GET'&&calls[1].headers.Range==='bytes=0-0');});
 await test('404 confirmado, sin borrado del juego',async()=>{replies=[{status:404}];const r=await checkUrl('https://public.example');assert(!r.ok&&r.confirmed&&r.status===404);});
 await test('403 no se declara enlace caído',async()=>{replies=[{status:403}];const r=await checkUrl('https://public.example');assert(!r.ok&&!r.confirmed);});
 await test('503 temporal: tres intentos y recuperación',async()=>{replies=[{status:503},{status:503},{status:200}];assert((await checkUrl('https://public.example')).ok&&calls.length===3);});
 await test('Bucle de redirecciones: se interrumpe',async()=>{replies=[{status:302,location:'https://public.example/'}];const r=await checkUrl('https://public.example/');assert(!r.ok&&r.note.includes('Bucle'));});
}finally{dns.lookup=original.lookup;https.request=original.https;http.request=original.http;}
 const report={date:new Date().toISOString(),version:3,node:process.version,suite:'link-service-controlled',passed:results.filter(x=>x.ok).length,failed:results.filter(x=>!x.ok).length,results};fs.mkdirSync(path.join(__dirname,'../reports'),{recursive:true});fs.writeFileSync(path.join(__dirname,'../reports/links-v3.json'),JSON.stringify(report,null,2));console.log(`${report.passed} correctas; ${report.failed} fallidas.`);process.exitCode=report.failed?1:0;
})();
