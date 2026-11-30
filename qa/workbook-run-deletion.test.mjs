import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {once} from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {gzipSync} from 'node:zlib';
import {createWorkbookRouter} from '../server/workbook-router.mjs';
import {hash} from '../server/workbook-model.mjs';

async function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aps-delete-')),root=path.join(dir,'workbooks');fs.mkdirSync(root);
 const input={id:'SYN',version:4,fileHash:'FILE',name:'SYN.xlsx',tables:{},bindings:[]};
 fs.writeFileSync(path.join(root,'input.json.gz'),gzipSync(JSON.stringify(input)));
 const run=(id,status='failed')=>({id,datasetId:'SYN',version:4,status,inputRef:'input.json.gz',inputHash:hash(input),result:null,resultHash:null});
 const state={datasets:[{id:'SYN',versions:[{...input,ref:'input.json.gz',classification:[],readiness:{ready:false,issues:[]}}]}],runs:[run('TARGET'),run('OTHER'),run('ACTIVE','running')],records:[],urgentPlans:[{id:'PLAN',baseRunId:'TARGET'}]};
 const file=path.join(root,'state.json');fs.writeFileSync(file,JSON.stringify(state));
 const app=express();app.use(express.json());const options={dataDir:dir,permission:action=>(req,res,next)=>req.headers['x-deny']&&action==='edit'?res.sendStatus(403):next(),actorKey:()=> 'SYN-ACTOR',requestId:()=> 'SYN-REQUEST'};
 app.use('/workbooks',createWorkbookRouter(options));const server=app.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(async()=>{await new Promise(resolve=>server.close(resolve));fs.rmSync(dir,{recursive:true,force:true});});
 const base='http://127.0.0.1:'+server.address().port+'/workbooks';
 const body={datasetId:'SYN',version:4,expectedInputHash:hash(input),expectedResultHash:null,reason:'SYN delete confirmation'};
 const post=(id,b=body,headers={})=>fetch(base+'/runs/'+id+'/delete',{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(b)});
 return {base,post,body,file,root,options,state:()=>JSON.parse(fs.readFileSync(file)),initial:state};
}
test('confirmed deletion hides only the chosen run, preserves datasets/frozen sources and survives reopen',async t=>{
 const f=await fixture(t),datasets=JSON.stringify(f.initial.datasets),bytes=fs.readFileSync(path.join(f.root,'input.json.gz'));
 const response=await f.post('TARGET');assert.equal(response.status,200);assert.equal((await response.json()).deleted,true);
 const state=f.state();assert.equal(JSON.stringify(state.datasets),datasets);assert.deepEqual(fs.readFileSync(path.join(f.root,'input.json.gz')),bytes);assert.deepEqual(state.urgentPlans,f.initial.urgentPlans);
 assert.ok(state.runs.find(r=>r.id==='TARGET').deletedAt);assert.ok(!state.runs.find(r=>r.id==='OTHER').deletedAt);assert.equal(state.records.filter(r=>r.action==='workbook_run_deleted').length,1);
 const list=await (await fetch(f.base+'/runs?summary=1')).json();assert.ok(!list.some(r=>r.id==='TARGET'));assert.ok(list.some(r=>r.id==='OTHER'));
 const library=await (await fetch(f.base+'/datasets/SYN/library')).json();assert.deepEqual(library.groups[0].runs.map(r=>r.id).sort(),['ACTIVE','OTHER']);
 for(const route of ['/runs/TARGET','/runs/TARGET/inputs','/runs/TARGET/export','/runs/TARGET/solver-export'])assert.equal((await fetch(f.base+route)).status,410,route);
 for(const prefix of ['/query-reports/context','/mps-report/context']){const res=await fetch(f.base+prefix+'?request='+encodeURIComponent(JSON.stringify({datasetId:'SYN',version:4,runId:'TARGET'})));assert.ok(res.status>=400);}assert.equal((await fetch(f.base+'/runs/OTHER/solver-comparison?other=TARGET')).status,404);assert.equal((await f.post('TARGET')).status,200);assert.equal(f.state().records.filter(r=>r.action==='workbook_run_deleted').length,1);
 createWorkbookRouter(f.options);assert.ok(f.state().runs.find(r=>r.id==='TARGET').deletedAt);assert.equal(JSON.stringify(f.state().datasets),datasets);
});
test('permission denial and changed frozen identity cannot delete; an active run cannot delete',async t=>{
 const f=await fixture(t),before=fs.readFileSync(f.file);
 assert.equal((await f.post('TARGET',f.body,{'X-Deny':'1'})).status,403);assert.deepEqual(fs.readFileSync(f.file),before);
 for(const change of [{datasetId:'OTHER'},{version:5},{expectedInputHash:'wrong'},{expectedResultHash:'changed'}]){assert.equal((await f.post('TARGET',{...f.body,...change})).status,409);assert.deepEqual(fs.readFileSync(f.file),before);}
 // Startup recovery marks interrupted jobs failed; emulate a genuinely live job afterwards.
 const state=f.state();state.runs.find(r=>r.id==='ACTIVE').status='running';fs.writeFileSync(f.file,JSON.stringify(state));const live=fs.readFileSync(f.file);
 assert.equal((await f.post('ACTIVE')).status,409);assert.deepEqual(fs.readFileSync(f.file),live);
 assert.equal((await f.post('UNKNOWN')).status,404);
});
