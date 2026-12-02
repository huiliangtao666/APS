import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import express from 'express';
import {openStore} from '../server/auth/store.mjs';
import {createAccessPolicy,createUserPermissions,createWorkspaceDirectory} from '../server/user-permissions.mjs';
import {createRulesLibrary} from '../server/rules-library.mjs';
import {createRuleReviews} from '../server/rule-reviews.mjs';
import {createWorkbookAssistant} from '../server/workbook-assistant.mjs';
import {createWorkbookRouter} from '../server/workbook-router.mjs';
import {createCollaborationWorkflows} from '../server/collaboration-workflows.mjs';
import {dayBaseline,daySelection} from './urgent-day-fixture.mjs';
import {hash} from '../server/workbook-model.mjs';

const operator='issuer#operator',ordinary='issuer#ordinary',legacy='issuer#legacy';
function fixture(t){
 const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'aps-operations-review-'));t.after(()=>fs.rmSync(dataDir,{recursive:true,force:true}));
 const members=openStore(dataDir);members.initFirstAdmin(operator);members.ensureWorkspaceMember(ordinary,'Ordinary');members.ensureWorkspaceMember(legacy,'Legacy');members.setRole(legacy,'admin','deployment:workspace-admins');
 const policy=createAccessPolicy({dataDir,members}),library=createRulesLibrary({dataDir}),events=[],jobs=path.join(dataDir,'aps-assistant');fs.mkdirSync(jobs);
 const read=id=>{try{return JSON.parse(fs.readFileSync(path.join(jobs,id+'.json'),'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}};
 const save=job=>{const value={...job,updatedAt:new Date().toISOString()};fs.writeFileSync(path.join(jobs,job.id+'.json'),JSON.stringify(value));events.push(value);return value;};
 const reviews=()=>createRuleReviews({dataDir,rulesLibrary:library,canOperate:policy.canOperate,read,save,readJobs:()=>fs.readdirSync(jobs).filter(file=>file.endsWith('.json')).map(file=>read(file.slice(0,-5))),sessionFor:(actor,proposal)=>({id:'own-session-'+actor+'-'+proposal.identity.datasetId})});
 const proposal=(suffix='甲',action='create',rule)=>{const current=library.snapshot(),ruleChanges=library.normalizeChanges([{action,...(rule?{ruleId:rule.id}:{}),title:'测试班次'+suffix+'优先安排同品需求。',description:['仅在指定测试班次内先尝试同品需求，仍满足物料和资源约束。'],examples:['甲、乙需求同品且资源充足时，可以先尝试相邻安排。'],scope:'隔离验证班次'+suffix,rationale:'用于验证运营审核。',impact:'仅改变隔离测试班次的取舍。',acceptance:['核对物料与资源约束仍然满足。'],conflictsWith:[]}],current.revision);
  return save({id:randomUUID(),actor:ordinary,workspaceId:'APS-Test',sessionId:'original-user-session',mode:'rule',status:'completed',text:'请讨论规则'+suffix,identity:{datasetId:'D',version:1,runId:'R'},createdAt:new Date().toISOString(),reply:{state:'proposal',summary:'形成规则建议。',findings:[],recommendations:[],rulesRevision:current.revision,ruleChanges},ruleReview:{status:'pending'}});};
 return {dataDir,members,policy,library,reviews,read,save,events,proposal};
}
test('only the initialized administrator migrates to operations; ordinary and historical workspace admins default to ordinary',t=>{
 const f=fixture(t);assert.equal(f.policy.role(operator),'operator');assert.equal(f.policy.role(ordinary),'user');assert.equal(f.policy.role(legacy),'user');
 assert.throws(()=>f.policy.setRole(ordinary,ordinary,'operator',[operator,ordinary]),error=>error.status===403);
 assert.throws(()=>f.policy.setRole(operator,operator,'user',[operator,ordinary]),/至少保留/);
 f.policy.setRole(operator,ordinary,'operator',[operator,ordinary]);f.policy.setRole(operator,operator,'user',[operator,ordinary]);
 assert.equal(createAccessPolicy({dataDir:f.dataDir,members:f.members}).role(operator),'user');
 assert.equal(f.members.member(ordinary).role,'member','app permissions do not mint platform/business admins');
 assert.throws(()=>f.policy.setRole(ordinary,'issuer#outsider','operator',[operator,ordinary]),/当前工作区/);
 assert.throws(()=>f.policy.setRole(ordinary,operator,'admin',[operator,ordinary]),/普通用户或运营用户/);
});
test('workspace directory uses the own-workspace read connection and deduplicates owners and members',async()=>{
 const calls=[],env={PRAETOR_API_URL:'https://platform.test',PRAETOR_BASE_PATH:'/praetor',APS_DIALOG_RETURN_WORKSPACE_ID:'APS-Test',APS_DIRECTORY_API_KEY:'fixture-read-key'};
 const read=createWorkspaceDirectory({env,fetcher:async(url,options)=>{calls.push({url,options});return Response.json({owner:{userId:'owner'},owners:[{userId:'owner'}],members:[{userId:'ordinary',name:'User'}]});}});
 assert.deepEqual((await read()).map(row=>row.userId),['owner','ordinary']);await read();assert.equal(calls.length,1);await read(true);assert.equal(calls.length,2);
 assert.equal(calls[0].url,'https://platform.test/praetor/api/workspaces/APS-Test/members');assert.equal(calls[0].options.headers.Authorization,'Bearer fixture-read-key');
});
test('operations approval creates the reviewer own assistant record and updates the original submitter, persistently and idempotently',t=>{
 const f=fixture(t),source=f.proposal(),before=f.library.listRules().total;
 assert.throws(()=>f.reviews().listing(ordinary),error=>error.status===403);
 assert.throws(()=>f.reviews().decide(legacy,{ids:[source.id],decision:'approve',requestId:randomUUID()}),error=>error.status===403);
 const request={ids:[source.id],decision:'approve',requestId:randomUUID(),versions:{[source.id]:source.updatedAt}},reply=f.reviews().decide(operator,request);
 assert.equal(reply.results[0].success,true);assert.equal(f.library.listRules().total,before+1);
 const updated=f.read(source.id),own=f.read(updated.ruleReview.reviewJobId);
 assert.equal(updated.actor,ordinary);assert.equal(updated.sessionId,source.sessionId);assert.equal(updated.ruleReview.status,'approved');assert.equal(updated.reply.ruleLibrary.affectedRules[0].number,85);
 assert.equal(own.actor,operator);assert.equal(own.sessionId,'own-session-'+operator+'-D');assert.equal(own.reply.state,'applied');
 assert.ok(f.events.some(event=>event.actor===ordinary&&event.ruleReview.status==='approved'));
 assert.equal(f.reviews().decide(operator,request).results[0].success,true);assert.equal(f.library.listRules().total,before+1);
 assert.equal(f.reviews().listing(operator).items.length,0);
 assert.equal(f.reviews().decide(operator,{ids:[source.id],decision:'cancel',requestId:randomUUID()}).results[0].success,false);
});
test('batch review handles independent proposals together, detects conflicts, and cancellation never writes rules',t=>{
 const f=fixture(t),a=f.proposal('甲'),b=f.proposal('乙');
 const results=f.reviews().decide(operator,{ids:[a.id,b.id],decision:'approve',requestId:randomUUID()}).results;assert.ok(results.every(result=>result.success));
 const original=f.library.snapshot().rules[0],c=f.proposal('丙','revise',original),d=f.proposal('丁','revise',original);
 const conflict=f.reviews().decide(operator,{ids:[c.id,d.id],decision:'approve',requestId:randomUUID()}).results;
 assert.equal(conflict[0].success,true);assert.equal(conflict[1].code,'RULE_REVIEW_STALE');assert.equal(f.read(d.id).ruleReview.status,'pending');
 const revision=f.library.snapshot().revision;
 assert.equal(f.reviews().decide(operator,{ids:[d.id],decision:'cancel',requestId:randomUUID()}).results[0].success,true);
 assert.equal(f.library.snapshot().revision,revision);assert.equal(f.read(d.id).ruleReview.status,'cancelled');
});
test('role removal, proposal changes and invalid requests fail closed without modifying the knowledge library',t=>{
 const f=fixture(t),source=f.proposal(),revision=f.library.snapshot().revision;
 assert.equal(f.reviews().decide(operator,{ids:[source.id],decision:'approve',requestId:randomUUID(),versions:{[source.id]:'old'}}).results[0].code,'RULE_REVIEW_CHANGED');
 assert.equal(f.library.snapshot().revision,revision);
 assert.throws(()=>f.reviews().decide(operator,{ids:[source.id,source.id],decision:'approve',requestId:randomUUID()}),/请选择/);
 f.policy.setRole(operator,ordinary,'operator',[operator,ordinary]);f.policy.setRole(ordinary,operator,'user',[operator,ordinary]);
 assert.throws(()=>f.reviews().decide(operator,{ids:[source.id],decision:'approve',requestId:randomUUID()}),error=>error.status===403);
});

async function httpFixture(t){
 const f=fixture(t),app=express();app.use(express.json());
 const authorize=(req,res,next)=>{const actor=req.get('x-test-user');if(![operator,ordinary,legacy].includes(actor))return res.sendStatus(401);req.apsAssistant={actor,name:actor.split('#').at(-1),role:f.policy.canOperate(actor)?'admin':'planner'};next();};
 const permissions=createUserPermissions({dataDir:f.dataDir,members:f.members,env:{PRAETOR_APP_CONTEXT_ISSUER:'issuer',PRAETOR_WORKSPACE_ID:'APS-Test'},authorize,directory:async()=>[{userId:'operator'},{userId:'ordinary'},{userId:'legacy'},{userId:'new.user'}]});
 app.use('/user-permissions',permissions.router);
 const {d,result}=dayBaseline(),runId=randomUUID(),db=path.join(f.dataDir,'workbooks');fs.mkdirSync(db);fs.writeFileSync(path.join(db,'input.gz'),gzipSync(JSON.stringify(d)));
 fs.writeFileSync(path.join(db,'state.json'),JSON.stringify({datasets:[{id:d.id,versions:[{id:d.id,version:d.version,ref:'input.gz'}]}],previews:[],records:[],runs:[{id:runId,datasetId:d.id,version:d.version,inputRef:'input.gz',inputHash:hash(d),resultHash:hash(result),status:result.status,selection:daySelection,result}]}));
 const assistant=createWorkbookAssistant({dataDir:f.dataDir,workspaceRoot:f.dataDir,permissions,authorize:permissions.principal,env:{PRAETOR_API_URL:'https://platform.test',PRAETOR_WORKSPACE_ID:'APS-Test',APS_DIALOG_WORKSPACE_ID:'APS-Test',APS_DIALOG_RETURN_WORKSPACE_ID:'APS-Test',APS_DIALOG_API_KEY:'fixture'},fetchRun:async()=>Response.json({id:'dlv_fixture'},{status:201})});
 app.use('/workbooks',createWorkbookRouter({dataDir:f.dataDir,workbookAssistant:assistant,permission:()=> (_req,_res,next)=>next(),actorKey:req=>req.apsAssistant?.actor||ordinary,requestId:()=>randomUUID()}));
 app.use('/collaboration',createCollaborationWorkflows({dataDir:f.dataDir,permissions}));
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
 const base='http://127.0.0.1:'+server.address().port;
 const call=(url,actor=ordinary,body,headers={})=>fetch(base+url,{headers:{'x-test-user':actor,...(body?{'content-type':'application/json'}:{}),...headers},...(body?{method:'POST',body:JSON.stringify(body)}:{})});
 const identity=(await (await call('/workbooks/equipment/context?request='+encodeURIComponent(JSON.stringify({datasetId:d.id,version:d.version,runId})))).json()).identity;
 return {...f,call,identity,permissions};
}

test('HTTP permissions list the workspace, deny forged role writes and separate ordinary planning from rule/code execution',async t=>{
 const f=await httpFixture(t),{call,identity}=f;
 const roster=await (await call('/user-permissions/members',operator)).json();assert.equal(roster.source,'workspace');assert.equal(roster.items.length,4);assert.equal(roster.items.find(item=>item.userId==='legacy').role,'user');
 assert.equal((await call('/user-permissions/members/role',ordinary,{userId:'ordinary',role:'operator'})).status,403);
 assert.equal((await call('/user-permissions/members/role',operator,{userId:'new.user',role:'operator'},{'sec-fetch-site':'cross-site'})).status,403);
 const history='/workbooks/assistant/history?identity='+encodeURIComponent(JSON.stringify(identity));
 const rights=await (await call(history)).json();assert.equal(rights.canPlan,true);assert.equal(rights.canApply,false);
 assert.equal((await call('/workbooks/assistant/turns',ordinary,{id:randomUUID(),identity,mode:'apply',proposalId:randomUUID()})).status,403);
 const plan=await call('/workbooks/assistant/turns',ordinary,{id:randomUUID(),identity,mode:'plan',text:'请分析如何尽量多排几个需求。'});assert.equal(plan.status,202);
 const caps=await (await call('/collaboration/workflow-capabilities')).json();assert.equal(caps.builder.canModifyCode,false);
 assert.equal((await call('/collaboration/tasks',ordinary,{id:randomUUID(),text:'请修改代码。',role:'APS-Test'})).status,403);
 assert.equal((await call('/workbooks/assistant/rule-reviews')).status,403);
 const userConversations=await (await call('/workbooks/assistant/conversations')).json();assert.equal(userConversations.scope,'own');assert.equal(userConversations.canReviewRules,false);
 assert.equal((await call('/user-permissions/members/role',operator,{userId:'new.user',role:'operator'})).status,200);assert.equal(f.permissions.role('issuer#new.user'),'operator');
});

test('review route updates both real assistant histories and ignores natural-language rule approval from ordinary users',async t=>{
 const f=await httpFixture(t),source=f.proposal();source.identity=f.identity;source.workspaceId='APS-Test';delete source.sessionId;Object.assign(source,f.save(source));
 const natural=await f.call('/workbooks/assistant/turns',ordinary,{id:randomUUID(),identity:f.identity,mode:'rule',text:'确认，执行吧'});assert.equal(natural.status,403);assert.equal((await natural.json()).error,'OPERATIONS_REQUIRED');
 const queued=await (await f.call('/workbooks/assistant/rule-reviews',operator)).json();assert.equal(queued.items.length,1);
 const response=await f.call('/workbooks/assistant/rule-reviews/decide',operator,{ids:[source.id],decision:'approve',requestId:randomUUID(),versions:{[source.id]:source.updatedAt}});assert.equal(response.status,200);const result=await response.json();assert.equal(result.results[0].success,true);
 const history=await (await f.call('/workbooks/assistant/history?identity='+encodeURIComponent(JSON.stringify(f.identity)))).json();const original=history.turns.find(turn=>turn.id===source.id);assert.equal(original.ruleReview.status,'approved');assert.ok(original.reply.ruleLibrary);
 const operatorChat=await (await f.call('/workbooks/assistant/conversations/'+result.results[0].sessionId,operator)).json();assert.equal(operatorChat.account.username,'operator');assert.ok(operatorChat.turns.some(turn=>turn.reply?.ruleLibrary));
 assert.equal((await f.call('/workbooks/assistant/conversations/'+result.results[0].sessionId)).status,404,'ordinary users cannot read the operator review conversation');
});

test('verified roster fallback stays workspace-bound and never promotes newly synchronized members',async t=>{
 const f=fixture(t),file=path.join(f.dataDir,'auth','workspace-members.json');
 const snapshot={version:1,workspaceId:'APS-Test',source:'praetor.workspace-members',syncedAt:'2026-12-02T00:00:00Z',members:[{userId:'operator'},{userId:'new.user',name:'New User'}]};fs.writeFileSync(file,JSON.stringify(snapshot));
 const read=createWorkspaceDirectory({dataDir:f.dataDir,env:{APS_DIALOG_RETURN_WORKSPACE_ID:'APS-Test'}});
 const rows=await read(true);assert.equal(rows.source,'verified-snapshot');assert.equal(rows[1].userId,'new.user');
 f.members.ensureWorkspaceMember('issuer#new.user','New User');assert.equal(f.policy.role('issuer#new.user'),'user');
 fs.writeFileSync(file,JSON.stringify({...snapshot,workspaceId:'OTHER'}));await assert.rejects(read(true),/工作区名单/);
 fs.writeFileSync(file,'{');await assert.rejects(read(true),/工作区名单/);
});

test('a committed review receipt survives interrupted notification and restores the original user result after restart',t=>{
 const f=fixture(t),source=f.proposal(),before=f.library.listRules().total;let interrupt=true;
 const review=createRuleReviews({dataDir:f.dataDir,rulesLibrary:f.library,canOperate:f.policy.canOperate,read:f.read,
  readJobs:()=>fs.readdirSync(path.join(f.dataDir,'aps-assistant')).filter(name=>name.endsWith('.json')).map(name=>f.read(name.slice(0,-5))),
  save:job=>{if(interrupt&&job.id===source.id&&job.ruleReview?.status==='approved'){interrupt=false;throw Error('模拟结果通知中断。');}return f.save(job);},sessionFor:()=>({id:'operator-session'})});
 const response=review.decide(operator,{ids:[source.id],decision:'approve',requestId:randomUUID()});assert.equal(response.results[0].success,false);assert.equal(f.library.listRules().total,before+1);
 assert.equal(f.read(source.id).ruleReview.status,'pending');
 const restarted=f.reviews();restarted.recover();assert.equal(f.read(source.id).ruleReview.status,'approved');assert.ok(f.read(source.id).reply.ruleLibrary);assert.equal(f.library.listRules().total,before+1);
 restarted.recover();assert.equal(f.library.listRules().total,before+1);
});

test('review recovery tolerates a fresh preview with no assistant history directory',t=>{
 const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'aps-empty-review-'));t.after(()=>fs.rmSync(dataDir,{recursive:true,force:true}));
 const members=openStore(dataDir);members.initFirstAdmin(operator);const permissions=createUserPermissions({dataDir,members,env:{},authorize:(_req,_res,next)=>next()});
 const assistant=createWorkbookAssistant({dataDir,env:{},permissions});
 assert.doesNotThrow(()=>assistant.register(express.Router(),{readMetadata:()=>({datasets:[],runs:[]})}));
 assert.equal(fs.existsSync(path.join(dataDir,'aps-assistant')),false);
});

test('failed cancellation does not override a later approval and completed cancellation can restore its notification',t=>{
 const f=fixture(t),source=f.proposal();
 f.save({id:randomUUID(),actor:operator,mode:'apply',reviewDecision:'cancel',proposalId:source.id,status:'completed',confirmedAt:new Date().toISOString(),sessionId:'operator-session',reply:{state:'blocked',summary:'取消未完成。'}});
 assert.equal(f.reviews().decide(operator,{ids:[source.id],decision:'approve',requestId:randomUUID()}).results[0].success,true);
 const second=f.proposal('乙'),revision=f.library.snapshot().revision;let interrupt=true;
 const reviews=createRuleReviews({dataDir:f.dataDir,rulesLibrary:f.library,canOperate:f.policy.canOperate,read:f.read,readJobs:()=>fs.readdirSync(path.join(f.dataDir,'aps-assistant')).filter(name=>name.endsWith('.json')).map(name=>f.read(name.slice(0,-5))),sessionFor:()=>({id:'operator-session'}),save:job=>{if(interrupt&&job.id===second.id&&job.ruleReview?.status==='cancelled'){interrupt=false;throw Error('取消通知中断。');}return f.save(job);}});
 assert.equal(reviews.decide(operator,{ids:[second.id],decision:'cancel',requestId:randomUUID()}).results[0].success,false);
 reviews.recover();assert.equal(f.read(second.id).ruleReview.status,'cancelled');assert.equal(f.library.snapshot().revision,revision);
});
