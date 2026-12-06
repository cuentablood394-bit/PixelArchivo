const crypto=require('node:crypto');
const {XMLParser}=require('fast-xml-parser');
const cheerio=require('cheerio');
const {safeRead}=require('./web');
const {PLATFORMS}=require('../lib/directory');
const clean=s=>cheerio.load(String(s||'')).text().replace(/\s+/g,' ').trim();
const array=x=>!x?[]:Array.isArray(x)?x:[x];
const normalized=s=>clean(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
function fingerprint(c){return crypto.createHash('sha256').update([normalized(c.title),normalized(c.version||''),[...(c.platform_slugs||[])].sort().join(',')].join('|')).digest('hex');}
function matching(a,b){const tokens=normalized(a).split(' ').filter(x=>x.length>2);return tokens.length>0&&tokens.filter(t=>normalized(b).split(' ').includes(t)).length/tokens.length>=0.65;}
function detectPlatforms(value){const t=String(value).toLowerCase();const tests={ps1:/\b(ps1|psx|playstation 1)\b/,ps2:/\b(ps2|playstation 2)\b/,ps3:/\b(ps3|playstation 3)\b/,psp:/\bpsp\b/,'ps-vita':/\b(ps vita|psvita|vita port)\b/,ps4:/\bps4\b/,ps5:/\bps5\b/,nes:/\bnes\b/,snes:/\bsnes\b/,n64:/\b(n64|nintendo 64)\b/,gb:/\b(game boy|gameboy)\b/,gbc:/\b(gbc|game boy color)\b/,gba:/\b(gba|game ?boy advance)\b/,nds:/\b(nds|nintendo ds)\b/,'3ds':/\b3ds\b/,gamecube:/\bgamecube\b/,wii:/\bwii\b/,'wii-u':/\bwii u\b/,switch:/\bnintendo switch\b/,'master-system':/\bmaster system\b/,'mega-drive':/\b(mega drive|genesis)\b/,saturn:/\bsega saturn\b/,dreamcast:/\bdreamcast\b/,xbox:/\boriginal xbox\b/,xbox360:/\bxbox 360\b/,pc:/\b(windows|win32|win64|pc port|desktop pc)\b/,android:/\bandroid\b/,linux:/\blinux\b/,macos:/\b(macos|mac os|osx)\b/,web:/\b(html5|webgl|browser game)\b/};return Object.entries(tests).filter(([,r])=>r.test(t)).map(([k])=>k);}
async function readSource(source,{reader=safeRead}={}){
 let url=source.url,headers={};if(source.adapter.startsWith('github')){const u=new URL(url);if(u.hostname!=='api.github.com')throw Error('GitHub requiere api.github.com');u.searchParams.set('per_page','15');if(source.adapter==='github_search'){u.searchParams.set('sort','updated');u.searchParams.set('order','desc');}url=u.href;if(process.env.GITHUB_TOKEN)headers.Authorization='Bearer '+process.env.GITHUB_TOKEN;}
 if(source.adapter==='youtube'){
  if(!process.env.YOUTUBE_API_KEY)throw Error('YouTube opcional sin clave');const u=new URL('https://www.googleapis.com/youtube/v3/search');Object.entries({part:'snippet',type:'video',q:source.config?.query||source.name,maxResults:'12',order:'date',key:process.env.YOUTUBE_API_KEY}).forEach(([k,v])=>u.searchParams.set(k,v));const r=await reader(u.href);return (JSON.parse(r.text).items||[]).map(x=>({title:clean(x.snippet?.title),url:'https://www.youtube.com/watch?v='+x.id.videoId,description:clean(x.snippet?.description),youtube_only:true}));
 }
 const r=await reader(url,{headers,limit:1100000});let items=[];
 if(source.adapter==='github_search')items=(JSON.parse(r.text).items||[]).map(x=>({title:x.name.replace(/[-_]/g,' '),url:x.html_url,description:x.description||'',platform_evidence:(x.topics||[]).join(' '),developer:x.owner?.login||'',updated:x.pushed_at||null}));
 else if(source.adapter==='github_releases')items=array(JSON.parse(r.text)).filter(x=>!x.draft).map(x=>({title:source.config?.project_title||source.name,url:x.html_url,version:x.tag_name||'',description:clean(x.body).slice(0,5000),updated:x.published_at,platform_evidence:array(x.assets).map(a=>a.name).join(' ')}));
 else if(source.adapter==='rss'){
  const p=new XMLParser({ignoreAttributes:false,processEntities:false}),xml=p.parse(r.text),rows=array(xml.rss?.channel?.item||xml.feed?.entry);
  items=rows.slice(0,20).map(x=>({title:clean(x.title?.['#text']||x.title),url:typeof x.link==='string'?x.link:array(x.link).find(l=>l['@_rel']!=='enclosure')?.['@_href'],description:clean(x.description||x.summary||x.content?.['#text']||x.content).slice(0,5000),updated:x.pubDate||x.updated||null}));
 }else if(source.adapter==='directory'){
  const $=cheerio.load(r.text),sel=source.config?.selector||'article a[href]';$(sel).each((i,a)=>{if(items.length>=30)return;const href=$(a).attr('href');try{const u=new URL(href,r.url||url);const title=clean($(a).text());if(title.length>=4&&title.length<=160&&u.protocol==='https:')items.push({title,url:u.href,description:'Referencia encontrada en '+source.name+'.',platform_evidence:''});}catch{}});
 }else throw Error('Adaptador desconocido');
 const seen=new Set();return items.filter(x=>{try{const u=new URL(x.url);if(u.protocol!=='https:'||u.username||u.password||!x.title||seen.has(u.href))return false;seen.add(u.href);return true;}catch{return false;}}).map(x=>({...x,title:x.title.slice(0,150),version:x.version||'',source:source.name,source_id:source.id,source_kind:source.source_kind||'community',project_type:source.project_type||'homebrew',platform_slugs:[],platform_hints:source.platform_slugs||[],auto_publish:source.auto_publish===true}));
}
async function verifyCandidate(c,{reader=safeRead}={}){
 if(c.youtube_only)return {verified:false,platform_slugs:[],note:'Vídeo informativo: necesita fuente del proyecto y revisión editorial',link_kind:'information'};
 try{
  const r=await reader(c.url);if(!r.type.includes('html')&&!r.type.includes('json'))return {verified:false,note:'La automatización solo valida páginas informativas, no archivos directos',platform_slugs:[]};
  const $=cheerio.load(r.text);$('script,style,nav,footer,header').remove();
  const title=clean($('h1').first().text()||$('title').text()),description=clean($('meta[name="description"]').attr('content')||$('article,main,.markdown-body').first().text()||$('body').text()).slice(0,12000);
  if(/just a moment|attention required|captcha|access denied|verify you are human/i.test(title))return {verified:false,platform_slugs:[],note:'Página bloqueada o anti-bots, no caída'};
  const identity=matching(c.title,title)||matching(c.title,$('title').text());
  // Only explicit support statements or structured platform labels validate targets. Mentions in histories/search tags are insufficient.
  const statements=description.split(/(?<=[.!?\n])\s+/).filter(s=>s.length<700&&/(?:available for|runs on|supported platforms?|supports|built for|for android|android port|windows build|linux build|macos build|disponible para|compatible con|port para|plataformas? compatibles?)/i.test(s));
  const evidence=statements.join(' '),detected=detectPlatforms(evidence);
  const target=(c.platform_hints||[]).length?detected.filter(p=>c.platform_hints.includes(p)):detected;
  const version=c.version||clean($('[itemprop="softwareVersion"]').first().text()).slice(0,80);
  const reason=!identity?'El título de la página no confirma la identidad del proyecto':!target.length?'Sin evidencia explícita de plataforma de ejecución':'Identidad y plataforma declaradas en la página';
  return {verified:identity&&target.length>0,identity,platform_slugs:target,version,link_kind:/\/(releases|downloads?)(\/|$)/.test(new URL(r.url||c.url).pathname)?'download_page':'project',description:description.slice(0,5000),evidence:evidence.slice(0,1200),final_url:r.url||c.url,note:reason,checked_at:new Date().toISOString()};
 }catch(e){return {verified:false,platform_slugs:[],note:String(e.message).replace(/key=[^&\s]+/g,'key=[redactado]').slice(0,180)};}
}
module.exports={readSource,verifyCandidate,fingerprint,matching,detectPlatforms,normalized};
