import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import express from 'express';
import {ruleInventory} from '../server/rules-inventory.generated.mjs';
import {listRules,ruleDetails} from '../server/rules-knowledge.mjs';
import {createCollaborationRouter} from '../server/collaboration-routes.mjs';

test('inventory retains algorithms, parameter catalog, boundaries, original configurations and module-specific checks',()=>{
 const listing=listRules();assert.ok(listing.snapshot.ruleCount>2000);assert.equal(listing.items.length,60);
 assert.equal(ruleInventory.entries.length,listing.snapshot.ruleCount);
 assert.equal(new Set(ruleInventory.entries.map(entry=>entry.id)).size,ruleInventory.entries.length);
 assert.equal(ruleInventory.snapshot.kindCounts.parameter,181);assert.equal(ruleInventory.snapshot.kindCounts.algorithm,8);
 assert.ok(listRules({q:'CP-SAT',kind:'algorithm'}).items.length);
 assert.ok(ruleInventory.entries.some(entry=>entry.kind==='catalog'&&entry.details.some(line=>line.includes('未标注支持'))));
 assert.ok(ruleInventory.entries.some(entry=>entry.kind==='boundary'&&entry.details.includes('代码中候选标记：候选定义')));
 assert.ok(ruleInventory.entries.some(entry=>entry.kind==='configuration'));
 assert.ok(listRules({q:'1000'}).items.length);assert.ok(listRules({q:'FEFO'}).items.length);
 assert.ok(listRules({q:'CP169'}).items.some(entry=>entry.kind==='parameter'));
 for(const group of listing.groups)assert.equal(group.count,ruleInventory.entries.filter(entry=>entry.category===group.id).length);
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
 const allPages=[];for(let n=1;n<=Math.ceil(ruleInventory.entries.length/100);n++)allPages.push(...listRules({page:n,limit:100}).items.map(entry=>entry.id));
 assert.equal(new Set(allPages).size,ruleInventory.entries.length);
 assert.throws(()=>ruleDetails('../auth/members.json'));
});
