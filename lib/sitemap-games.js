'use strict';
// Paginar por ID, no confiar en .limit(40000): PostgREST puede limitar a 1000.
async function sitemapGames(sb) {
 const rows=[]; let last=0;
 while(true){
  const {data,error}=await sb.from('games').select('id,slug,updated_at').eq('status','published').order('id',{ascending:true}).gt('id',last).limit(500);
  if(error)throw error;
  if(!Array.isArray(data))throw Error('Respuesta de sitemap inválida');
  if(!data.length)return rows;
  for(const row of data){
   if(!Number.isSafeInteger(row.id)||row.id<=last||!row.slug)throw Error('Página de sitemap sin avance válido');
   last=row.id;rows.push(row);
  }
  // Se consulta hasta recibir una página vacía, incluso si el servidor impone
  // un límite menor a 500. No se sirve silenciosamente un sitemap incompleto.
 }
}
module.exports={sitemapGames};
