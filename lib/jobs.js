const crypto=require('node:crypto');
const {result,slugify,audit,notify}=require('./store');
const {generateTexts}=require('./gemini');
const {checkUrl}=require('../services/links');
const SOURCES=require('../services/sources.json');
const same=(a,b)=>{const x=Buffer.from(String(a||'')),y=Buffer.from(String(b||''));return x.length===y.length&&x.length>=32&&crypto.timingSafeEqual(x,y);};
function siteUrl(){
 const raw=process.env.SITE_URL||process.env.URL;
 if(!raw)throw new Error('Configura SITE_URL con la URL de producción de Netlify');
 const u=new URL(raw);
 if(u.protocol!=='https:' && !(process.env.NETLIFY_DEV==='true'&&u.hostname==='localhost'))throw new Error('SITE_URL debe ser HTTPS');
 if(u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw new Error('SITE_URL debe contener solo el origen del sitio');
 return u.origin;
}
async function enqueue(sb,kind,{manual=false,fetcher=fetch}={}){
 if(!['links','automation'].includes(kind))throw new Error('Tarea no válida');
 if(!process.env.CRON_SECRET || process.env.CRON_SECRET.length<32)throw Object.assign(new Error('Configura CRON_SECRET (32 caracteres o más).'),{status:503});
 // No incoming Host header can redirect an internal authenticated request.
 const base=siteUrl();
 const now=new Date(),day=now.toISOString().slice(0,10),slot=Math.floor(now.getUTCHours()/6);
 const dedupe_key=manual?`${kind}:manual:${crypto.randomUUID()}`:`${kind}:${day}:${slot}`;
 let job;
 const existing=await result(sb.from('job_runs').select('*').eq('dedupe_key',dedupe_key).maybeSingle());
 if(existing){job=existing;if(job.status==='done'||job.status==='running'||(job.status==='queued'&&Date.now()-Date.parse(job.created_at)<600000))return {ok:true,queued:false,job_id:job.id,note:'Tarea ya registrada.'};}
 else {
  const r=await sb.from('job_runs').insert({kind,dedupe_key}).select('*').single();
  if(r.error?.code==='23505')return {ok:true,queued:false,note:'Otra ejecución ya registró esta tarea.'};
  job=await result(Promise.resolve(r));
 }
 try{
  const r=await fetcher(base+'/.netlify/functions/job-worker-background',{method:'POST',signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/json','x-pixel-cron-secret':process.env.CRON_SECRET},body:JSON.stringify({job_id:job.id})});
  if(r.status!==202 && !r.ok)throw new Error('Netlify HTTP '+r.status);
 }catch(e){
  await result(sb.from('job_runs').update({status:'failed',error:'No se pudo despachar la tarea. Revisa SITE_URL y el despliegue de Functions.'}).eq('id',job.id).eq('status','queued'));
  throw Object.assign(new Error('No se pudo despachar la tarea. Revisa Netlify Functions y SITE_URL.'),{status:502});
 }
 return {ok:true,queued:true,job_id:job.id,note:'Tarea en cola. El resultado aparecerá en el panel y en el historial de tareas.'};
}
async function runLinkBatch(sb,{checker=checkUrl,limit=Number(process.env.LINK_BATCH_SIZE)||20}={}){
 const cutoff=new Date(Date.now()-86400000).toISOString();
 const games=await result(sb.from('games').select('*').eq('status','published').eq('manual_upload',false).neq('download_url','').or(`last_checked_at.is.null,last_checked_at.lt.${cutoff}`).order('last_checked_at',{nullsFirst:true}).limit(Math.min(40,Math.max(1,limit))));
 const results=[],deadline=Date.now()+240000;
 // Max 40 games, serial, each check has a 12-second absolute budget (< 10 min lease).
 for(const g of games){
  if(Date.now()>deadline)break;
  const r=await checker(g.download_url);
  await result(sb.from('link_checks').insert({game_id:g.id,url:g.download_url,http_status:r.status||0,final_url:r.final_url||'',ok:!!r.ok,note:r.note||''}));
  const status=r.ok&&g.source_authorized?'ok':r.confirmed?'dead':'pending';
  // Compare URL before updating: an old check cannot validate/invalidate a newly edited URL.
  await result(sb.from('games').update({download_status:status,last_checked_at:new Date().toISOString()}).eq('id',g.id).eq('download_url',g.download_url));
  if(status==='dead'){await result(sb.from('games').update({status:'archived'}).eq('id',g.id).eq('download_url',g.download_url));await notify(sb,'link',`${g.title}: enlace confirmado como caído (${r.note}). Juego retirado del catálogo público; registro conservado.`);}else if(status==='pending')await notify(sb,'link',`${g.title}: no se pudo confirmar el enlace (${r.note}). Se mantiene fuera del catálogo hasta verificarlo.`);
  results.push({id:g.id,title:g.title,...r});
 }
 await audit(sb,'links.batch',JSON.stringify({checked:results.length}));
 return {ok:true,results,note:`Revisados ${results.length} enlaces vencidos. El resto continúa en próximos lotes.`};
}

function xmlText(value=''){
 return String(value).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n))).replace(/\s+/g,' ').trim();
}
async function discoverCandidates({fetcher=fetch}={}){
 const feeds=[
  {url:'https://itch.io/games/price-free.xml',hosts:['itch.io'],source:'itch.io · página del creador'},
  {url:'https://rss.indiedb.com/downloads/feed/rss.xml',hosts:['indiedb.com'],source:'IndieDB · página de descarga'},
  {url:'https://rss.moddb.com/downloads/feed/rss.xml',hosts:['moddb.com'],source:'ModDB · página de descarga'}
 ];
 const found=[];
 for(const feed of feeds){
  try{
   const r=await fetcher(feed.url,{signal:AbortSignal.timeout(10000),headers:{'User-Agent':'PixelArchivo/2.0 (+https://pixelarchivo.netlify.app)'}});
   if(!r.ok)continue;
   const xml=(await r.text()).slice(0,1200000);
   for(const m of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)){
    const block=m[1],field=name=>{const x=block.match(new RegExp('<'+name+'(?:\\s[^>]*)?>([\\s\\S]*?)<\\/'+name+'>','i'));return x?xmlText(x[1]):'';};
    const title=field('title').slice(0,150),url=field('link'),description=field('description').replace(/<[^>]*>/g,' ').slice(0,5000);
    let parsed;try{parsed=new URL(url);}catch{continue;}
    const allowed=feed.hosts.some(host=>parsed.hostname===host||parsed.hostname.endsWith('.'+host));
    if(!title||!allowed||parsed.protocol!=='https:')continue;
    if(/\b(asset|template|soundtrack|tool|font|music pack|wallpaper)\b/i.test(title))continue;
    found.push({title,console:/android/i.test(description)?'Android':'PC',url,publisher:feed.source,description:description||title+' — publicación de juego o descarga en '+feed.source+'. Consulta la fuente para revisar detalles y requisitos.',year:'',language:'Consultar página de la fuente',source:feed.source});
   }
  }catch{}
 }
 const seen=new Set();return found.filter(x=>{const k=slugify(x.title)+':'+x.console;if(seen.has(k))return false;seen.add(k);return true;}).slice(0,60);
}

async function youtubeRank(pool,{fetcher=fetch}={}){
 if(!process.env.YOUTUBE_API_KEY)return {pool,video:null,warning:'Sin clave YouTube: selección editorial.'};
 try{
  const q=pool.slice(0,8).map(c=>c.title).join('|')+' gameplay';
  const url=new URL('https://www.googleapis.com/youtube/v3/search');
  Object.entries({part:'snippet',type:'video',q,order:'viewCount',publishedAfter:new Date(Date.now()-180*86400000).toISOString(),maxResults:'12',key:process.env.YOUTUBE_API_KEY}).forEach(([k,v])=>url.searchParams.set(k,v));
  const r=await fetcher(url,{signal:AbortSignal.timeout(8000)});if(!r.ok)throw new Error('YouTube HTTP '+r.status);
  const data=await r.json(),ids=(data.items||[]).map(v=>v.id?.videoId).filter(v=>/^[A-Za-z0-9_-]{11}$/.test(v)).join(',');
  if(!ids)return {pool,video:null,warning:'No hubo vídeos coincidentes; selección editorial.'};
  const stats=new URL('https://www.googleapis.com/youtube/v3/videos');
  Object.entries({part:'statistics,snippet',id:ids,key:process.env.YOUTUBE_API_KEY}).forEach(([k,v])=>stats.searchParams.set(k,v));
  const rr=await fetcher(stats,{signal:AbortSignal.timeout(8000)});if(!rr.ok)throw new Error('YouTube HTTP '+rr.status);
  const jj=await rr.json();
  const videos=(jj.items||[]).map(v=>({...v,score:Number(v.statistics?.viewCount||0)/Math.max(1,(Date.now()-Date.parse(v.snippet?.publishedAt))/86400000)})).sort((a,b)=>b.score-a.score);
  for(const video of videos){const c=pool.find(c=>String(video.snippet?.title).toLowerCase().includes(c.title.toLowerCase()));if(c)return {pool:[c,...pool.filter(x=>x!==c)],video,warning:''};}
  return {pool,video:null,warning:'Sin coincidencia fiable de juego; selección editorial.'};
 }catch(e){return {pool,video:null,warning:'YouTube no disponible o cuota agotada. Selección editorial, sin atribuir datos de popularidad.'};}
}
async function runAutomation(sb,{checker=checkUrl,generator=generateTexts,ranker=youtubeRank,discoverer=discoverCandidates}={}){
 const cfg=await result(sb.from('automation_config').select('*').eq('id',1).single());
 if(!cfg.enabled)return {ok:false,note:'Automatización desactivada. Actívala desde administración.'};
 const games=await result(sb.from('games').select('slug,title,console'));
 const candidates=await result(sb.from('candidates').select('title,console'));
 const occupied=new Set([...games,...candidates].map(c=>slugify(c.title)+':'+c.console));
 const discovered=await discoverer();
 const pool=[...discovered,...SOURCES].filter(c=>!occupied.has(slugify(c.title)+':'+c.console));
 if(!pool.length)return {ok:false,note:'Hoy no se encontraron candidatos nuevos en las fuentes automáticas.'};
 await result(sb.from('automation_config').update({last_run:new Date().toISOString()}).eq('id',1));
 const ranked=await ranker(pool);
 if(ranked.warning)await notify(sb,'automation',ranked.warning);
 const limit=Math.min(5,Math.max(1,Number(cfg.max_per_day)||5));
 const results=[];
 for(const cand of ranked.pool.slice(0,limit)){
  if(!await result(sb.rpc('pa_reserve_automation')))break;
  try{
   const checked=await checker(cand.url);
   const texts=await generator({...cand,developer:cand.publisher});
   const sourceText=String(cand.description||'').trim();
   const fallbackDescription=sourceText.length>=120?sourceText:(cand.title+' aparece en '+(cand.source||cand.publisher||'su página de distribución')+'. Consulta la página enlazada para obtener la descarga, comprobar los requisitos y revisar la información publicada por su responsable. PixelArchivo enlaza a la fuente original y no aloja el archivo.');
   const finalDescription=(texts.provider==='gemini'?texts.description:fallbackDescription).slice(0,14000);
   const publish=!!(cfg.auto_publish&&checked.ok&&sourceText.length>=60&&finalDescription.length>=120);
   const status=publish?'published':'draft';
   const note=(publish?'Publicado automáticamente':'Borrador para revisión')+'. '+(checked.ok?'Fuente accesible.':'Fuente pendiente: '+checked.note+'.')+' '+(texts.warning||'');
   const seo=texts.provider==='gemini'?texts.seo_description:('Fuente original: '+(cand.source||cand.publisher||'página del juego')+'. Consulta allí los detalles y la descarga.').slice(0,155);
   const game=await result(sb.from('games').insert({slug:slugify(cand.title),title:cand.title,console:cand.console,developer:cand.publisher,language:cand.language||'Consultar página del creador',description:finalDescription,seo_description:seo,status,download_url:cand.url,download_source:cand.publisher,source_authorized:true,download_status:checked.ok?'ok':'pending',last_checked_at:new Date().toISOString(),download_kind:'official'}).select('*').single());
   await result(sb.from('candidates').insert({title:cand.title,console:cand.console,youtube_url:ranked.video?'https://www.youtube.com/watch?v='+ranked.video.id:'',views:Number(ranked.video?.statistics?.viewCount||0),published_at:ranked.video?.snippet?.publishedAt||null,status,game_id:game.id,note}));
   await result(sb.from('link_checks').insert({game_id:game.id,url:cand.url,http_status:checked.status||0,final_url:checked.final_url||'',ok:!!checked.ok,note:checked.note||''}));
   await notify(sb,'automation',cand.title+': '+note);
   await audit(sb,'automation.run','game='+game.id+' status='+status);
   results.push({title:cand.title,game_id:game.id,status,note});
   occupied.add(slugify(cand.title)+':'+cand.console);
  }catch(e){await notify(sb,'automation','No se pudo procesar '+cand.title+': '+String(e.message).slice(0,180));}
 }
 return {ok:results.length>0,results,published:results.filter(x=>x.status==='published').length,note:'Procesados '+results.length+' juegos hoy; publicados '+results.filter(x=>x.status==='published').length+'.'};
}
async function executeJob(sb,id,options={}){
 const token=crypto.randomUUID();
 if(!await result(sb.rpc('pa_claim_job',{p_id:id,p_token:token})))return {skipped:true};
 const job=await result(sb.from('job_runs').select('*').eq('id',id).single());
 const lock=await result(sb.rpc('pa_lock',{p_name:job.kind,p_seconds:600}));
 if(!lock){await result(sb.from('job_runs').update({status:'failed',error:'Otra tarea del mismo tipo sigue activa; vuelve a intentar.'}).eq('id',id).eq('lease_token',token));return {skipped:true};}
 try{
  const output=job.kind==='links'?await runLinkBatch(sb,options):await runAutomation(sb,options);
  await result(sb.from('job_runs').update({status:'done',result:output,finished_at:new Date().toISOString(),error:null}).eq('id',id).eq('lease_token',token));
  await result(sb.rpc('pa_maintenance'));
  return output;
 }catch(e){
  await result(sb.from('job_runs').update({status:'failed',error:String(e.message).slice(0,350),finished_at:new Date().toISOString()}).eq('id',id).eq('lease_token',token));
  await notify(sb,'job','Una tarea falló. Revisa el historial de tareas y la configuración.');
  throw e;
 }finally{await result(sb.from('job_locks').delete().eq('name',job.kind).eq('token',lock));}
}
module.exports={enqueue,executeJob,runLinkBatch,runAutomation,youtubeRank,discoverCandidates,siteUrl,same};
