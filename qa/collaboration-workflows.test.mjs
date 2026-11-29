import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import express from 'express';
import {createCollaborationWorkflows,createPlatformTaskReader} from '../server/collaboration-workflows.mjs';
import {createCollaborationState} from '../server/collaboration-state.mjs';

async function fixture(t,{github,platform}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aps-collaboration-http-'));
 const id=randomUUID(),issue={id,number:'APS-SANDBOX',owner:'user',reporter:'isolated',description:'只读复核测试问题',verification:'fixture',revision:1,status:'open'};
 fs.mkdirSync(path.join(dir,'issues',id),{recursive:true});const issuePath=path.join(dir,'issues',id,'record.json');fs.writeFileSync(issuePath,JSON.stringify(issue));
 const original=fs.readFileSync(issuePath,'utf8'),state=createCollaborationState(dir);
 const authorize=(req,_res,next)=>{req.collaborationActor={key:req.get('x-test-user')||'user',member:true,admin:false};next();};
 const app=express();app.use(express.json());app.use(createCollaborationWorkflows({dataDir:dir,state,authorize,github,platform}));
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
 t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));fs.rmSync(dir,{recursive:true,force:true});});
 const api=async(url,body,user='user')=>{const res=await fetch('http://127.0.0.1:'+server.address().port+url,{
  headers:{'content-type':'application/json','x-aps-request':'workbench','x-test-user':user},...(body?{method:'POST',body:JSON.stringify(body)}:{}),
 });return {status:res.status,body:await res.json()};};
 return {dir,id,state,api,original,issuePath};
}
const remote={repository:'huiliangtao666/APS',id:6675407966,number:172,url:'https://github.com/huiliangtao666/APS/issues/172',title:'AI工作台',state:'open'};
function githubFixture(){let state='open',id=remote.id,creates=0,uncertain=false;return {
 capabilities:()=>({sandbox:'example/isolated-aps',canCreate:true}),
 get:async()=>({...remote,id,state}),
 create:async()=>{creates++;if(uncertain)throw Object.assign(Error('回执待核'),{code:'GITHUB_SUBMISSION_UNCERTAIN',status:502});return {...remote,repository:'example/isolated-aps',id:99,number:1};},
 recover:async()=>({...remote,repository:'example/isolated-aps',id:99,number:1}),
 change:(s,i=id)=>{state=s;id=i;},uncertain:()=>{uncertain=true;},count:()=>creates,
 };}
test('link keeps real GitHub identity across reopen, refreshes remote state and leaves original issue untouched',async t=>{
 const github=githubFixture(),f=await fixture(t,{github});
 const link=await f.api('/issues/'+f.id+'/github',{action:'link',number:172});assert.equal(link.status,200);assert.equal(link.body.remote.id,remote.id);
 assert.equal(createCollaborationState(f.dir).link(f.id).remote.number,172);
 github.change('closed');const refreshed=await f.api('/issues/'+f.id+'/github',{action:'refresh'});assert.equal(refreshed.body.remote.state,'closed');
 github.change('open',123);assert.equal((await f.api('/issues/'+f.id+'/github',{action:'refresh'})).status,409);
 assert.equal(fs.readFileSync(f.issuePath,'utf8'),f.original);assert.equal((await f.api('/issues/'+f.id+'/github')).body.localRevision,1);
});
test('sandbox submit needs reviewed revision, is idempotent, and uncertain receipt never retries POST',async t=>{
 const github=githubFixture(),f=await fixture(t,{github}),url='/issues/'+f.id+'/github';
 assert.equal((await f.api(url,{action:'submit',confirmed:true,revision:0})).status,409);assert.equal(github.count(),0);
 assert.equal((await f.api(url,{action:'submit',confirmed:false,revision:1})).status,409);
 const sent=await f.api(url,{action:'submit',confirmed:true,revision:1});assert.equal(sent.status,200);
 assert.equal((await f.api(url,{action:'submit',confirmed:true,revision:1})).body.remote.id,99);assert.equal(github.count(),1);
 const lost=githubFixture();lost.uncertain();const second=await fixture(t,{github:lost}),at='/issues/'+second.id+'/github';
 assert.equal((await second.api(at,{action:'submit',confirmed:true,revision:1})).status,502);
 assert.equal((await second.api(at,{action:'submit',confirmed:true,revision:1})).status,409);assert.equal(lost.count(),1);
 assert.equal(createCollaborationState(second.dir).link(second.id).submission,'uncertain');
 assert.equal((await second.api(at,{action:'recover',number:1})).body.submission,'recovered');assert.equal(lost.count(),1);
});
test('read-only collaborators can see links without write capabilities',async t=>{
 const github=githubFixture(),f=await fixture(t,{github}),url='/issues/'+f.id+'/github';
 const owner=await f.api(url);assert.equal(owner.body.canEdit,true);assert.equal(owner.body.canCreate,true);
 const viewer=await f.api(url,undefined,'other');assert.equal(viewer.status,200);assert.equal(viewer.body.canEdit,false);assert.equal(viewer.body.canCreate,false);
 assert.equal((await f.api(url,{action:'submit',confirmed:true,revision:1},'other')).status,403);assert.equal(github.count(),0);
});
test('platform lookup, original task correlation and PM-reported child evidence drive persisted status',async t=>{
 let root,reads=0;const platform={available:true,read:async id=>{reads++;assert.equal(id,root.id);return structuredClone(root);}};
 const f=await fixture(t,{platform}),id=randomUUID(),body={id,scope:'APS',roles:['APS-PM','APS-Test'],text:'只读复核 7+5'};
 const created=await f.api('/tasks',body);assert.equal(created.body.status,'awaiting_dispatch');assert.equal((await f.api('/tasks',body)).body.id,id);
 root={id:'dlv_'+randomUUID(),sourceWorkspaceId:'APS-Dev',targetWorkspaceId:'APS-PM',body:'[APS-COLLABORATION:'+id+']',status:'waiting'};
 assert.equal((await f.api('/tasks/'+id+'/receipt',{deliveryId:root.id})).body.status,'in_progress');
 root.status='completed';root.result='PM result\n```json\n'+JSON.stringify({schema:'aps-collaboration-result-v1',taskId:id,deliveries:[{id:'dlv_'+randomUUID(),sourceWorkspaceId:'APS-PM',targetWorkspaceId:'APS-Test',status:'completed',result:'12'}]})+'\n```';
 const done=await f.api('/tasks/'+id);assert.equal(done.body.status,'completed');assert.equal(done.body.deliveries.length,2);assert.equal(done.body.deliveries[1].result,'12');assert.equal(done.body.deliveries[1].verifiedBy,'platform_parent_result');assert.equal(createCollaborationState(f.dir).task(id,'user').status,'completed');
 root.body='a different request';assert.equal((await f.api('/tasks/'+id)).status,409);assert.equal(reads,3);
});
test('official platform reader uses the current workspace, keeps credentials server-side and validates result identity',async()=>{
 let mismatched=false;
 const id='dlv_'+randomUUID(),reader=createPlatformTaskReader({PRAETOR_WORKSPACE_ID:'APS-Dev',PRAETOR_TOKEN:'fixture-private',PRAETOR_API_URL:'https://platform.test',PRAETOR_BASE_PATH:'/praetor'},async(url,options)=>{
  assert.equal(url,'https://platform.test/praetor/api/workspaces/APS-Dev/agent-tasks/'+id);assert.equal(options.headers.Authorization,'Bearer fixture-private');assert.equal(options.redirect,'error');
  return Response.json({id,sourceWorkspaceId:mismatched?'another':'APS-Dev',targetWorkspaceId:'APS-PM',status:'waiting'});
 });
 assert.equal((await reader.read(id)).id,id);mismatched=true;await assert.rejects(()=>reader.read(id),{code:'TASK_IDENTITY'});
 await assert.rejects(()=>createPlatformTaskReader({}).read(id),{code:'TASK_READER_UNAVAILABLE'});
});
test('an app without a backend token uses bridge-delivered workspace evidence without pretending to query directly',async t=>{
 const f=await fixture(t,{platform:{available:false,read:()=>assert.fail('no backend credential must be used')}}),id=randomUUID();
 await f.api('/tasks',{id,scope:'APS',roles:['APS-PM','APS-Test'],text:'7+5只读检查'});
 assert.equal((await f.api('/tasks/'+id+'/handoff',{})).body.sendAllowed,true);
 assert.equal((await f.api('/tasks/'+id+'/handoff',{})).body.sendAllowed,false);
 const child={id:'dlv_'+randomUUID(),sourceWorkspaceId:'APS-PM',targetWorkspaceId:'APS-Test',status:'completed',result:'12'};
 const delivery={id:'dlv_'+randomUUID(),sourceWorkspaceId:'APS-Dev',targetWorkspaceId:'APS-PM',body:'[APS-COLLABORATION:'+id+']',status:'completed',result:JSON.stringify({schema:'aps-collaboration-result-v1',taskId:id,deliveries:[child]})};
 const saved=await f.api('/tasks/'+id+'/agent-evidence',{schema:'aps-workspace-task-evidence-v1',delivery});
 assert.equal(saved.body.status,'completed');assert.equal(saved.body.deliveries[0].verifiedBy,'workspace_agent_read');assert.equal(saved.body.deliveries[1].verifiedBy,'workspace_agent_parent_result');
 const reopened=await f.api('/tasks/'+id);assert.equal(reopened.body.deliveries[0].id,delivery.id);
 const cap=await f.api('/workflow-capabilities');assert.equal(cap.body.builder.workspaceAgentRead,true);assert.equal(cap.body.builder.platformRead,false);
});
