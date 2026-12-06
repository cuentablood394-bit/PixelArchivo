// Optional refresh of editorial reference images, downloaded from project sites.
const fs=require('fs');const path=require('path');const sharp=require('sharp');
const assets=[
 ['supertux.webp','https://www.supertux.org/images/0_7_0/07-2.png'],
 ['supertux-2.webp','https://www.supertux.org/images/0_7_0/07-5.png'],
 ['supertux-3.webp','https://www.supertux.org/images/0_7_0/07-7.png'],
 ['the-battle-for-wesnoth.webp','https://www.wesnoth.org/images/sshots/wesnoth-1.18.0-1.jpg'],
 ['wesnoth-2.webp','https://www.wesnoth.org/images/sshots/wesnoth-1.18.0-2.jpg'],
 ['wesnoth-3.webp','https://www.wesnoth.org/images/sshots/wesnoth-1.18.0-3.jpg'],
 ['openra.webp','https://www.openra.net/images/news/20260222-d2keffects.webp'],
 ['openra-2.webp','https://www.openra.net/images/news/20260222-pathtiler.webp'],
 ['openttd.webp','https://www.openttd.org/screenshots/1.3-03-opengfx-1920x1200.png'],
 ['freedoom.webp','https://freedoom.github.io/img/screenshots/tn_p2_4.jpg']
];
(async()=>{fs.mkdirSync(path.join(__dirname,'../public/media'),{recursive:true});for(const [name,url]of assets){try{const r=await fetch(url,{signal:AbortSignal.timeout(15000)});if(!r.ok)throw new Error('HTTP '+r.status);const b=Buffer.from(await r.arrayBuffer());await sharp(b).resize({width:1000,withoutEnlargement:true}).webp({quality:79}).toFile(path.join(__dirname,'../public/media',name));console.log(name);}catch(e){console.error(name,e.message);process.exitCode=1;}}})();
