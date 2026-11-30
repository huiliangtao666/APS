// Private synthetic store, real normal scheduling router and actual Worker.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {gzipSync} from 'node:zlib';
import {Worker} from 'node:worker_threads';
import assert from 'node:assert/strict';
import express from 'express';
import {createWorkbookRouter} from '../server/workbook-router.mjs';
import {dayFixture,daySelection} from './urgent-day-fixture.mjs';
import {hash} from '../server/workbook-model.mjs';
import {workbookView} from '../src/lib/workbook-view.mjs';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aps-workflow-')),owned=new Set(),receipts=[];
let server,origin,starts=0;
const fixture=dayFixture(),store=path.join(dir,'workbooks');fs.mkdirSync(store);
const input=path.join(store,'fixture.json.gz'),stateFile=path.join(store,'state.json');
function save(d){fs.writeFileSync(input,gzipSync(JSON.stringify(d)));}
save(fixture);fs.writeFileSync(stateFile,JSON.stringify({datasets:[{id:fixture.id,name:fixture.name,versions:[{version:1,ref:'fixture.json.gz'}]}],previews:[],records:[],runs:[]}));
async function listen(){const app=express();app.use(express.json());app.use('/api/workbooks',createWorkbookRouter({dataDir:dir,permission:()=>((_req,_res,next)=>next()),actorKey:()=> 'private-workflow-test',requestId:()=> 'workflow-test',workerFactory:data=>{starts++;const w=new Worker(new URL('../server/calculation-worker.mjs',import.meta.url),{workerData:data});owned.add(w);w.once('exit',()=>owned.delete(w));return w;}}));server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));origin='http://127.0.0.1:'+server.address().port+'/api/workbooks';}
async function call(url,body,status=200){const r=await fetch(origin+url,{method:body?'POST':'GET',headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});const raw=await r.text();receipts.push({url,status:r.status});assert.equal(r.status,status,raw);return r.headers.get('content-type')?.includes('application/json')?JSON.parse(raw):raw;}
async function close(){await new Promise(r=>server.close(r));server=undefined;}
try{
 await listen();const base='/datasets/'+fixture.id;
 const before=fs.readFileSync(stateFile),inputBefore=fs.readFileSync(input);
 const source=await call(base+'/scheduling-tasks?version=1&parameterRevision=0&scope=dataset&startDay=1');
 assert.equal(source.total,3);assert.equal(source.rows.length,3);assert.equal(source.timeUnit,'day');
 const taskList=await call(base+'/scheduling-tasks?version=1&parameterRevision=0&scope=dataset&startDay=1&view=workbench');
 assert.equal(taskList.fingerprint,source.fingerprint);assert.deepEqual(taskList.rows.map(r=>r['需求编号']),source.rows.map(r=>r['需求编号']));
 const workbench=await call(base+'/workbench');assert.equal(workbench.detail.version,1);assert.equal(workbench.library.datasetId,fixture.id);
 await call(base+'/scheduling-tasks?version=2&parameterRevision=0&startDay=1',undefined,409);
 await call(base+'/scheduling-tasks?version=1&parameterRevision=1&startDay=1',undefined,409);
 assert.deepEqual(fs.readFileSync(stateFile),before);assert.deepEqual(fs.readFileSync(input),inputBefore);
 const body={version:1,expectedParameterRevision:0,parameterScope:'dataset',selection:{...daySelection,demandIds:['N1','N2']},solver:'basic'};
 await call(base+'/readiness',{...body,expectedParameterRevision:1},409);
 let check=await call(base+'/readiness',body);assert.equal(check.ready,true,JSON.stringify(check));
 await call(base+'/run',{...body,currentVersion:true,readinessToken:'obsolete'},409);
 fixture.parameterRevision=1;save(fixture);
 await call(base+'/run',{...body,currentVersion:true,readinessToken:check.token},409);
 assert.equal(starts,0,'rejected requests must not create workers');delete fixture.parameterRevision;save(fixture);
 check=await call(base+'/readiness',body);assert.equal(check.ready,true);
 const created=await call(base+'/run',{...body,currentVersion:true,readinessToken:check.token},202);
 let run,deadline=Date.now()+45000;
 do{run=await call('/runs/'+created.id);if(!['queued','running'].includes(run.status))break;await new Promise(r=>setTimeout(r,100));}while(Date.now()<deadline);
 assert.ok(['completed','partial'].includes(run.status),JSON.stringify(run));assert.equal(run.result.verification.status,'pass');
 assert.deepEqual(run.selection.demandIds,['N1','N2']);assert.deepEqual(run.result.demandResults.map(r=>r.id).sort(),['N1','N2']);
 assert.equal(run.provenance.timeUnit,'day');assert.equal(run.solver.actual,'basic');assert.equal(starts,1);
 assert.equal(workbookView(run).runRef.runId,run.id);
 const display=await call('/runs/'+run.id+'?view=workbench');
 assert.equal(display.resultHash,run.resultHash);assert.deepEqual(display.result.tasks,run.result.tasks);
 assert.equal(display.result.occupations,undefined);assert.equal(workbookView(display).runRef.runId,run.id);
 const ref={datasetId:run.datasetId,version:run.version,runId:run.id};
 const context=await call('/equipment/context?request='+encodeURIComponent(JSON.stringify(ref)));
 for(const view of ['E1','E2','E3','E4','E5','E6']){
  const page=await call('/equipment/query?request='+encodeURIComponent(JSON.stringify({identity:context.identity,view,pageSize:100,offset:0})));
  assert.ok(Array.isArray(page.records));assert.equal(page.identity.runId,run.id);assert.ok(page.queryFingerprint);
 }
 const frozen=await call('/runs/'+run.id+'/inputs');assert.equal(hash(frozen.input),run.inputHash);
 const csv=await call('/runs/'+run.id+'/export');assert.match(csv,/N1/);assert.match(csv,/N2/);
 assert.equal((await call('/runs/'+run.id+'/verify',{})).status,'pass');
 await close();await listen();const reopened=await call('/runs/'+run.id);assert.equal(reopened.inputHash,run.inputHash);assert.deepEqual(reopened.selection,run.selection);
 if(process.env.APS_WORKFLOW_BROWSER_FIXTURE==='1')console.log('WORKFLOW_BROWSER_FIXTURE_GZIP='+gzipSync(JSON.stringify({run:reopened,source})).toString('base64'));
 console.log(JSON.stringify({result:'PASS',scope:'normal scheduling: task source → readiness → actual basic Worker → frozen result/reopen/export',workerStarts:starts,requests:receipts}));
}finally{for(const w of owned)await w.terminate();if(server)await close();fs.rmSync(dir,{recursive:true,force:true});}
