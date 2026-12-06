const {result,audit}=require('./store');
const PLATFORMS=require('./platforms.json');
const TYPES=['game','port','homebrew','recompilation','fangame','emulation'];
const STATES=['','active','complete','beta','demo','paused','abandoned','experimental'];
const SOURCE_KINDS=['official','community','archive','forum','catalog'];
const LINK_KINDS=['project','download_page','direct','information'];
const bad=m=>Object.assign(Error(m),{status:400});
const text=(x,n=2000)=>String(x??'').trim().slice(0,n);
function url(x,optional=false){if(!x&&optional)return '';try{const u=new URL(x);if(u.protocol!=='https:'||u.username||u.password)throw 0;return String(x).trim();}catch{throw bad('Utiliza una URL HTTPS sin credenciales.');}}
function list(x){return Array.isArray(x)?x:String(x||'').split(',').map(x=>x.trim()).filter(Boolean);}
function platforms(x){const v=[...new Set(list(x))];if(v.length>30||v.some(s=>!PLATFORMS.some(p=>p.slug===s)))throw bad('Plataformas no válidas');return v;}
function extraGame(b,old={}){
 const g={};for(const [k,n] of Object.entries({original_platform:120,project_type:30,project_state:30,version:100,genre:200,requirements:4000,source_kind:30,link_kind:30}))g[k]=text(b[k]??old[k]??({project_type:'game',source_kind:'community',link_kind:'project'}[k]||''),n);
 g.platform_slugs=platforms(b.platform_slugs??old.platform_slugs??PLATFORMS.filter(p=>p.name===(b.console||old.console)).map(p=>p.slug));
 if(!TYPES.includes(g.project_type)||!STATES.includes(g.project_state)||!SOURCE_KINDS.includes(g.source_kind)||!LINK_KINDS.includes(g.link_kind))throw bad('Tipo, estado o procedencia no válidos');
 for(const k of ['released_at','project_updated_at'])if(b[k]!==undefined){if(b[k]&&!Number.isFinite(Date.parse(b[k])))throw bad('Fecha no válida');g[k]=b[k]||null;}
 return g;
}
function relationInput(b){
 const emulators=b.emulators===undefined?null:list(b.emulators).map((x,i)=>{const id=Number(typeof x==='object'?x.id:x);if(!Number.isSafeInteger(id)||id<1)throw bad('Emulador no válido');return {id,note:text(x.note||'',1000)};});
 const links=b.links===undefined?null:list(b.links).map(x=>{if(!LINK_KINDS.includes(x.kind||'download_page')||!SOURCE_KINDS.includes(x.source_kind||'community'))throw bad('Tipo de enlace no válido');return {url:url(x.url),label:text(x.label,150),kind:x.kind||'download_page',source_kind:x.source_kind||'community'};});
 if(emulators?.length>20||links?.length>20)throw bad('Máximo 20 relaciones por ficha');return {emulators,links};
}
async function relations(sb,id){const [em,li]=await Promise.all([result(sb.from('game_emulators').select('emulator_id,note,sort_order').eq('game_id',id).order('sort_order')),result(sb.from('game_links').select('*').eq('game_id',id).order('sort_order'))]);let defs=[];if(em.length)defs=await result(sb.from('emulators').select('*').in('id',em.map(e=>e.emulator_id)));return {emulators:em.map(e=>({...defs.find(d=>d.id===e.emulator_id),note:e.note})).filter(e=>e.id&&e.enabled),links:li.filter(l=>l.enabled)};}
async function saveRelations(sb,id,r){if(r.emulators===null&&r.links===null)return;const prev=await relations(sb,id);await result(sb.rpc('pa_save_relations',{p_game:id,p_emulators:r.emulators??prev.emulators.map(e=>({id:e.id,note:e.note})),p_links:r.links??prev.links}));}
async function search(sb,q={}){return result(sb.rpc('pa_search_games',{p_q:text(q.q,100),p_platform:text(q.platform,60),p_type:text(q.type,30),p_state:text(q.state,30),p_sort:['recent','popular','rating','updated'].includes(q.sort)?q.sort:'recent',p_page:Math.max(1,Math.min(1000,Math.floor(Number(q.page)||1))),p_size:Math.max(1,Math.min(60,Math.floor(Number(q.per_page)||24))),p_emulator:text(q.emulator,100)}));}
const schemas={
 consoles:{slug:80,name:120,family:100,introduction:6000,seo_description:155,enabled:'bool',sort_order:'int'},
 emulators:{slug:80,name:120,description:4000,platform_slugs:'platforms',operating_systems:'list',image_url:1000,official_url:'url',play_url:'optionalUrl',app_store_url:'optionalUrl',instructions:4000,project_state:100,enabled:'bool',sort_order:'int'},
 recommendations:{platform_slug:'platform',name:120,description:2000,content_type:120,url:'url',source_kind:'source',enabled:'bool',sort_order:'int'},
 'discovery-sources':{name:120,url:'url',adapter:40,platform_slugs:'platforms',project_type:30,enabled:'bool',auto_publish:'bool',source_kind:'source',config:'json'},
 guides:{slug:80,title:160,intro:2000,body:20000,platform_slug:'platform',enabled:'bool'}
};
function validImage(value){if(require('./media-manifest.json').includes(value))return true;try{const u=new URL(value),base=new URL(process.env.SUPABASE_URL);return u.protocol==='https:'&&u.origin===base.origin&&!u.username&&!u.password&&!u.search&&!u.hash&&/^\/storage\/v1\/object\/public\/game-images\/[a-zA-Z0-9._-]+\.webp$/.test(u.pathname);}catch{return false;}}
function resourceInput(key,b){const out={};for(const [k,t]of Object.entries(schemas[key])){if(b[k]===undefined)continue;const v=b[k];if(t==='bool')out[k]=v===true;else if(t==='int')out[k]=Math.max(-10000,Math.min(10000,Math.trunc(Number(v)||0)));else if(t==='url'||t==='optionalUrl')out[k]=url(v,t==='optionalUrl');else if(t==='platforms')out[k]=platforms(v);else if(t==='platform'){if(v&&!PLATFORMS.some(p=>p.slug===v))throw bad('Plataforma desconocida');out[k]=v||null;}else if(t==='list')out[k]=list(v).slice(0,20).map(s=>text(s,60));else if(t==='source'){if(!SOURCE_KINDS.includes(v))throw bad('Procedencia no válida');out[k]=v;}else if(t==='json'){if(!v||typeof v!=='object'||Array.isArray(v)||JSON.stringify(v).length>8000)throw bad('Configuración JSON no válida');out[k]=v;}else out[k]=text(v,t);}
 if(out.slug&&!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(out.slug))throw bad('Slug: minúsculas, números y guiones');
 if(key==='discovery-sources'){if(out.adapter&&!['rss','github_search','github_releases','directory','youtube'].includes(out.adapter))throw bad('Adaptador no válido');if(out.project_type&&!TYPES.includes(out.project_type))throw bad('Tipo no válido');if(out.config?.selector&&/[{};]/.test(out.config.selector))throw bad('Selector no válido');}
 if(out.play_url&&!/^https:\/\/play\.google\.com\//.test(out.play_url))throw bad('Enlace Google Play inválido');if(out.app_store_url&&!/^https:\/\/apps\.apple\.com\//.test(out.app_store_url))throw bad('Enlace App Store inválido');
 if(out.image_url&&!validImage(out.image_url))throw bad('La imagen debe subirse a este proyecto');
 return out;
}
function registerPublic({route,get}){
 route('get','/api/platforms',async(req,res)=>res.json(await result(get().from('consoles').select('*').eq('enabled',true).order('sort_order'))));
 route('get','/api/emulators',async(req,res)=>{let q=get().from('emulators').select('*').eq('enabled',true).order('sort_order');if(req.query.platform)q=q.contains('platform_slugs',[text(req.query.platform,60)]);if(req.query.os)q=q.contains('operating_systems',[text(req.query.os,60)]);res.json(await result(q));});
 route('get','/api/guides',async(req,res)=>{let q=get().from('guides').select('*').eq('enabled',true);if(req.query.platform)q=q.eq('platform_slug',text(req.query.platform,60));res.json(await result(q.order('updated_at',{ascending:false}).limit(100)));});
 route('get','/api/guides/:slug',async(req,res)=>{const g=await result(get().from('guides').select('*').eq('enabled',true).eq('slug',req.params.slug).maybeSingle());if(!g)throw Object.assign(Error('Guía no encontrada'),{status:404});res.json(g);});
 route('get','/api/platforms/:slug',async(req,res)=>{
  const sb=get(),p=await result(sb.from('consoles').select('*').eq('slug',req.params.slug).eq('enabled',true).maybeSingle());if(!p)throw Object.assign(Error('Plataforma no encontrada'),{status:404});
  const [catalog,recommendations,emulators,guides,popular,ports,homebrew,projects]=await Promise.all([search(sb,{...req.query,platform:p.slug}),result(sb.from('recommendations').select('*').eq('platform_slug',p.slug).eq('enabled',true).order('sort_order')),result(sb.from('emulators').select('*').contains('platform_slugs',[p.slug]).eq('enabled',true).order('sort_order')),result(sb.from('guides').select('*').eq('platform_slug',p.slug).eq('enabled',true)),search(sb,{platform:p.slug,sort:'popular',per_page:5}),search(sb,{platform:p.slug,type:'port',per_page:5}),search(sb,{platform:p.slug,type:'homebrew',per_page:5}),search(sb,{platform:p.slug,sort:'updated',state:'active',per_page:5})]);res.json({...p,catalog,recommendations,emulators,guides,popular:popular.items,ports:ports.items,homebrew:homebrew.items,projects:projects.items});
 });
}
function registerAdmin({route,get,asId}){
 for(const key of Object.keys(schemas)){const table=key.replaceAll('-','_');
  route('get','/api/admin/'+key,async(req,res)=>res.json(await result(get().from(table).select('*').order('id').limit(1000))));
  route('post','/api/admin/'+key,async(req,res)=>{const input=resourceInput(key,req.body||{});const row=await result(get().from(table).insert(input).select('*').single());await audit(get(),key+'.create',row.id);res.status(201).json(row);});
  route('put','/api/admin/'+key+'/:id',async(req,res)=>{const id=asId(req.params.id),row=await result(get().from(table).update(resourceInput(key,req.body||{})).eq('id',id).select('*').single());await audit(get(),key+'.update',id);res.json(row);});
  route('delete','/api/admin/'+key+'/:id',async(req,res)=>{const id=asId(req.params.id);await result(get().from(table).delete().eq('id',id));await audit(get(),key+'.delete',id);res.json({ok:true});});
 }
 route('get','/api/admin/games/:id/relations',async(req,res)=>res.json(await relations(get(),asId(req.params.id))));
 route('get','/api/admin/discovery',async(req,res)=>{const [items,runs]=await Promise.all([result(get().from('discovery_items').select('*').order('created_at',{ascending:false}).limit(150)),result(get().from('discovery_runs').select('*').order('created_at',{ascending:false}).limit(30))]);res.json({items,runs});});
 route('post','/api/admin/discovery/:id/retry',async(req,res)=>{await result(get().from('discovery_items').update({status:'pending',note:'Reintento solicitado por el propietario'}).eq('id',asId(req.params.id)).eq('status','error'));await audit(get(),'discovery.retry',req.params.id);res.json({ok:true});});
 route('post','/api/admin/discovery/:id/discard',async(req,res)=>{await result(get().from('discovery_items').update({status:'discarded',note:'Descartado por el propietario'}).eq('id',asId(req.params.id)));await audit(get(),'discovery.discard',req.params.id);res.json({ok:true});});
 route('post','/api/admin/games/:id/archive',async(req,res)=>{const id=asId(req.params.id);await result(get().from('games').update({status:req.body?.restore?'published':'archived',hidden_reason:req.body?.restore?'':'Retirado por el propietario'}).eq('id',id));await audit(get(),req.body?.restore?'game.restore':'game.archive',id);res.json({ok:true});});
}
module.exports={PLATFORMS,TYPES,STATES,SOURCE_KINDS,LINK_KINDS,extraGame,relationInput,relations,saveRelations,search,registerPublic,registerAdmin,resourceInput};
