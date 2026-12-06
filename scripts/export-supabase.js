// Portable JSON export. Does not export Auth passwords/sessions or replace a full pg_dump.
require('dotenv').config();const fs=require('node:fs');const path=require('node:path');const {getStore,result}=require('../lib/store');
(async()=>{
 const sb=getStore(),out={version:3,exported_at:new Date().toISOString(),tables:{}};
 for(const t of ['consoles','emulators','game_platforms','game_emulators','game_links','game_versions','recommendations','guides','discovery_sources','discovery_items','discovery_runs','publication_daily','games','comments','comment_reports','requests','request_votes','helpful_votes','blocked_participants','candidates','link_checks','automation_config','ad_config','audit_log','notifications']){
  let start=0,rows=[];
  while(true){let q=sb.from(t).select('*');const order=t==='game_platforms'?['game_id','platform_slug']:t==='game_emulators'?['game_id','emulator_id']:t==='publication_daily'?['day']:t==='request_votes'?['request_id','voter_hash']:t==='helpful_votes'?['comment_id','voter_hash']:t==='blocked_participants'?['ip_hash']:['id'];for(const k of order)q=q.order(k,{ascending:true});const page=await result(q.range(start,start+499));rows.push(...page);if(page.length<500)break;start+=500;}
  out.tables[t]=rows;
 }
 const dest=process.argv[2]||path.join('backups','pixelarchivo-'+Date.now()+'.json');fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,JSON.stringify(out,null,2),{mode:0o600});console.log('Exportación guardada en '+dest+'. Contiene datos comunitarios: protégela y no la publiques. Copia las imágenes de Storage aparte.');
})().catch(e=>{console.error(e.message);process.exitCode=1;});
