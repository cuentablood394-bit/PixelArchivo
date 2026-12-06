const express=require('express');
const crypto=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const cookieParser=require('cookie-parser');
const helmet=require('helmet');
const multer=require('multer');
const sharp=require('sharp');
const {authenticator}=require('otplib');
const {getStore,authClient,result,slugify,audit,notify}=require('./store');
const {generateTexts}=require('./gemini');
const {enqueue}=require('./jobs');
const CONSOLES=['PlayStation 1','PlayStation 2','PSP','Game Boy Advance','Nintendo DS','Nintendo 64','Super Nintendo','Nintendo (NES)','PC','Android','Otras'];
const LOCAL_MEDIA=require('./media-manifest.json');
const PUBLIC=[path.join(__dirname,'../public'),path.join(__dirname,'../../public'),path.join(process.cwd(),'public')].find(p=>fs.existsSync(path.join(p,'index.html'))) || path.join(process.cwd(),'public');
const esc=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const err=(message,status=400)=>Object.assign(new Error(message),{status});
const asId=n=>{if(!/^\d+$/.test(String(n))||Number(n)<1||!Number.isSafeInteger(Number(n)))throw err('Identificador no válido');return Number(n);};
const bounded=(x,max)=>String(x??'').trim().slice(0,max);
const galleryOf=x=>{try{const a=typeof x==='string'?JSON.parse(x):x;return Array.isArray(a)?a:[];}catch{return [];}};
const isProduction=()=>process.env.NETLIFY==='true'||process.env.NODE_ENV==='production'||/^https:\/\//.test(process.env.SITE_URL||process.env.URL||'');
function sessionSecret(){if(!process.env.SESSION_SECRET||process.env.SESSION_SECRET.length<32||process.env.SESSION_SECRET.includes('cambia-'))throw err('Configura SESSION_SECRET con 32 caracteres aleatorios o más.',503);return process.env.SESSION_SECRET;}
function hash(value){return crypto.createHmac('sha256',sessionSecret()).update(String(value)).digest('hex');}
function ip(req){return process.env.NETLIFY==='true'||process.env.AWS_LAMBDA_FUNCTION_NAME?String(req.headers['x-nf-client-connection-ip']||req.ip||'unknown'):String(req.ip||'unknown');}
function canonical(req){return (process.env.SITE_URL||process.env.URL||`${req.protocol}://${req.get('host')}`).replace(/\/$/,'');}
function validMedia(value){
 if(!value)return true;
 if(/^\/media\/[a-zA-Z0-9._-]+$/.test(value))return LOCAL_MEDIA.includes(value);
 try{
  const u=new URL(value),base=new URL(process.env.SUPABASE_URL);
  return u.protocol==='https:'&&u.origin===base.origin&&!u.username&&!u.password&&!u.search&&!u.hash&&/^\/storage\/v1\/object\/public\/game-images\/[a-zA-Z0-9._-]+\.webp$/.test(u.pathname);
 }catch{return false;}
}
function gameInput(b,old={}){
 const g={...old};
 for(const [k,n]of Object.entries({title:160,console:60,developer:160,language:120,format:160,size:120,compatibility:1600,emulator:300,install_notes:4000,description:16000,history:6000,seo_description:155,cover_color:7,cover_accent:7,cover_url:1000,download_url:2000,download_source:1000,credits:2000,tags:500}))if(b[k]!==undefined)g[k]=bounded(b[k],n);
 g.status=b.status??old.status??'draft';g.download_kind=b.download_kind??old.download_kind??'official';
 g.source_authorized=b.source_authorized===undefined?!!old.source_authorized:b.source_authorized===true;
 g.year=b.year===undefined?old.year||null:(b.year===null||b.year===''?null:Number(b.year));
 if(!g.title||!CONSOLES.includes(g.console))throw err('Título y consola válidos son obligatorios.');
 if(!['draft','published'].includes(g.status)||!['official','direct'].includes(g.download_kind))throw err('Estado o tipo de enlace no válido');
 if(g.year!==null&&(!Number.isInteger(g.year)||g.year<1950||g.year>2100))throw err('Año no válido');
 if(g.download_url){try{const u=new URL(g.download_url);if(u.protocol!=='https:'||u.username||u.password)throw 0;}catch{throw err('La fuente debe ser una URL HTTPS válida');}}
 if(g.status==='published'&&(!g.download_url||!g.download_source||!g.source_authorized))throw err('Publicar requiere URL, fuente y confirmación de autorización. Guarda un borrador mientras tanto.');
 for(const k of ['cover_color','cover_accent'])if(g[k]&&!/^#[a-f0-9]{6}$/i.test(g[k]))throw err('Color no válido');
 if(!validMedia(g.cover_url))throw err('Usa una imagen local o subida al bucket de este proyecto.');
 if(b.gallery!==undefined){try{const a=typeof b.gallery==='string'?JSON.parse(b.gallery):b.gallery;if(!Array.isArray(a)||a.length>16||!a.every(x=>typeof x==='string'&&x&&validMedia(x)))throw 0;g.gallery=a;}catch{throw err('Galería no válida: máximo 16 imágenes de este proyecto.');}}
 if(g.download_url!==old.download_url||g.source_authorized!==old.source_authorized){g.download_status='ok';g.last_checked_at=new Date().toISOString();}
 g.updated_at=new Date().toISOString();
 // Do not let full old rows (IDs, views) or arbitrary posted columns enter a write.
 return Object.fromEntries(Object.entries(g).filter(([k])=>['title','console','developer','year','language','format','size','compatibility','emulator','install_notes','description','history','seo_description','cover_color','cover_accent','cover_url','gallery','download_url','download_source','download_kind','source_authorized','status','download_status','last_checked_at','manual_upload','credits','tags','updated_at'].includes(k)));
}
async function publicRows(sb,games){
 if(!games.length)return [];
 const stats=await result(sb.rpc('pa_game_stats',{p_ids:games.map(g=>g.id)}));
 return games.map(g=>{const r=stats.find(s=>s.game_id===g.id)||{avg_rating:null,ratings_count:0,comments_count:0};return {...g,gallery:JSON.stringify(g.gallery||[]),download_url:g.source_authorized?g.download_url:'',avg_rating:r.avg_rating===null?null:Number(r.avg_rating),ratings_count:r.ratings_count,comments_count:r.comments_count};});
}
function createApp(options={}){
 const app=express();
 const get=()=>options.sb||getStore();
 const generator=options.generator||generateTexts;
 const dispatch=options.enqueue||enqueue;
 app.disable('x-powered-by');
 app.use(helmet({contentSecurityPolicy:false,frameguard:false,crossOriginResourcePolicy:false}));
 app.use(express.json({limit:'256kb'}));app.use(cookieParser());
 // No cross-site writes and no wildcard credential CORS.
 app.use((req,res,next)=>{
  if(!['GET','HEAD','OPTIONS'].includes(req.method)){
   if(req.headers['sec-fetch-site']==='cross-site')return next(err('Origen no permitido',403));
   const origin=req.headers.origin;
   const allowed=process.env.SITE_URL||process.env.URL||(!isProduction()?`${req.protocol}://${req.get('host')}`:'');
   if(origin&&origin!==allowed)return next(err('Origen no permitido',403));
  }
  next();
 });
 const route=(method,url,...handlers)=>app[method](url,...handlers.map(fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next)));
 const throttle=(scope,max,window)=>async(req,res,next)=>{
  const allowed=await result(get().rpc('pa_rate_limit',{p_key:`${scope}:${hash(ip(req))}`,p_max:max,p_window:window}));
  if(!allowed){res.setHeader('Retry-After',String(window));throw err('Demasiadas solicitudes. Espera antes de intentarlo otra vez.',429);}next();
 };
 const requireAdmin=async(req,res,next)=>{
  const token=req.cookies.pa_session;
  if(!token||!/^[0-9a-f]{64}$/.test(token))throw err('No autorizado. Inicia sesión en /admin.',401);
  const s=await result(get().from('admin_sessions').select('*').eq('token_hash',hash(token)).gt('expires_at',new Date().toISOString()).maybeSingle());
  if(!s)throw err('Sesión caducada. Inicia sesión.',401);
  const owner=await result(get().from('admin_users').select('*').eq('user_id',s.user_id).eq('enabled',true).maybeSingle());
  if(!owner)throw err('Sin permiso de propietario',403);
  req.admin=owner;req.sessionHash=s.token_hash;next();
 };
 const publicGame=async slug=>{const g=await result(get().from('games').select('*').eq('slug',slug).eq('status','published').maybeSingle());if(!g)throw err('Juego no encontrado',404);return g;};
 route('get','/api/health',async(req,res)=>{
  const sb=get();await result(sb.from('automation_config').select('id').eq('id',1).single());
  res.json({ok:true,storage:'supabase',ai:!!process.env.GEMINI_API_KEY,youtube:!!process.env.YOUTUBE_API_KEY});
 });
 route('get','/api/consoles',async(req,res)=>res.json(CONSOLES));
 route('get','/api/config',async(req,res)=>{
  const ads=await result(get().from('ad_config').select('home,game,article').eq('id',1).single());
  res.json({ads,monetag:!!(process.env.MONETAG_BANNER_URL||(process.env.MONETAG_SCRIPT_URL&&process.env.MONETAG_ZONE_ID)),mediaOrigin:process.env.SUPABASE_URL?new URL(process.env.SUPABASE_URL).origin:null});
 });
 route('get','/api/catalog-stats',async(req,res)=>{
  res.json(await result(get().rpc('pa_catalog_stats')));
 });
 route('get','/api/games',async(req,res)=>{
  let query=get().from('games').select('*').eq('status','published');
  const q=bounded(req.query.q,100).replace(/[,%()\\_*]/g,' ').trim();
  if(q)query=query.or(`title.ilike.%${q}%,tags.ilike.%${q}%,developer.ilike.%${q}%`);
  if(req.query.console)query=query.eq('console',bounded(req.query.console,60));
  const n=Math.min(60,Math.max(1,Number(req.query.per_page)||24)),page=Math.max(1,Math.min(1000,Number(req.query.page)||1));
  query=query.order(req.query.sort==='popular'?'views':'created_at',{ascending:false}).order('id',{ascending:false}).range((page-1)*n,page*n-1);
  res.json(await publicRows(get(),await result(query)));
 });
 route('get','/api/games/:slug',async(req,res)=>{
  const sb=get(),g=await publicGame(req.params.slug);
  const related=await result(sb.from('games').select('*').eq('status','published').neq('id',g.id).eq('console',g.console).order('views',{ascending:false}).limit(6));
  await result(sb.rpc('pa_view',{p_id:g.id}));
  const rows=await publicRows(sb,[g,...related]);res.json({...rows[0],views:Number(g.views)+1,related:rows.slice(1)});
 });
 route('get','/api/games/:slug/comments',async(req,res)=>{
  const g=await publicGame(req.params.slug);
  const rows=await result(get().from('comments').select('id,game_id,parent_id,author,text,rating,helpful,created_at').eq('game_id',g.id).eq('status','visible').order(req.query.sort==='popular'?'helpful':'created_at',{ascending:false}).order('created_at',{ascending:false}).limit(500));
  const byId=new Map(rows.map(c=>[c.id,{...c,replies:[]}])),roots=[];
  for(const c of rows){const n=byId.get(c.id);if(c.parent_id&&byId.has(c.parent_id))byId.get(c.parent_id).replies.push(n);else roots.push(n);}
  res.json(roots);
 });
 route('post','/api/games/:slug/comments',throttle('comment',8,60),async(req,res)=>{
  const b=req.body||{};if(b.website)return res.status(201).json({ok:true});
  const author=bounded(b.author,60),text=String(b.text||'').trim(),rating=b.rating===null||b.rating===undefined||b.rating===''?null:Number(b.rating);
  if(!author||!text||text.length>2000)throw err('Nombre y comentario son obligatorios (máximo 2000 caracteres).');
  if(rating!==null&&(!Number.isInteger(rating)||rating<1||rating>5))throw err('La valoración debe ser de 1 a 5.');
  const g=await publicGame(req.params.slug);
  const id=await result(get().rpc('pa_comment',{p_game:g.id,p_parent:b.parent_id?asId(b.parent_id):null,p_author:author,p_text:text,p_rating:rating,p_ip:hash(ip(req))}));
  res.status(201).json({ok:true,id});
 });
 route('post','/api/comments/:id/helpful',throttle('community',20,60),async(req,res)=>res.json({ok:true,helpful:await result(get().rpc('pa_helpful',{p_id:asId(req.params.id),p_ip:hash(ip(req))}))}));
 route('post','/api/comments/:id/report',throttle('community',20,60),async(req,res)=>{
  const sb=get(),id=asId(req.params.id);
  const c=await result(sb.from('comments').select('id').eq('id',id).eq('status','visible').maybeSingle());if(!c)throw err('Comentario no encontrado',404);
  await result(sb.from('comment_reports').insert({comment_id:id,reason:bounded(req.body?.reason||'Reportado por un lector',200)}));
  await result(sb.from('comments').update({status:'reported'}).eq('id',id));await notify(sb,'report',`Comentario #${id} reportado para revisión.`);res.json({ok:true});
 });
 route('post','/api/games/:slug/report-link',throttle('community',20,60),async(req,res)=>{const g=await publicGame(req.params.slug);await notify(get(),'link',`Enlace reportado: ${g.title}. Revisión solicitada por un lector.`);res.json({ok:true});});
 route('get','/api/requests',async(req,res)=>res.json(await result(get().from('requests').select('*').in('status',['reviewing','added']).order('votes',{ascending:false}).order('created_at',{ascending:false}).limit(100))));
 route('post','/api/requests',throttle('requests',5,60),async(req,res)=>{
  const b=req.body||{};if(b.website)return res.status(201).json({ok:true});
  if(!bounded(b.game_name,120)||!CONSOLES.includes(b.console))throw err('Nombre y consola válidos son obligatorios.');
  const source=bounded(b.source_url,1000);if(source){try{const u=new URL(source);if(u.protocol!=='https:'||u.username||u.password)throw 0;}catch{throw err('Sugiere una fuente HTTPS válida');}}
  const row=await result(get().from('requests').insert({game_name:bounded(b.game_name,120),console:b.console,comment:bounded(b.comment,500),source_url:source}).select('id').single());
  res.status(201).json({ok:true,id:row.id});
 });
 route('post','/api/requests/:id/vote',throttle('community',20,60),async(req,res)=>res.json({ok:true,votes:await result(get().rpc('pa_vote_request',{p_id:asId(req.params.id),p_ip:hash(ip(req))}))}));

 // Supabase Auth verifies the password. Only UUIDs explicitly registered in admin_users can enter.
 // TOTP and random HttpOnly sessions remain server-side; no access/refresh token is placed in localStorage.
 route('post','/api/admin/login',throttle('login',10,900),async(req,res)=>{
  if(!process.env.ADMIN_TOTP_SECRET)throw err('Configura ADMIN_TOTP_SECRET antes de habilitar administración.',503);
  const b=req.body||{},email=bounded(b.email,254).toLowerCase();
  const auth=options.authFactory?options.authFactory():authClient();
  const {data,error}=await auth.auth.signInWithPassword({email,password:String(b.password||'').slice(0,1024)});
  try{
   if(error||!data?.user)throw err('Credenciales incorrectas.',401);
   const owner=await result(get().from('admin_users').select('user_id').eq('user_id',data.user.id).eq('enabled',true).maybeSingle());
   if(!owner||!/^\d{6}$/.test(String(b.totp||''))||!authenticator.check(String(b.totp),process.env.ADMIN_TOTP_SECRET))throw err('Credenciales o código 2FA incorrectos.',401);
   const token=crypto.randomBytes(32).toString('hex');
   await result(get().from('admin_sessions').insert({token_hash:hash(token),user_id:data.user.id,expires_at:new Date(Date.now()+8*3600000).toISOString()}));
   res.cookie('pa_session',token,{httpOnly:true,sameSite:'lax',secure:isProduction(),maxAge:8*3600000,path:'/'});
   await audit(get(),'admin.login',`owner=${owner.user_id}`);res.json({ok:true});
  }finally{if(data?.session)await auth.auth.signOut({scope:'local'}).catch(()=>{});}
 });
 route('post','/api/admin/logout',async(req,res)=>{
  if(req.cookies.pa_session&&/^[0-9a-f]{64}$/.test(req.cookies.pa_session))await result(get().from('admin_sessions').delete().eq('token_hash',hash(req.cookies.pa_session)));
  res.clearCookie('pa_session',{path:'/',httpOnly:true,sameSite:'lax',secure:isProduction()});res.json({ok:true});
 });
 route('get','/api/admin/me',requireAdmin,async(req,res)=>res.json({id:req.admin.user_id,email:'Propietario autorizado'}));
 // Guard every following admin route. Validation and uploads never run before authorization.
 app.use('/api/admin',(req,res,next)=>Promise.resolve(requireAdmin(req,res,next)).catch(next));
 route('get','/api/admin/stats',async(req,res)=>{
  const sb=get();const count=async(table,filter)=>{let q=sb.from(table).select('id',{count:'exact',head:true});if(filter)q=filter(q);const r=await q;if(r.error)throw new Error(r.error.message);return r.count||0;};
  const [total,drafts,comments,reported,requests,deadLinks,unread,allViews,top,recentChecks]=await Promise.all([
   count('games',q=>q.eq('status','published')),count('games',q=>q.eq('status','draft')),count('comments',q=>q.eq('status','visible')),count('comments',q=>q.eq('status','reported')),count('requests',q=>q.eq('status','pending')),count('games',q=>q.eq('download_status','dead')),count('notifications',q=>q.eq('read',false)),result(sb.rpc('pa_total_views')),result(sb.from('games').select('title,slug,views').eq('status','published').order('views',{ascending:false}).limit(5)),result(sb.from('link_checks').select('*,games(title)').order('checked_at',{ascending:false}).limit(10))]);
  res.json({total,drafts,comments,reported,requests,deadLinks,unread,views:Number(allViews),top,recentChecks:recentChecks.map(c=>({...c,title:c.games?.title||''}))});
 });
 route('get','/api/admin/notifications',async(req,res)=>res.json(await result(get().from('notifications').select('*').order('created_at',{ascending:false}).limit(40))));
 route('post','/api/admin/notifications/read',async(req,res)=>{await result(get().from('notifications').update({read:true}).eq('read',false));res.json({ok:true});});
 route('get','/api/admin/games',async(req,res)=>{
  const rows=await result(get().from('games').select('*').order('created_at',{ascending:false}).limit(1000));
  // The private editor must retain failed/pending URLs so the owner can replace them.
  res.json(rows.map(g=>({...g,gallery:JSON.stringify(g.gallery||[])})));
 });
 route('post','/api/admin/games',async(req,res)=>{
  const input=gameInput(req.body||{});input.manual_upload=true;input.download_status='ok';input.last_checked_at=null;input.status='published';
  const row=await result(get().from('games').insert({...input,slug:slugify(input.title)}).select('id,slug').single());await audit(get(),'game.create',`game=${row.id} manual=true`);res.status(201).json({ok:true,...row});
 });
 route('put','/api/admin/games/:id',async(req,res)=>{
  const id=asId(req.params.id),old=await result(get().from('games').select('*').eq('id',id).maybeSingle());if(!old)throw err('Juego no encontrado',404);
  const input=gameInput(req.body||{},old);input.manual_upload=true;input.download_status='ok';input.last_checked_at=null;
  await result(get().from('games').update(input).eq('id',id));await audit(get(),'game.update',`game=${id} manual=true`);res.json({ok:true});
 });
 route('delete','/api/admin/games/:id',async(req,res)=>{const id=asId(req.params.id);await result(get().from('games').delete().eq('id',id));await audit(get(),'game.delete',`game=${id}`);res.json({ok:true});});
 route('post','/api/admin/ai-assist',throttle('ai',4,3600),async(req,res)=>res.json(await generator(req.body||{})));
 const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:3*1024*1024,files:1}});
 route('post','/api/admin/media',throttle('media',15,3600),upload.single('image'),async(req,res)=>{
  if(!req.file)throw err('Selecciona una imagen (máximo 3 MB).');
  let bytes;try{const info=await sharp(req.file.buffer,{limitInputPixels:24000000}).metadata();if(!['jpeg','png','webp'].includes(info.format))throw 0;bytes=await sharp(req.file.buffer,{limitInputPixels:24000000}).rotate().resize({width:1400,height:1400,fit:'inside',withoutEnlargement:true}).webp({quality:82}).toBuffer();}catch{throw err('Solo imágenes JPG, PNG o WebP válidas. SVG no permitido.');}
  if(bytes.length>3*1024*1024)throw err('La imagen optimizada excede 3 MB.');
  const name=crypto.randomUUID()+'.webp';await result(get().storage.from('game-images').upload(name,bytes,{contentType:'image/webp',cacheControl:'86400',upsert:false}));
  const {data}=get().storage.from('game-images').getPublicUrl(name);await audit(get(),'media.upload',name);res.status(201).json({url:data.publicUrl});
 });
 route('get','/api/admin/media',async(req,res)=>{
  const files=await result(get().storage.from('game-images').list('',{limit:100,sortBy:{column:'created_at',order:'desc'}}));
  res.json(files.filter(f=>f.id).map(f=>({name:f.name,size:f.metadata?.size||0,created_at:f.created_at,url:get().storage.from('game-images').getPublicUrl(f.name).data.publicUrl})));
 });
 route('delete','/api/admin/media/:name',async(req,res)=>{
  const name=req.params.name;if(!/^[a-f0-9-]{36}\.webp$/.test(name))throw err('Nombre de imagen no válido');
  const url=get().storage.from('game-images').getPublicUrl(name).data.publicUrl;
  const refs=await result(get().from('games').select('id,title,cover_url,gallery').limit(10000));
  if(refs.some(g=>g.cover_url===url||galleryOf(g.gallery).includes(url)))throw err('Imagen usada en una ficha. Retírala primero de la portada/galería.',409);
  await result(get().storage.from('game-images').remove([name]));await audit(get(),'media.delete',name);res.json({ok:true});
 });
 route('get','/api/admin/comments',async(req,res)=>{
  const rows=await result(get().from('comments').select('*,games(title),comment_reports(reason)').order('created_at',{ascending:false}).limit(200));
  res.json(rows.map(({ip_hash,...c})=>({...c,game_title:c.games?.title||'',reports:c.comment_reports?.map(x=>x.reason).join(' | ')})));
 });
 route('post','/api/admin/comments/:id/moderate',async(req,res)=>{
  const sb=get(),id=asId(req.params.id),action=req.body?.action;
  const c=await result(sb.from('comments').select('*').eq('id',id).maybeSingle());if(!c)throw err('Comentario no encontrado',404);
  if(action==='delete')await result(sb.from('comments').delete().eq('id',id));
  else if(action==='show'||action==='hide')await result(sb.from('comments').update({status:action==='show'?'visible':'hidden'}).eq('id',id));
  else if(action==='block'){await result(sb.from('blocked_participants').upsert({ip_hash:c.ip_hash}));await result(sb.from('comments').update({status:'hidden'}).eq('ip_hash',c.ip_hash));}
  else if(action==='unblock')await result(sb.from('blocked_participants').delete().eq('ip_hash',c.ip_hash));
  else throw err('Acción no válida');
  await audit(sb,'comment.moderate',`id=${id} action=${action}`);res.json({ok:true});
 });
 route('get','/api/admin/requests',async(req,res)=>res.json(await result(get().from('requests').select('*').order('created_at',{ascending:false}).limit(500))));
 route('post','/api/admin/requests/:id/status',async(req,res)=>{
  if(!['pending','reviewing','added','rejected'].includes(req.body?.status))throw err('Estado no válido');
  await result(get().from('requests').update({status:req.body.status}).eq('id',asId(req.params.id)));res.json({ok:true});
 });
 route('get','/api/admin/link-checks',async(req,res)=>{
  const rows=await result(get().from('link_checks').select('*,games(title)').order('checked_at',{ascending:false}).limit(100));res.json(rows.map(c=>({...c,title:c.games?.title||''})));
 });
 route('post','/api/admin/check-links',throttle('manual-links',4,3600),async(req,res)=>res.status(202).json(await dispatch(get(),'links',{manual:true})));
 route('get','/api/admin/jobs',async(req,res)=>res.json(await result(get().from('job_runs').select('id,kind,status,result,error,attempts,created_at,finished_at').order('created_at',{ascending:false}).limit(30))));
 route('get','/api/admin/automation',async(req,res)=>{
  const [config,candidates]=await Promise.all([result(get().from('automation_config').select('*').eq('id',1).single()),result(get().from('candidates').select('*').order('created_at',{ascending:false}).limit(50))]);
  res.json({config,candidates,integrations:{youtube:!!process.env.YOUTUBE_API_KEY,ai:!!process.env.GEMINI_API_KEY,provider:'gemini'}});
 });
 route('post','/api/admin/automation/config',async(req,res)=>{
  const b=req.body||{};await result(get().from('automation_config').update({enabled:b.enabled===true,auto_publish:b.auto_publish===true,max_per_day:Math.max(1,Math.min(5,Number(b.max_per_day)||1)),updated_at:new Date().toISOString()}).eq('id',1));await audit(get(),'automation.config','Configuración actualizada');res.json({ok:true});
 });
 route('post','/api/admin/automation/run',throttle('manual-auto',4,3600),async(req,res)=>res.status(202).json(await dispatch(get(),'automation',{manual:true})));
 route('post','/api/admin/ads',async(req,res)=>{const b=req.body||{};await result(get().from('ad_config').update({home:b.home===true,game:b.game===true,article:b.article===true,updated_at:new Date().toISOString()}).eq('id',1));await audit(get(),'ads.config','Ubicaciones actualizadas');res.json({ok:true});});
 route('get','/api/admin/audit',async(req,res)=>res.json(await result(get().from('audit_log').select('*').order('created_at',{ascending:false}).limit(100))));
 route('get','/ads/:placement',async(req,res)=>{
  const placement=req.params.placement;if(!['home','game','article'].includes(placement))throw err('No encontrado',404);
  const cfg=await result(get().from('ad_config').select('*').eq('id',1).single());if(!cfg[placement])throw err('Publicidad desactivada',404);
  if(process.env.MONETAG_BANNER_URL){const u=new URL(process.env.MONETAG_BANNER_URL);if(u.protocol!=='https:')throw err('Configuración publicitaria inválida',503);return res.redirect(u.href);}
  if(!process.env.MONETAG_SCRIPT_URL||!/^\d+$/.test(process.env.MONETAG_ZONE_ID||''))throw err('Sin zona publicitaria',404);
  const u=new URL(process.env.MONETAG_SCRIPT_URL);if(u.protocol!=='https:')throw err('Configuración inválida',503);
  res.setHeader('Cache-Control','no-store');res.type('html').send(`<!doctype html><html><head><meta charset="utf-8"><title>Publicidad</title></head><body><script data-zone="${process.env.MONETAG_ZONE_ID}" src="${esc(u.href)}"></script></body></html>`);
 });
 route('get','/sitemap.xml',async(req,res)=>{
  const games=await result(get().from('games').select('slug,updated_at').eq('status','published').limit(10000)),base=esc(canonical(req));
  res.type('xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${base}/</loc></url><url><loc>${base}/articulos/emulacion-responsable</loc></url>${games.map(g=>`<url><loc>${base}/juego/${esc(g.slug)}</loc><lastmod>${new Date(g.updated_at).toISOString().slice(0,10)}</lastmod></url>`).join('')}</urlset>`);
 });
 route('get','/robots.txt',async(req,res)=>res.type('text').send(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nDisallow: /.netlify/functions/\nSitemap: ${canonical(req)}/sitemap.xml\n`));
 const html=()=>fs.readFileSync(path.join(PUBLIC,'index.html'),'utf8');
 route('get','/juego/:slug',async(req,res)=>{
  const g=await publicGame(req.params.slug),base=canonical(req),title=`${g.title} (${g.console}) — PixelArchivo`,desc=g.seo_description||g.description.slice(0,155);
  const ld=JSON.stringify({'@context':'https://schema.org','@type':'VideoGame',name:g.title,gamePlatform:g.console,description:desc,url:`${base}/juego/${g.slug}`,image:g.cover_url?(g.cover_url.startsWith('/')?base+g.cover_url:g.cover_url):base+'/share.png',...(g.year?{datePublished:String(g.year)}:{}),...(g.developer?{author:{'@type':'Organization',name:g.developer}}:{})}).replace(/</g,'\\u003c');
  const image=g.cover_url?(g.cover_url.startsWith('/')?base+g.cover_url:g.cover_url):base+'/share.png';
  const meta=`<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${esc(base)}/juego/${esc(g.slug)}"><meta property="og:type" content="article"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(base)}/juego/${esc(g.slug)}"><meta property="og:image" content="${esc(image)}"><meta name="twitter:card" content="summary_large_image"><script type="application/ld+json">${ld}</script>`;
  const content=`<article class="prose"><a href="/">Catálogo</a><h1>${esc(g.title)}</h1>${g.description.split('\n').map(p=>`<p>${esc(p)}</p>`).join('')}<h2>Ficha técnica</h2><p>${esc(g.console)} · ${esc(g.developer)} · ${g.year||''}</p><p>${esc(g.compatibility)}</p><h2>Historia</h2><p>${esc(g.history)}</p><p>${esc(g.install_notes)}</p>${g.source_authorized&&g.download_url?`${g.download_status==='ok'?'<p>Enlace comprobado recientemente.</p>':'<p>Enlace externo aún no verificado. Ábrelo con precaución; PixelArchivo no garantiza el archivo alojado.</p>'}<a href="${esc(g.download_url)}" target="_blank" rel="noopener noreferrer nofollow">Abrir enlace de descarga externo</a>`:'<p>No hay un enlace de descarga autorizado disponible.</p>'}<noscript>Activa JavaScript para comentar y valorar.</noscript></article>`;
  res.setHeader('Cache-Control','no-cache');res.type('html').send(html().replace(/<!--SEO-->[\s\S]*?(?=<link rel="stylesheet")/,meta+'\n').replace('<main id="app" aria-live="polite"></main>',`<main id="app" aria-live="polite">${content}</main>`));
 });
 route('get','/',async(req,res)=>{
  let h=html();
  // The shell still loads before credentials are configured; APIs report 503, never seeded fake success.
  try{const games=await result(get().from('games').select('title,slug').eq('status','published').order('created_at',{ascending:false}).limit(60));h=h.replace('<main id="app" aria-live="polite"></main>',`<main id="app" aria-live="polite"><h1>El catálogo</h1><ul>${games.map(g=>`<li><a href="/juego/${esc(g.slug)}">${esc(g.title)}</a></li>`).join('')}</ul></main>`);}catch{}
  h=h.replace('content="/share.png"',`content="${esc(canonical(req))}/share.png"`);res.setHeader('Cache-Control','no-cache');res.type('html').send(h);
 });
 // Static serving is local-only; production static assets are served directly by Netlify CDN.
 app.use(express.static(PUBLIC,{index:false,maxAge:'1h'}));
 route('get',['/admin','/admin/:tab','/solicitudes','/articulos/emulacion-responsable'],async(req,res)=>{res.setHeader('Cache-Control','no-cache');res.type('html').send(html());});
 app.use((req,res)=>res.status(404).json({error:'No encontrado'}));
 app.use((e,req,res,next)=>{
  let status=e.status||500,message=status<500?e.message:'No se pudo completar la operación. Revisa la configuración y los registros de Functions.';
  if(e.code==='23505'){status=409;message='Ese juego, voto o solicitud ya existe.';}
  else if(e.code==='P0001'){status=/repetido|Ya votaste|Ya valoraste/.test(e.message)?409:/Espera/.test(e.message)?429:/suspendida/.test(e.message)?403:400;message=e.message;}
  else if(e.code==='LIMIT_FILE_SIZE'){status=413;message='Imagen demasiado grande. Máximo 3 MB.';}
  else if(e.status===503){message=e.message;}
  if(status>=500)console.error('[PixelArchivo]',e.code||'',bounded(e.message,400));
  res.setHeader('Cache-Control','no-store');res.status(status).json({error:message});
 });
 return app;
}
module.exports={createApp,CONSOLES,gameInput,validMedia,publicRows,esc};
