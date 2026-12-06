const fs=require('node:fs');const path=require('node:path');const {spawnSync}=require('node:child_process');
// Build never connects to Supabase and never writes secrets into public/.
const files=['server.js','lib/app.js','lib/store.js','lib/gemini.js','lib/jobs.js','public/app.js','public/directory.js','lib/directory.js','lib/ssr.js','services/web.js','services/links.js','services/discovery.js',...fs.readdirSync('netlify/functions').filter(x=>x.endsWith('.js')).map(x=>'netlify/functions/'+x)];
for(const f of files){const r=spawnSync(process.execPath,['--check',f],{stdio:'inherit'});if(r.status)process.exit(r.status||1);}
const media=fs.readdirSync('public/media').filter(x=>/\.(webp|jpg|png)$/.test(x)).map(x=>'/media/'+x);
fs.writeFileSync('lib/media-manifest.json',JSON.stringify(media,null,2)+'\n');
console.log(`Build correcto. ${files.length} archivos JS; ${media.length} imágenes locales. Sin conexiones externas ni secretos en el frontend.`);
