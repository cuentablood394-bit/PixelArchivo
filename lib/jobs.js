const crypto=require('node:crypto');
const {result,slugify,audit,notify}=require('./store');
const {generateTexts}=require('./gemini');
const {checkUrl}=require('../services/links');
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
 const games=await result(sb.from('games').select('*').eq('status','published').eq('manual_upload',false).or(`last_checked_at.is.null,last_checked_at.lt.${cutoff}`).order('last_checked_at',{nullsFirst:true}).limit(Math.min(40,Math.max(1,limit))));
 const results=[],deadline=Date.now()+240000;
 for(const g of games){
  if(Date.now()>deadline)break;
  const extra=await result(sb.from('game_links').select('*').eq('game_id',g.id).eq('enabled',true).order('sort_order'));
  const urls=[...(g.download_url?[{url:g.download_url,id:null,dead_strikes:g.dead_strikes||0}]:[]),...extra];let anyHealthy=false,allDead=urls.length>0,primary=null;
  for(const l of urls){
   const r=await checker(l.url);const state=r.ok?(r.final_url&&r.final_url!==l.url?'redirected':'working'):[401,403,407,451].includes(r.status)?'blocked':r.confirmed?'suspected_dead':'temporary';
   // Consecutive 404/410 on separate daily batches; never retire for anti-bot, regional blocks or timeout.
   const strikes=r.confirmed?(l.dead_strikes||0)+1:0,dead=strikes>=3;
   anyHealthy=anyHealthy||r.ok;allDead=allDead&&dead;
   const when=new Date().toISOString(),link_state=dead?'confirmed_dead':state;
   await result(sb.from('link_checks').insert({game_id:g.id,game_link_id:l.id||null,url:l.url,http_status:r.status||0,final_url:r.final_url||'',ok:!!r.ok,note:r.note||'',link_state}));
   if(l.id)await result(sb.from('game_links').update({link_state,dead_strikes:strikes,last_checked_at:when}).eq('id',l.id).eq('url',l.url));else primary={download_status:dead?'dead':r.ok?'ok':'pending',dead_strikes:strikes,link_state};
   results.push({id:g.id,title:g.title,...r,link_state});
  }
  const patch={...primary,last_checked_at:new Date().toISOString(),...(allDead?{status:'archived',hidden_reason:'Todas las fuentes devolvieron 404/410 en tres revisiones diarias consecutivas'}:{})};
  // A manual edit during a request opts out atomically, including archiving.
  await result(sb.from('games').update(patch).eq('id',g.id).eq('download_url',g.download_url).eq('manual_upload',false));
  if(allDead)await notify(sb,'link',g.title+': fuentes caídas tras tres revisiones diarias. Ficha archivada; se puede restaurar desde administración.');
 }
 await audit(sb,'links.batch',JSON.stringify({checked:results.length}));return {ok:true,results,note:`Revisados ${results.length} enlaces. Los fallos temporales no retiran fichas; manuales excluidos.`};
}

async function discoverCandidates(options={}){const {readSource}=require('../services/discovery');return readSource(options.source||{name:'itch.io GBA',adapter:'rss',url:'https://itch.io/games/tag-gameboy-advance.xml',platform_slugs:['gba'],project_type:'homebrew'},options);}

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
async function runAutomation(sb,{generator=generateTexts,ranker=youtubeRank,sourceReader,verifier,discoverer}={}){
 const {readSource,verifyCandidate,fingerprint,normalized}=require('../services/discovery');
 const {PLATFORMS}=require('./directory');
 const cfg=await result(sb.from('automation_config').select('*').eq('id',1).single());
 if(!cfg.enabled)return {ok:false,note:'Automatización desactivada. Actívala desde administración.'};
 const started=Date.now(),errors=[],results=[];let found=0,discarded=0,published=0;
 const sources=await result(sb.from('discovery_sources').select('*').eq('enabled',true).order('id'));
 const cursor=Number(cfg.source_cursor)||0,n=Math.min(10,Math.max(1,Number(cfg.sources_per_run)||5));
 const backlog=await result(sb.from('discovery_items').select('id').eq('status','pending').limit(601));
 const selected=backlog.length>600?[]:Array.from({length:Math.min(n,sources.length)},(_,i)=>sources[(cursor+i)%sources.length]);
 const collect=sourceReader||readSource;
 for(const source of selected){
  if(Date.now()-started>100000)break;
  try{
   const items=await collect(source);
   for(const cand of items.slice(0,30)){
    const f=fingerprint({...cand,platform_slugs:cand.platform_slugs?.length?cand.platform_slugs:cand.platform_hints});
    const r=await sb.from('discovery_items').insert({fingerprint:f,source_id:source.id,title:cand.title,source_url:cand.url,platform_slugs:cand.platform_hints||[],version:cand.version||'',payload:cand});
    if(r.error?.code!=='23505'){if(r.error)throw Error(r.error.message);found++;}
   }
   await result(sb.from('discovery_sources').update({last_run:new Date().toISOString(),last_error:''}).eq('id',source.id));
  }catch(e){const message=source.name+': '+String(e.message).replace(/key=[^&\s]+/g,'key=[redactado]').slice(0,160);errors.push(message);await result(sb.from('discovery_sources').update({last_run:new Date().toISOString(),last_error:message}).eq('id',source.id));}
 }
 // Injectable discovery is for deterministic tests/import integrations, not a static source fallback.
 if(discoverer)for(const c of await discoverer()){await sb.from('discovery_items').insert({fingerprint:fingerprint(c),title:c.title,source_url:c.url,payload:c,platform_slugs:c.platform_slugs||[]});found++;}
 await result(sb.from('automation_config').update({source_cursor:sources.length?(cursor+selected.length)%sources.length:0,last_run:new Date().toISOString()}).eq('id',1));
 let pending=await result(sb.from('discovery_items').select('*').eq('status','pending').order('created_at').limit(Math.min(30,Number(cfg.candidates_per_run)||12)));
 const ranked=await ranker(pending.map(x=>({...x.payload,_item:x})));if(ranked.warning)errors.push(ranked.warning);
 const existing=await result(sb.from('games').select('id,title,platform_slugs,version,manual_upload,status'));
 for(const cand of ranked.pool){
  if(Date.now()-started>260000)break;
  const item=cand._item;let reserved=false;
  try{
   const checked=await (verifier||verifyCandidate)(cand);
   const platforms=checked.platform_slugs||[],version=checked.version||cand.version||'';
   const duplicate=existing.find(g=>normalized(g.title)===normalized(cand.title)&&[...(g.platform_slugs||[])].sort().join(',')===[...platforms].sort().join(',')&&(g.version===version||g.manual_upload));
   if(duplicate){await result(sb.from('discovery_items').update({status:'discarded',game_id:duplicate.id,note:'Duplicado de título, versión y plataformas'}).eq('id',item.id));discarded++;continue;}
   const factual=(checked.description||cand.description||'').trim();
   let texts={provider:'template',warning:'Gemini opcional no usado'};
   try{texts=await generator({...cand,description:factual,console:platforms.join(',')});}catch(e){texts.warning='Gemini falló: se conserva la descripción factual y el enlace';errors.push(cand.title+': '+texts.warning);}
   // No model may add technical facts, change the target URL or establish compatibility.
   const description=(texts.provider==='gemini'&&texts.description?texts.description:factual).slice(0,14000)||cand.title+' — referencia localizada en '+(cand.source||'una fuente pública')+'. Datos pendientes de revisión editorial.';
   const allow=cfg.auto_publish&&cand.auto_publish&&checked.verified&&description.length>=120;
   if(allow)reserved=await result(sb.rpc('pa_reserve_publication'));
   const status=reserved?'published':'draft';
   const patch={title:cand.title,console:platforms.map(s=>PLATFORMS.find(p=>p.slug===s)?.name||s).join(' / ')||'Por revisar',platform_slugs:platforms,version,project_type:cand.project_type||'homebrew',source_kind:cand.source_kind||'community',link_kind:checked.link_kind||'information',download_kind:'official',download_url:cand.url,download_source:cand.source||'Fuente pública',source_authorized:!!checked.verified,download_status:checked.verified?'ok':'pending',last_checked_at:new Date().toISOString(),link_state:checked.verified?'working':'unverified',description,seo_description:(texts.provider==='gemini'?texts.seo_description:factual).slice(0,155),developer:cand.developer||'',manual_upload:false,status};
   const slug=slugify(cand.title)+'-'+item.fingerprint.slice(0,8);
   const previous=checked.verified&&existing.find(g=>!g.manual_upload&&(reserved||g.status!=='published')&&normalized(g.title)===normalized(cand.title)&&[...(g.platform_slugs||[])].sort().join(',')===[...platforms].sort().join(','));
   const game=previous?await result(sb.from('games').update({...patch,...(previous.status==='published'&&!reserved?{status:'published'}:{})}).eq('id',previous.id).eq('manual_upload',false).select('*').single()):await result(sb.from('games').insert({...patch,slug}).select('*').single());
   if(previous)existing.splice(existing.indexOf(previous),1);existing.push(game);
   if(version)await result(sb.from('game_versions').upsert({game_id:game.id,version,platform_slug:platforms.join(','),source_url:cand.url,notes:'Versión observada en la fuente; no implica prueba de ejecución.'},{onConflict:'game_id,version,platform_slug'}));
   const note=[checked.note,texts.warning,status==='draft'?'Requiere revisión; publicación automática desactivada, cuota alcanzada o evidencia insuficiente':'Publicado con evidencia explícita de identidad/plataforma'].filter(Boolean).join('. ');
   await result(sb.from('discovery_items').update({status,game_id:game.id,platform_slugs:platforms,version,note,payload:{...cand,_item:undefined,verification:checked}}).eq('id',item.id));
   if(reserved)published++;results.push({title:cand.title,game_id:game.id,status,note});
  }catch(e){if(reserved)await result(sb.rpc('pa_release_publication'));const note=String(e.message).slice(0,180);errors.push(cand.title+': '+note);await result(sb.from('discovery_items').update({status:'error',note}).eq('id',item.id));}
 }
 await result(sb.from('discovery_runs').insert({found,processed:results.length,published,discarded,errors}));
 await audit(sb,'automation.batch',JSON.stringify({found,processed:results.length,published,discarded,errors:errors.length}));
 if(errors.length)await notify(sb,'automation',errors.slice(0,5).join(' | '));
 return {ok:true,found,results,published,discarded,errors,note:`Encontrados ${found}; procesados ${results.length}; publicados ${published}; duplicados ${discarded}.`};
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
  await result(sb.rpc('pa_maintenance'));await result(sb.rpc('pa_directory_maintenance'));
  return output;
 }catch(e){
  await result(sb.from('job_runs').update({status:'failed',error:String(e.message).slice(0,350),finished_at:new Date().toISOString()}).eq('id',id).eq('lease_token',token));
  await notify(sb,'job','Una tarea falló. Revisa el historial de tareas y la configuración.');
  throw e;
 }finally{await result(sb.from('job_locks').delete().eq('name',job.kind).eq('token',lock));}
}
module.exports={enqueue,executeJob,runLinkBatch,runAutomation,youtubeRank,discoverCandidates,siteUrl,same};
