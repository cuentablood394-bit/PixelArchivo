// Local test adapter only. Runs application queries against real PostgreSQL-in-WASM (PGlite).
// Supabase Auth, Storage and network delivery are controlled doubles, NOT cloud credentials.
const fs=require('node:fs');const path=require('node:path');const {PGlite}=require('@electric-sql/pglite');
const ident=s=>'"'+String(s).replace(/"/g,'""')+'"';
function split(s){let depth=0,start=0,out=[];for(let i=0;i<s.length;i++){if(s[i]==='(')depth++;if(s[i]===')')depth--;if(s[i]===','&&depth===0){out.push(s.slice(start,i));start=i+1;}}out.push(s.slice(start));return out;}
class Query{
 constructor(store,table){this.store=store;this.table=table;this.filters=[];this.orders=[];this.fields='*';this.action='select';this.params=[];}
 select(fields='*',opts={}){this.fields=fields;this.head=opts.head;this.count=opts.count;return this;}
 insert(data){this.action='insert';this.payload=data;return this;}
 upsert(data,opts={}){this.action='upsert';this.payload=data;this.conflict=opts.onConflict;return this;}
 update(data){this.action='update';this.payload=data;return this;}
 delete(){this.action='delete';return this;}
 eq(k,v){this.filters.push([k,'=',v]);return this;}
 neq(k,v){this.filters.push([k,'<>',v]);return this;}
 gt(k,v){this.filters.push([k,'>',v]);return this;}
 lt(k,v){this.filters.push([k,'<',v]);return this;}
 contains(k,v){this.filters.push([k,'@>',v]);return this;}
 in(k,v){this.filters.push([k,'in',v]);return this;}
 or(v){this.filters.push(['','or',v]);return this;}
 order(k,o={}){this.orders.push(ident(k)+(o.ascending===false?' DESC':' ASC')+(o.nullsFirst?' NULLS FIRST':''));return this;}
 range(a,b){this.offset=a;this.max=b-a+1;return this;}
 limit(n){this.max=n;return this;}
 single(){this.one='single';return this;}
 maybeSingle(){this.one='maybe';return this;}
 p(v){if(typeof v==='object'&&v!==null&&!Array.isArray(v))v=JSON.stringify(v);this.params.push(v);return '$'+this.params.length;}
 columns(){return split(this.fields).map(f=>{
  const m=f.match(/^(\w+)\((.*)\)$/);if(!m)return f==='*'?'b.*':'b.'+ident(f);
  if(m[1]==='games')return `(SELECT json_build_object('title',g.title) FROM public.games g WHERE g.id=b.game_id) AS games`;
  if(m[1]==='comment_reports')return `(SELECT coalesce(json_agg(json_build_object('reason',c.reason)),'[]'::json) FROM public.comment_reports c WHERE c.comment_id=b.id) AS comment_reports`;
  throw Error('Unsupported test relation '+m[1]);
 }).join(',');}
 where(){return this.filters.length?' WHERE '+this.filters.map(([k,op,v])=>{
  if(op==='or')return '('+v.split(',').map(term=>{const [key,operator,...parts]=term.split('.');const val=parts.join('.');if(operator==='is'&&val==='null')return ident(key)+' IS NULL';if(operator==='lt')return ident(key)+' < '+this.p(val);if(operator==='ilike')return ident(key)+' ILIKE '+this.p(val);throw Error('Unsupported test OR '+term);}).join(' OR ')+')';
  if(op==='in')return v.length?ident(k)+' IN ('+v.map(x=>this.p(x)).join(',')+')':'false';
  return ident(k)+' '+op+' '+this.p(v);
 }).join(' AND '):'';}
 async run(){try{
  let sql;this.params=[];const table='public.'+ident(this.table);
  if(this.action==='select'){
   sql='SELECT '+(this.head?'count(*)::int AS total':this.columns())+' FROM '+table+' b'+this.where();
   if(!this.head){if(this.orders.length)sql+=' ORDER BY '+this.orders.join(',');if(this.max!==undefined)sql+=' LIMIT '+Math.floor(this.max);if(this.offset)sql+=' OFFSET '+Math.floor(this.offset);}
  }else if(this.action==='insert'||this.action==='upsert'){
   const rows=Array.isArray(this.payload)?this.payload:[this.payload],keys=Object.keys(rows[0]);
   sql='INSERT INTO '+table+' ('+keys.map(ident).join(',')+') VALUES '+rows.map(r=>'('+keys.map(k=>this.p(['gallery','config','payload','result','errors'].includes(k)?JSON.stringify(r[k]):r[k])).join(',')+')').join(',');
   if(this.action==='upsert'){
    const pk=this.conflict||{blocked_participants:'ip_hash',admin_sessions:'token_hash'}[this.table]||'id';
    sql+=' ON CONFLICT ('+pk.split(',').map(ident).join(',')+') DO UPDATE SET '+keys.map(k=>ident(k)+'=excluded.'+ident(k)).join(',');
   }
   sql+=' RETURNING *';
  }else if(this.action==='update')sql='UPDATE '+table+' SET '+Object.entries(this.payload).map(([k,v])=>ident(k)+'='+this.p(['gallery','config','payload','result','errors'].includes(k)?JSON.stringify(v):v)).join(',')+this.where()+' RETURNING *';
  else sql='DELETE FROM '+table+this.where()+' RETURNING *';
  const raw=await this.store.db.query(sql,this.params);const rows=JSON.parse(JSON.stringify(raw.rows));
  if(this.head)return {data:null,count:rows[0].total,error:null};
  if(this.one){if(rows.length===0&&this.one==='single')return {data:null,error:{code:'PGRST116',message:'No rows'}};return {data:rows[0]||null,error:null};}
  return {data:rows,error:null};
 }catch(e){return {data:null,error:{code:e.code||'TEST',message:e.message}};}}
 then(resolve,reject){return this.run().then(resolve,reject);}
}
async function createTestStore({seed=true}={}){
 const db=new PGlite();
 await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS; CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,email text); CREATE SCHEMA storage; CREATE TABLE storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);`);
 const schema=fs.readFileSync(path.join(__dirname,'../supabase/schema.sql'),'utf8');await db.exec(schema);await db.exec(schema);
 if(seed)await db.exec(fs.readFileSync(path.join(__dirname,'../supabase/seed.sql'),'utf8'));
 for(const file of ['003_directory.sql','004_editorial_seed.sql']){const m=fs.readFileSync(path.join(__dirname,'../supabase/migrations',file),'utf8');await db.exec(m);await db.exec(m);}
 const objects=new Map();
 const store={db,objects,from:t=>new Query(store,t),rpc:async(name,args={})=>{
  try{const entries=Object.entries(args),sql='SELECT public.'+ident(name)+'('+entries.map(([k],i)=>ident(k)+'=> $'+(i+1)).join(',')+') AS value';const r=await db.query(sql,entries.map(([k,v])=>['p_emulators','p_links'].includes(k)?JSON.stringify(v):v));return {data:r.rows[0]?.value,error:null};}catch(e){return {data:null,error:{code:e.code,message:e.message}};}
 },storage:{from:bucket=>({list:async()=>({data:[...objects].map(([name,v])=>({id:name,name,metadata:{size:v.data.length},created_at:new Date().toISOString()})),error:null}),remove:async names=>{names.forEach(n=>objects.delete(n));return {data:[],error:null};},upload:async(name,data,opts)=>{objects.set(name,{data,opts});return {data:{path:name},error:null};},getPublicUrl:name=>({data:{publicUrl:`${process.env.SUPABASE_URL}/storage/v1/object/public/${bucket}/${name}`}})})}};
 return store;
}
module.exports={createTestStore};
