'use strict';
const assert=require('node:assert/strict');
const {sitemapGames}=require('../lib/sitemap-games');
function fake(n,{cap=1000,error=null,repeat=false}={}){
 const rows=Array.from({length:n},(_,i)=>({id:i+1,slug:'juego-'+(i+1)}));let calls=0;
 return {get calls(){return calls},from(table){assert.equal(table,'games');let last=0,limit=0;const q={select(){return q},eq(k,v){assert.equal(k,'status');assert.equal(v,'published');return q},order(k,o){assert.equal(k,'id');assert.equal(o.ascending,true);return q},gt(k,v){assert.equal(k,'id');last=v;return q},limit(v){limit=v;calls++;return Promise.resolve({data:rows.filter(r=>repeat||r.id>last).slice(0,Math.min(limit,cap)),error})}};return q}};
}
(async()=>{
 const results=[];
 for(const [n,cap] of [[0,1000],[1146,1000],[1500,1000],[1146,200],[5001,1000]]){
  const sb=fake(n,{cap}),rows=await sitemapGames(sb);assert.equal(rows.length,n);assert.equal(new Set(rows.map(r=>r.id)).size,n);results.push({test:'pagination',rows:n,server_cap:cap,calls:sb.calls,passed:true});
 }
 await assert.rejects(()=>sitemapGames(fake(1,{error:Error('database failure')})),/database failure/);results.push({test:'database errors propagate',passed:true});
 await assert.rejects(()=>sitemapGames(fake(1,{repeat:true})),/sin avance/);results.push({test:'repeated pages rejected',passed:true});
 console.log(JSON.stringify({tests:results.length,passed:true,results},null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
