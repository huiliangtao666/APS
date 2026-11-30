import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {once} from 'node:events';
import {registerWorkbookLibrary,workbookLibrary} from '../server/workbook-library.mjs';
import {createWorkbookRouter} from '../server/workbook-router.mjs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';

const version=(n,fileHash)=>({id:'SYN',name:fileHash+'.xlsx',version:n,fileHash,parameterRevision:0,ref:'v'+n,tables:{},bindings:[]});
test('groups sources by file identity, retaining intermediate versions and every run',()=>{
 const set={id:'SYN',versions:[version(4,'first'),version(10,'second'),version(11,'second'),version(15,'third')]};
 const runs=[{id:'r4',datasetId:'SYN',version:4},{id:'r10',datasetId:'SYN',version:10},{id:'r11',datasetId:'SYN',version:11},{id:'r15',datasetId:'SYN',version:15},{id:'other',datasetId:'OTHER',version:15}];
 const before=JSON.stringify({set,runs}),result=workbookLibrary(set,runs);
 assert.equal(result.latestVersion,15);assert.equal(result.groups.length,3);
 assert.deepEqual(result.groups.map(g=>g.defaultVersion),[4,11,15]);assert.equal(result.defaultVersion,15);
 assert.deepEqual(result.groups.map(g=>g.versions.map(v=>v.version)),[[4],[10,11],[15]]);
 assert.deepEqual(result.groups.map(g=>g.runs.map(r=>r.id)),[['r4'],['r10','r11'],['r15']]);
 assert.equal(JSON.stringify({set,runs}),before);
});

test('working copies retain source defaults across reload; a confirmed new file adds and selects its own group',()=>{
 const set={id:'SYN',versions:[version(4,'first'),version(10,'second'),version(15,'third'),{...version(16,'first'),originVersion:4}]};
 const saved=JSON.stringify(set),runs=[{id:'r4',datasetId:'SYN',version:4},{id:'r16',datasetId:'SYN',version:16}];
 for(const current of [set,JSON.parse(saved)]){
  const library=workbookLibrary(current,runs);assert.equal(library.groups.length,3);assert.equal(library.latestVersion,16);assert.equal(library.defaultVersion,4);
  assert.deepEqual(library.groups.map(g=>g.defaultVersion),[4,10,15]);assert.deepEqual(library.groups[0].versions.map(v=>v.version),[4,16]);assert.deepEqual(library.groups[0].runs.map(r=>r.id),['r4','r16']);
 }
 assert.equal(JSON.stringify(set),saved);
 // Preview alone is not a version. Only the committed entry appears here.
 set.versions.push(version(17,'fourth'));const committed=workbookLibrary(set,runs);
 assert.equal(committed.groups.length,4);assert.equal(committed.defaultVersion,17);assert.deepEqual(committed.groups.map(g=>g.defaultVersion),[4,10,15,17]);
});

test('working copy freezes source configuration, protects history and rejects stale writes',async t=>{
 let state={datasets:[{id:'SYN',versions:[version(4,'first'),version(15,'third')],parameterWorkspaces:{4:{...version(4,'first'),ref:'p4',parameterRevision:2}}}],runs:[{id:'saved',datasetId:'SYN',version:4,resultHash:'original'}],records:[]};
 const snapshots={v4:{...version(4,'first'),tables:{需求:[{数量:1}]}},p4:{...version(4,'first'),parameterRevision:2,tables:{需求:[{数量:7}]}},v15:{...version(15,'third'),tables:{需求:[{数量:15}]}}};
 const before=JSON.stringify(snapshots),history=JSON.stringify(state.datasets[0].versions),runs=JSON.stringify(state.runs);
 let writes=0;const allowed=[];
 const meta=(s,id,v)=>{const set=s.datasets.find(s=>s.id===id),base=v?set?.versions.find(b=>b.version===v):set?.versions.at(-1);return base&&(set.parameterWorkspaces?.[base.version]||base);};
 const summary=d=>{const {tables,bindings,ref,...rest}=d;return rest;};
 const app=express();app.use(express.json());const router=express.Router();
 registerWorkbookLibrary(router,{read:()=>structuredClone(state),readMetadata:()=>structuredClone(state),write:s=>{state=s;writes++;},meta,dataset:(s,id,v)=>snapshots[meta(s,id,v)?.ref],summary,persist:d=>{const ref='copy'+d.version;snapshots[ref]=structuredClone(d);return ref;},tableRefs:()=>({}),audit:(s,_req,action,detail)=>s.records.push({action,...detail}),actorKey:()=> 'SYN-ACTOR',permission:action=>(req,res,next)=>{allowed.push(action);if(req.headers['x-deny'])return res.sendStatus(403);next();},handle:fn=>(req,res,next)=>Promise.resolve(fn(req,res)).catch(next)});
 app.use(router);const server=app.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base='http://127.0.0.1:'+server.address().port;
 const post=body=>fetch(base+'/datasets/SYN/working-copy',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const body={sourceVersion:4,sourceParameterRevision:2,expectedVersion:15,expectedParameterRevision:0};
 assert.equal((await post({...body,sourceParameterRevision:1})).status,409);assert.equal(writes,0);
 assert.equal((await post({...body,expectedParameterRevision:1})).status,409);assert.equal(writes,0);
 const response=await post(body);assert.equal(response.status,200);const created=await response.json();assert.equal(created.version,16);assert.equal(created.originVersion,4);assert.equal(created.parameterRevision,2);
 assert.equal(snapshots.copy16.tables.需求[0].数量,7);assert.equal(snapshots.copy16.checksInvalidated,true);
 assert.equal(JSON.stringify(state.datasets[0].versions.slice(0,2)),history);assert.equal(JSON.stringify(state.runs),runs);
 assert.equal(JSON.stringify(Object.fromEntries(Object.entries(snapshots).filter(([key])=>key!=='copy16'))),before);
 assert.equal((await post(body)).status,409);assert.equal(writes,1);
 assert.equal((await post({sourceVersion:16,sourceParameterRevision:2,expectedVersion:16,expectedParameterRevision:2})).status,200);assert.equal(writes,1);
 const library=await (await fetch(base+'/datasets/SYN/library')).json();assert.equal(library.groups[0].versions.at(-1).originVersion,4);assert.equal(library.groups[0].defaultVersion,4);assert.equal(library.defaultVersion,4);
 const denied=await fetch(base+'/datasets/SYN/working-copy',{method:'POST',headers:{'Content-Type':'application/json','X-Deny':'1'},body:JSON.stringify(body)});assert.equal(denied.status,403);assert.equal(writes,1);assert.ok(allowed.includes('read'));assert.ok(allowed.includes('edit'));
});

test('removed simulator and temporary mapping endpoints are unavailable on the real router',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'aps-library-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const app=express();app.use(express.json());app.use('/workbooks',createWorkbookRouter({dataDir:dir,permission:()=> (_req,_res,next)=>next(),actorKey:()=> 'SYN',requestId:()=> 'SYN'}));
 const server=app.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base='http://127.0.0.1:'+server.address().port+'/workbooks';
 assert.equal((await fetch(base+'/schema')).status,200);
 for(const url of ['/simulation','/simulator','/simulator/template','/simulator/source-copy/SYN'])assert.equal((await fetch(base+url)).status,404,url);
 assert.equal((await fetch(base+'/datasets/SYN/mapping',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,404);
});
