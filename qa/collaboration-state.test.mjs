import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {createCollaborationState} from '../server/collaboration-state.mjs';
import {createCollaborationGitHub} from '../server/collaboration-github.mjs';
function fixture(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aps-collaboration-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return {dir,state:createCollaborationState(dir)};}
test('a persisted user request is idempotent, keeps its actor and requires the APS coordinator',t=>{
 const {state,dir}=fixture(t),body={id:randomUUID(),scope:'APS',text:'只读复核 7+5',roles:['APS-PM','APS-Test']};
 const task=state.createTask(body,'user');assert.equal(task.status,'awaiting_dispatch');assert.deepEqual(state.createTask(body,'user'),task);
 assert.throws(()=>state.createTask({...body,text:'another'},'user'),{code:'TASK_CONFLICT'});
 assert.throws(()=>state.createTask({...body,id:randomUUID(),roles:['APS-Dev','APS-Test']},'user'),{code:'TASK_SCOPE'});
 assert.throws(()=>state.createTask({...body,id:randomUUID(),roles:['APS-PM','external']},'user'),{code:'TASK_SCOPE'});
 assert.equal(createCollaborationState(dir).task(task.id,'user').text,task.text);assert.equal(state.tasks('other').length,0);
 assert.equal(state.handoff(task.id,'user').sendAllowed,true);assert.equal(createCollaborationState(dir).handoff(task.id,'user').sendAllowed,false);
});
test('two real role receipts are required; a completed parent cannot fabricate child completion',t=>{
 const {state}=fixture(t),task=state.createTask({id:randomUUID(),scope:'APS',text:'只读核对',roles:['APS-PM','APS-Test']},'user');
 const parent={id:'dlv_'+randomUUID(),sourceWorkspaceId:'APS-Dev',targetWorkspaceId:'APS-PM',status:'waiting'};
 assert.equal(state.recordDelivery(task.id,'user',parent).status,'in_progress');
 assert.equal(state.recordDelivery(task.id,'user',{...parent,status:'completed',result:'协调已完成'}).status,'in_progress');
 const child={id:'dlv_'+randomUUID(),sourceWorkspaceId:'APS-PM',targetWorkspaceId:'APS-Test',status:'completed',result:'12'};
 const complete=state.recordDelivery(task.id,'user',child,'platform_parent_result');assert.equal(complete.status,'completed');assert.equal(complete.deliveries[1].verifiedBy,'platform_parent_result');
 assert.equal(state.recordDelivery(task.id,'user',{...child,status:'waiting'}).status,'completed');
 assert.throws(()=>state.recordDelivery(task.id,'user',{...child,targetWorkspaceId:'outside'}),{code:'DELIVERY_INVALID'});
});
test('GitHub stable identity and sandbox write scope are enforced by the adapter',async()=>{
 const calls=[],issue={id:123,node_id:'I_123',number:7,title:'fixture',state:'open',html_url:'https://github.com/sandbox/aps-test/issues/7'};
 const api=createCollaborationGitHub({env:{GITHUB_TOKEN:'private',APS_COLLABORATION_GITHUB_SANDBOX:'sandbox/aps-test'},fetcher:async(url,options)=>{calls.push({url,options});return Response.json(issue);}});
 const created=await api.create({localId:randomUUID(),title:'sample',body:'isolated fixture'});assert.equal(created.id,123);assert.equal(created.number,7);assert.equal(calls[0].options.method,'POST');assert.ok(calls[0].options.body.includes('aps-local-issue:'));
 const production=createCollaborationGitHub({env:{GITHUB_TOKEN:'private',APS_COLLABORATION_GITHUB_SANDBOX:'huiliangtao666/APS'},fetcher:()=>assert.fail('production write must never be sent')});
 await assert.rejects(()=>production.create({title:'no',body:'no'}),{code:'GITHUB_SANDBOX_REQUIRED'});
 assert.equal(production.capabilities().canCreate,false);
 const unavailable=createCollaborationGitHub({env:{GITHUB_TOKEN:'private',APS_COLLABORATION_GITHUB_SANDBOX:'sandbox/aps-test'},fetcher:async()=>{throw Error('network');}});
 await assert.rejects(()=>unavailable.create({title:'sample',body:'isolated',localId:randomUUID()}),{code:'GITHUB_SUBMISSION_UNCERTAIN'});
});
