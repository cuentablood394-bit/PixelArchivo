'use strict';
// Mantener alineado con supabase/migrations/005_catalog_deduplication.sql.
const accents={'á':'a','é':'e','í':'i','ó':'o','ú':'u','ü':'u','ñ':'n'};
const identityText=s=>String(s??'').toLowerCase().replace(/[áéíóúüñ]/g,c=>accents[c]).replace(/[^a-z0-9+]/g,'');
const identityUrl=s=>String(s??'').trim().split('#')[0].replace(/\/+$/,'');
function platforms(g){return Array.isArray(g.platform_slugs)&&g.platform_slugs.length?g.platform_slugs:['console-'+identityText(g.console)];}
function sameProject(a,b){
 const url=identityUrl(a.download_url||a.url),other=identityUrl(b.download_url||b.url);
 if(url&&url===other)return true;
 return !!identityText(a.title)&&identityText(a.title)===identityText(b.title)&&identityText(a.developer)===identityText(b.developer)&&platforms(a).some(p=>platforms(b).includes(p));
}
async function loadCatalog(sb,result){
 const rows=[],size=500;
 for(let start=0;;start+=size){
  const page=await result(sb.from('games').select('id,title,developer,console,platform_slugs,version,manual_upload,status,download_url').order('id').range(start,start+size-1));
  rows.push(...page);if(page.length<size)return rows;
 }
}
module.exports={identityText,identityUrl,sameProject,loadCatalog};
