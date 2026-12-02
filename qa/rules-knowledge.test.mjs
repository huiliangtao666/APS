import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import express from 'express';
import {ruleInventory} from '../server/rules-inventory.generated.mjs';
import {buildBusinessRules} from '../server/rules-business.mjs';
import {listRules,ruleDetails} from '../server/rules-knowledge.mjs';
import {createCollaborationRouter} from '../server/collaboration-routes.mjs';

test('business rules combine complete source observations without replacing them with parameter labels',()=>{
 const listing=listRules();assert.ok(listing.snapshot.ruleCount>30&&listing.snapshot.ruleCount<181);assert.equal(listing.items.length,60);
 assert.equal(ruleInventory.entries.length,listing.snapshot.sourceEntryCount);
 assert.equal(new Set(ruleInventory.entries.map(entry=>entry.id)).size,ruleInventory.entries.length);
 assert.equal(ruleInventory.snapshot.kindCounts.parameter,181);assert.equal(ruleInventory.snapshot.kindCounts.algorithm,8);
 assert.ok(listRules({q:'CP-SAT',kind:'algorithm'}).items.length);
 assert.ok(ruleInventory.entries.some(entry=>entry.kind==='catalog'&&entry.details.some(line=>line.includes('未标注支持'))));
 assert.ok(ruleInventory.entries.some(entry=>entry.kind==='boundary'&&entry.details.includes('代码中候选标记：候选定义')));
 assert.ok(ruleInventory.entries.some(entry=>entry.kind==='configuration'));
 assert.ok(listRules({q:'1000'}).items.length);assert.ok(listRules({q:'FEFO'}).items.length);
 assert.ok(listRules({q:'CP169'}).items.every(entry=>entry.kind==='business'));
 const business=buildBusinessRules(ruleInventory);
 assert.equal(business.coverage.mappedSourceEntryCount+business.coverage.excludedSourceEntryCount,ruleInventory.entries.length);
 assert.deepEqual(business.excluded.map(entry=>entry.number),[71,82]);
 for(const entry of business.excluded){assert.ok(!listRules({limit:100}).items.some(item=>item.id===entry.id));assert.throws(()=>ruleDetails(entry.id),error=>error.status===404);}
 assert.deepEqual(business.coverage.fallbacks,[],'every observation must have an intentional business association');
 const observations=new Map([...business.entries,...business.excluded].flatMap(entry=>entry.observations.map(observation=>[observation.id,observation])));
 assert.equal(observations.size,ruleInventory.entries.length);
 for(const original of ruleInventory.entries){
  const retained=observations.get(original.id);assert.equal(retained.title,original.title);assert.deepEqual(retained.details,original.details);assert.deepEqual(retained.sources,original.sources);
  assert.equal(ruleDetails(original.id).title,original.title,'old source references remain readable');
 }
 for(const entry of business.entries){
  assert.match(entry.title,/。$/);assert.doesNotMatch(entry.title,/^(CP\d|配置定义|参数定义|字段定义)/);assert.ok(entry.details.length>=2);
  for(const paragraph of entry.details){assert.ok(paragraph.length>15);assert.match(paragraph,/。$/);}
  assert.ok(entry.originSummary.length&&entry.sources.length);
 }
 for(const group of listing.groups)assert.equal(group.count,business.entries.filter(entry=>entry.category===group.id).length);
 const labor=business.entries.find(entry=>entry.key==='labor-pool');assert.match(labor.example,/5人/);assert.ok(labor.sourceEntryCount>3);
 const fefo=business.entries.find(entry=>entry.key==='fefo');assert.match(fefo.details.join(''),/质量、可用时间/);
 assert.ok(listRules({q:'CP169'}).items.some(entry=>entry.title.includes('时间原点')));
 assert.ok(listRules({q:'物理人员池'}).items.some(entry=>entry.id===labor.id));
 assert.ok(listRules({q:ruleInventory.entries[0].id}).items.length,'original record IDs remain searchable');
});

test('additional algorithm business summaries are discoverable among the first twenty rules with exact sources',()=>{
 const added=buildBusinessRules(ruleInventory).entries.filter(entry=>entry.key.startsWith('algorithm-'));
 assert.ok(added.length>=6);
 const firstTwenty=new Set(listRules({limit:20}).items.map(entry=>entry.id));
 for(const entry of added){
  assert.ok(firstTwenty.has(entry.id),entry.title+' must be visible in the first twenty');
  assert.equal(entry.category,'strategy');assert.ok(entry.example&&entry.details.length>=2);
  assert.ok(entry.sources.some(source=>/workbook-optimization(?:-search)?\.mjs$/.test(source.path)));
  assert.ok(entry.observations.some(observation=>observation.kind==='logic'));
 }
 const stability=added.find(entry=>entry.key==='algorithm-stability');
 assert.ok(listRules({q:'任务编号'}).items.some(entry=>entry.id===stability.id));
 const onTime=added.find(entry=>entry.key==='algorithm-on-time');assert.match(onTime.details.join(''),/未排也不会/);
});

test('each business entry points to an existing exact source snapshot and a real source line',()=>{
 const files=new Map();
 for(const entry of ruleInventory.entries){
  assert.ok(entry.title&&entry.summary&&entry.details.length&&entry.sources.length,entry.id);
  assert.match(entry.summary,/[\u3400-\u9fff]/);
  for(const source of entry.sources){
   assert.match(source.path,/^(server|src)\//);assert.ok(!source.path.includes('/data/'));
   if(!files.has(source.path)){const raw=fs.readFileSync(new URL('../'+source.path,import.meta.url),'utf8');files.set(source.path,{hash:createHash('sha256').update(raw).digest('hex'),lines:raw.split('\n').length});}
   assert.equal(source.sha256,files.get(source.path).hash,source.path);
   assert.ok(source.line>0&&source.line<=files.get(source.path).lines,source.path);
   assert.ok(source.excerpt);assert.ok(source.url.endsWith('/'+source.path+'#L'+source.line));
   assert.ok(source.url.includes('/blob/'+ruleInventory.snapshot.sha+'/'));
  }
 }
});

test('HTTP search, pagination and detail retrieval are local, read-only and do not query GitHub',async t=>{
 const app=express();app.use('/api/collaboration',createCollaborationRouter({knowledge:new Proxy({}, {get:()=>()=>assert.fail('rules must not call GitHub')})}));
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
 t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
 const base='http://127.0.0.1:'+server.address().port+'/api/collaboration/rules';
 const response=await fetch(base+'?kind=algorithm&limit=2&page=2');assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');
 const page=await response.json();assert.equal(page.total,8);assert.equal(page.items.length,2);assert.equal(page.page,2);
 const detail=await (await fetch(base+'/'+page.items[0].id)).json();assert.ok(detail.details.length);assert.ok(detail.sources[0].excerpt);
 assert.equal((await fetch(base+'?page=-1')).status,422);assert.equal((await fetch(base+'?q[]=x')).status,422);
 assert.equal((await fetch(base+'?category=unknown')).status,422);assert.equal((await fetch(base+'/R-00000000000000')).status,404);
 const allPages=[];for(let n=1;n<=Math.ceil(listRules().snapshot.ruleCount/20);n++)allPages.push(...listRules({page:n,limit:20}).items.map(entry=>entry.id));
 assert.equal(new Set(allPages).size,listRules().snapshot.ruleCount);
 assert.throws(()=>ruleDetails('../auth/members.json'));
});

test('descending rule pages start at the largest sequence without renumbering or sorting only the current page',()=>{
 const first=listRules({order:'desc',limit:3}),second=listRules({order:'desc',limit:3,page:2});
 assert.deepEqual(first.items.map(row=>row.number),[84,83,81]);assert.deepEqual(second.items.map(row=>row.number),[80,79,78]);
 assert.deepEqual(listRules({order:'desc',q:'客户等级',limit:100}).items.map(row=>row.number),
  listRules({q:'客户等级',limit:100}).items.map(row=>row.number).reverse());
 assert.equal(ruleDetails(first.items[0].id).number,84);assert.throws(()=>listRules({order:'random'}),/顺序/);
});
