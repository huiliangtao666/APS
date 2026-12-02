import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHmac,createHash,randomUUID} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {Worker} from 'node:worker_threads';
import express from 'express';
import {assistantCallbackPath,createWorkbookAssistant} from '../server/workbook-assistant.mjs';
import {assistantExecutionPlan,executeAssistantPlan} from '../server/workbook-assistant-plan.mjs';
import {createWorkbookRouter} from '../server/workbook-router.mjs';
import {calculateWorkbook} from '../server/workbook-plan.mjs';
import {hash} from '../server/workbook-model.mjs';
import {dayFixture} from './urgent-day-fixture.mjs';
import {approvesPreviousPlan,requestsImmediatePlan} from '../src/lib/assistant-plan-intent.ts';

test('natural authorization recognizes clear approval and rejects requests for advice',()=>{
 for(const text of ['执行处理建议','可以执行','现在可以执行','我已经确认执行','请按这条建议执行','我同意按这个方案执行','确认，执行吧','按上一条建议；即刻生效',
  '之前的对话说已执行。\n我“确认”执行，注意如果修改了代码，请记录影响。'])
  assert.equal(approvesPreviousPlan(text),true,text);
 for(const text of ['执行处理建议？','如果验证通过，可以执行。','可以执行，但前提是先校验。','可以执行，但先不要执行。','可以执行，不过先不执行。','不可以执行！',
  '请看截图，里面写着可以执行。','说明为什么建议执行。','可以执行吗？','我问的是之前执行了吗？'])
  assert.equal(approvesPreviousPlan(text),false,text);
 assert.equal(requestsImmediatePlan('请立即排入 N2'),true);
 assert.equal(requestsImmediatePlan('先排 N2；即刻生效'),true);
 assert.equal(approvesPreviousPlan('先排 N2；即刻生效'),false);
});

test('a saved legacy proposal carries its stated priority and delivery protection into confirmation',()=>{
 const run={result:{demandResults:[{id:'DE400058',status:'unplanned'},{id:'DE400060',status:'unplanned'},
  {id:'DE400008',status:'scheduled'},{id:'DE400356',status:'scheduled'}]}};
 const plan=assistantExecutionPlan(['DE400058','DE400060'],{summary:'优先试排 DE400060 和 DE400058。',
  findings:['DE400356 仍有交期余量。DE400008 已迟交 5 天，应优先保住其到货日期。'],recommendations:[]},run);
 assert.deepEqual(plan,{priorityDemandIds:['DE400060','DE400058'],keepDeliveryDemandIds:['DE400008']});
});

test('collaboration archives group users for administrators and enforce ownership for members',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aps-ai-archive-'));
 const jobs=path.join(dir,'aps-assistant');fs.mkdirSync(jobs);
 const identity={datasetId:'D1',version:3,runId:'RUN1',fingerprint:'FROZEN'};
 const secretIssuer='test-identity-issuer';
 const owner=login=>secretIssuer+'#'+login;
 const seed=(login,text,createdAt,sessionId)=>{
  const id=randomUUID();
  fs.writeFileSync(path.join(jobs,id+'.json'),JSON.stringify({id,actor:owner(login),identity,mode:'consult',status:'completed',
   text,createdAt,updatedAt:createdAt,sessionId,reply:{state:'answer',summary:'回复 '+text}}));
 };
 seed('planner.alpha','先看资源','2026-11-29T01:00:00.000Z');
 seed('planner.alpha','再查工装','2026-11-29T02:00:00.000Z');
 seed('planner.beta','查看料况','2026-11-29T03:00:00.000Z','aps-plan-beta');
 seed('admin','管理员自己的查询','2026-11-29T04:00:00.000Z','aps-plan-admin');
 const app=express(),router=express.Router();
 let adminRole='admin';
 const assistant=createWorkbookAssistant({dataDir:dir,env:{},authorize(req,res,next){
  const login=req.get('x-test-user');
  if(!login)return res.sendStatus(401);
  req.apsAssistant={actor:owner(login),role:login==='admin'?adminRole:'member',name:login};next();
 }});
 assistant.register(router,{readMetadata:()=>({datasets:[{id:'D1',name:'模拟排程'}],runs:[{id:'RUN1'}]})});
 app.use(router);
 const server=app.listen(0,'127.0.0.1');
 await new Promise(resolve=>server.once('listening',resolve));
 t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));fs.rmSync(dir,{recursive:true,force:true});});
 const get=(login,suffix='')=>fetch('http://127.0.0.1:'+server.address().port+'/assistant/conversations'+suffix,{headers:login?{'x-test-user':login}:{}});
 assert.equal((await get()).status,401);
 const response=await get('admin');
 assert.equal(response.headers.get('cache-control'),'private, no-store');
 const all=await response.json();
 assert.equal(all.scope,'all');
 assert.deepEqual(all.items.map(item=>[item.account.username,item.account.own,item.count]),[['admin',true,1],['planner.beta',false,1],['planner.alpha',false,2]]);
 assert.doesNotMatch(JSON.stringify(all),new RegExp(secretIssuer));
 const alpha=all.items.find(item=>item.account.username==='planner.alpha');
 assert.equal(alpha.title,'再查工装');
 const detail=await (await get('admin','/'+alpha.id)).json();
 assert.deepEqual(detail.turns.map(turn=>turn.text),['再查工装','先看资源']);
 assert.equal(detail.account.username,'planner.alpha');
 const mine=await (await get('planner.alpha')).json();
 assert.equal(mine.scope,'own');
 assert.deepEqual(mine.items.map(item=>[item.id,item.account.id,item.account.own]),[[alpha.id,alpha.account.id,true]]);
 assert.equal((await get('planner.alpha','/aps-plan-beta')).status,404);
 adminRole='member';
 assert.equal((await get('admin','/'+alpha.id)).status,404);
});

test('assistant isolates users, returns consultation evidence, and saves a verified replan only after confirmation',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aps-ai-window-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const d=dayFixture(),selection={startDay:1,endDay:2,currentDay:1};
 d.scenarioConditions={contract:'scenario-day-v1',timeUnit:'day',personnel:[],overtime:[],changes:[]};
 for(const resource of d.tables['设备与工装'].filter(r=>r['资源类别']==='设备'))resource['标准日产能千克']='6';
 d.tables['每日需求'].push({...d.tables['每日需求'][2],需求编号:'N4',_row:6});
 const plan=calculateWorkbook(d,selection,'baseline');
 const targetIds=['N2','N4'];
 for(const id of targetIds)assert.equal(plan.demandResults.find(r=>r.id===id).status,'unplanned');
 const db=path.join(dir,'workbooks'),ref='input.json.gz',runId=randomUUID(),inputHash=hash(d),resultHash=hash(plan);
 fs.mkdirSync(db);
 fs.writeFileSync(path.join(db,ref),gzipSync(JSON.stringify(d)));
 fs.writeFileSync(path.join(db,'state.json'),JSON.stringify({datasets:[{id:d.id,versions:[{id:d.id,version:d.version,ref}]}],
  previews:[],records:[],runs:[{id:runId,datasetId:d.id,version:d.version,inputRef:ref,inputHash,resultHash,status:plan.status,selection,result:plan}]}));
 const calls=[],uploadFiles=[],workerResults=new Map(),workerOrders=[],workerDestinations=[],packets=new Map();
 const dispatchedPacket=call=>packets.get(call.correlationId);
 const readReference=reference=>JSON.parse(fs.readFileSync(path.join(dir,reference.path)));
 const referencedRun=packet=>readReference(packet.context.sources.savedRun).runs.find(run=>run.id===packet.context.runId);
 const referencedHistory=packet=>packet.previous.map(item=>readReference(item.reference));
 let failDispatch=false,loseReceipt=false,timeoutDispatch=false,beforeWorkerReceipt;
 const assistant=createWorkbookAssistant({dataDir:dir,workspaceRoot:dir,env:{APS_DIALOG_WORKSPACE_ID:'APS-Test2',APS_DIALOG_RETURN_WORKSPACE_ID:'APS-Test2',APS_DIALOG_API_KEY:'fixture-secret',
  PRAETOR_WORKSPACE_ID:'APS-Test2',APS_DIALOG_TARGET_PREFIXES:'APS_DIALOG_DEV,APS_DIALOG_QA',
  APS_DIALOG_DEV_WORKSPACE_ID:'APS-Dev',APS_DIALOG_DEV_API_KEY:'fixture-dev-secret',APS_DIALOG_DEV_RETURN_WORKSPACE_ID:'APS-Test2',
  APS_DIALOG_QA_WORKSPACE_ID:'APS-QA',APS_DIALOG_QA_API_KEY:'fixture-qa-secret',APS_DIALOG_QA_RETURN_WORKSPACE_ID:'wrong-caller',
  PRAETOR_API_URL:'https://example.test',PRAETOR_BASE_PATH:'/praetor',PRAETOR_APP_DEPLOYMENT_GENERATION:'150',PRAETOR_APP_INSTANCE_ID:'lai_fixture'},
  authorize(req,res,next){
   const login=req.get('x-test-user');
   if(!login)return res.sendStatus(401);
   req.apsAssistant={actor:login,role:login==='admin'?'admin':'query'};next();
  },
  fetchRun:async(url,options)=>{
   const workspace=url.includes('/workspaces/APS-Dev/')?'APS-Dev':'APS-Test2';
   const runsUrl='https://example.test/praetor/api/open/workspaces/'+workspace+'/runs';
   assert.equal(options.headers.Authorization,'Bearer '+(workspace==='APS-Dev'?'fixture-dev-secret':'fixture-secret'));
   if(!options.method){
    assert.ok(url.startsWith(runsUrl+'/'));
    const result=workerResults.get(url.slice(runsUrl.length+1));
    return result?Response.json(result):new Response(null,{status:404});
   }
   assert.equal(url,runsUrl);
   let body;const attachedContexts=new Map();
   if(options.body instanceof FormData){
    assert.equal(options.headers['Content-Type'],undefined);
    const form=options.body;
    body={correlationId:form.get('correlationId'),callbackSecret:form.get('callbackSecret'),prompt:form.get('prompt'),returnTo:JSON.parse(form.get('returnTo'))};
    for(const file of form.getAll('files')){
     const bytes=Buffer.from(await file.arrayBuffer());
     if(file.type==='application/json')attachedContexts.set(file.name,bytes);
     else uploadFiles.push({name:file.name,type:file.type,data:bytes.toString('base64')});
    }
   }else body=JSON.parse(options.body);
   const envelope=JSON.parse(body.prompt.split('\n').at(-1)),reference=envelope.contextRef;
   assert.equal(reference.kind,workspace==='APS-Test2'?'workspace-file':'attachment');
   assert.ok(!('context' in envelope)&&!('previous' in envelope)&&!('targets' in envelope)&&!('approved' in envelope));
   const bytes=reference.kind==='workspace-file'?fs.readFileSync(path.join(dir,reference.path)):attachedContexts.get(reference.fileName);
   assert.ok(bytes,'the receiving worker can retrieve its document');
   assert.equal(createHash('sha256').update(bytes).digest('hex'),reference.sha256);
   assert.equal(bytes.length,reference.bytes);
   const packet=JSON.parse(bytes);assert.equal(packet.requestId,body.correlationId);
   if(reference.kind==='workspace-file'){
    assert.ok(packet.context.sources.savedRun&&packet.context.sources.frozenInput);
    assert.equal(packet.context.adjustmentScope,undefined);
    assert.equal(packet.context.demands,undefined);
    assert.equal(packet.context.tasks,undefined);
    const source=referencedRun(packet);assert.equal(source.resultHash,packet.context.sources.savedRun.resultHash);
    assert.ok(fs.existsSync(path.join(dir,packet.context.sources.frozenInput.path)));
   }
   packets.set(body.correlationId,packet);
   calls.push(body);
   workerDestinations.push(workspace);
   assert.equal(body.returnTo.path,assistantCallbackPath);assert.equal(body.returnTo.workspaceId,'APS-Test2');
   await beforeWorkerReceipt?.(body.correlationId);
   if(timeoutDispatch)throw new DOMException('private network cause','TimeoutError');
  if(loseReceipt)return Response.json({},{status:201});
  return failDispatch?Response.json({error:'private upstream detail'},{status:404,headers:{'x-request-id':'Bearer fixture-secret'}})
    :Response.json({id:'dlv_'+calls.length},{status:201,headers:{'x-request-id':'fixture-trace-'+calls.length}});
  },runPlan:executeAssistantPlan});
 const app=express();
 app.post(assistantCallbackPath,express.raw({type:'application/json'}),assistant.callback);
 app.use(express.json());
 app.use('/workbooks',createWorkbookRouter({dataDir:dir,workbookAssistant:assistant,permission:()=> (_req,_res,next)=>next(),actorKey:req=>req.apsAssistant?.actor||'admin',requestId:()=>randomUUID(),
  workerFactory:workerData=>{workerOrders.push(workerData.strategy);return new Worker(new URL('../server/calculation-worker.mjs',import.meta.url),{workerData});}}));
 const server=app.listen(0,'127.0.0.1');
 await new Promise(resolve=>server.once('listening',resolve));
 t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
 const origin='http://127.0.0.1:'+server.address().port;
 const request=(url,options)=>fetch(origin+url,options);
 const at='/workbooks/assistant';
 const context=await (await request('/workbooks/equipment/context?request='+encodeURIComponent(JSON.stringify({datasetId:d.id,version:d.version,runId})))).json();
 let identity=context.identity,query='?identity='+encodeURIComponent(JSON.stringify(identity));
 const post=(body,user='admin')=>request(at+'/turns',{method:'POST',headers:{'content-type':'application/json','x-test-user':user},body:JSON.stringify({identity,...body})});
 async function submit(mode,text,extra={}){
  const requestBody={id:randomUUID(),mode,text,...extra},res=await post(requestBody);
  assert.equal(res.status,202,JSON.stringify(await res.clone().json()));
  return {requestBody,job:await res.json()};
 }
 async function callback(job,answer,{bad=false,event='run.completed',stats={},workspace=job.workspaceId||'APS-Test2',returnWorkspace='APS-Test2',signWith}={}){
  const delivery='delivery-'+job.id,settings=calls.find(c=>c.correlationId===job.id);
  const raw=JSON.stringify({workspaceId:workspace,correlationId:job.id,returnTo:{workspaceId:returnWorkspace},text:JSON.stringify(answer),...stats});
  const digest=createHmac('sha256',bad?'wrong':signWith||settings.callbackSecret).update(delivery+'.'+raw).digest('hex');
  return request(assistantCallbackPath,{method:'POST',headers:{'content-type':'application/json','x-praetor-event':event,'x-praetor-delivery':delivery,'x-praetor-signature':'sha256='+digest},body:raw});
 }
 function verifiedWorkerReply(job,answer){
  return {id:job.deliveryId,workspaceId:job.workspaceId||'APS-Test2',status:'completed',completedAt:new Date().toISOString(),result:JSON.stringify(answer),
   returnTo:{workspaceId:'APS-Test2',appId:'aps-test2-r1',path:assistantCallbackPath,correlationId:job.id}};
 }
 const history=async(user='admin',recover=false)=>{
  const res=await request(at+'/history'+query+(recover?'&recover=1':''),{headers:{'x-test-user':user}});
  assert.equal(res.headers.get('cache-control'),'no-store');
  return (await res.json()).turns;
 };
 async function waitForReply(job){
  let done;
  for(let i=0;i<120;i++){
   done=(await history()).find(turn=>turn.id===job.id);
   if(['completed','failed'].includes(done?.status))return done;
   await new Promise(resolve=>setTimeout(resolve,40));
  }
  assert.fail('Assistant turn did not finish: '+JSON.stringify(done));
 }
 assert.equal((await request(at+'/history'+query)).status,401);
 const originalSession=(await (await request(at+'/history'+query,{headers:{'x-test-user':'admin'}})).json()).sessionId;
 const otherSession=(await (await request(at+'/history'+query,{headers:{'x-test-user':'other'}})).json()).sessionId;
 assert.notEqual(originalSession,otherSession);
 const status=await request(at+'/status');
 assert.equal(status.status,200);
 const configuration=await status.json();
 assert.equal(configuration.runtime.deploymentGeneration,150);
 assert.equal(configuration.runtime.appInstanceId,'lai_fixture');
 assert.equal(configuration.workbenchPath,'/praetor/workbench/APS-Test2');
 assert.equal(configuration.appCenterPath,'/praetor/app/APS-Test2');
 assert.deepEqual(configuration.workspace,{id:'APS-Test2'});
 assert.equal(status.headers.get('cache-control'),'no-store');
 assert.doesNotMatch(JSON.stringify(configuration),/fixture-secret/);
 const one=await submit('consult','为什么 N2 未排？');
 assert.equal(one.job.dispatchInfo.httpStatus,201);
 assert.equal(one.job.dispatchInfo.traceId,'fixture-trace-1');
 assert.match(one.job.dispatchInfo.at,/Z$/);
 assert.ok(one.job.dispatchInfo.durationMs>=0);
 assert.match(calls[0].prompt,/N2/);assert.match(calls[0].prompt,/只读核对/);
 assert.equal((await post(one.requestBody)).status,200);assert.equal(calls.length,1);
 assert.equal((await post({...one.requestBody,text:'改动规则'})).status,409);
 assert.equal((await callback(one.job,{state:'answer',summary:'N2 遇到容量限制。'},{bad:true})).status,401);
 const timing={createdAt:'2026-11-28T17:00:09.809Z',completedAt:'2026-11-28T17:01:52.154Z',durationMs:75377,usage:{creditsUsed:2.5,model:'vendor/model-synthetic'}};
 assert.equal((await callback(one.job,{state:'answer',summary:'N2 遇到容量限制。',findings:['G1 日容量仅够一笔。']},{stats:timing})).status,204);
 const received=(await history()).at(-1);
 assert.equal(received.reply.summary,'N2 遇到容量限制。');
 assert.equal(received.dispatchInfo.traceId,'fixture-trace-1');
 assert.equal(received.callbackInfo.event,'run.completed');
 assert.match(received.callbackInfo.at,/Z$/);
 assert.deepEqual(received.replyStats,{durationMs:75377,elapsedMs:102345,creditsUsed:2.5,model:'vendor/model-synthetic'});
 assert.deepEqual(await history('other'),[]);
 const archive=await (await request(at+'/conversations',{headers:{'x-test-user':'admin'}})).json();
 assert.equal(archive.items[0].id,originalSession);
 assert.equal(archive.items[0].datasetId,d.id);
 const transcript=await (await request(at+'/conversations/'+originalSession,{headers:{'x-test-user':'admin'}})).json();
 assert.ok(transcript.turns.some(turn=>turn.id===received.id&&turn.reply));
 assert.equal((await request(at+'/conversations/'+originalSession,{headers:{'x-test-user':'other'}})).status,404);
 const otherArchive=await (await request(at+'/conversations',{headers:{'x-test-user':'other'}})).json();
 assert.deepEqual(otherArchive.items,[]);
 const resources=await submit('consult','为什么这样安排 N1？设备、工装和班组是否满足约束？');
 const evidence=referencedRun(dispatchedPacket(calls.at(-1))).result;
 assert.equal(evidence.verification.status,'pass');
 assert.ok(evidence.verification.scope.includes('设备/人员/工装有限占用'));
 assert.ok(evidence.tasks.some(t=>(t.demandIds||[t.orderId]).includes('N1')&&t.machine==='EQ1'&&t.crew==='CREW'&&Array.isArray(t.tools)));
 await callback(resources.job,{state:'answer',summary:'N1 由 EQ1 和 CREW 完成，独立占用校验通过。',findings:['此工序不要求实体工装。']},
  {stats:{done:{durationMs:17567,creditsUsed:0.25,model:'sk_PRIVATE_NOT_A_MODEL'}}});
 const resourceReply=(await history()).find(turn=>turn.id===resources.job.id);
 assert.match(resourceReply.reply.summary,/EQ1 和 CREW/);
 assert.equal(resourceReply.replyStats.durationMs,17567);
 assert.equal(resourceReply.replyStats.creditsUsed,0.25);
 assert.equal(resourceReply.replyStats.model,undefined);

 const newRule=title=>({action:'create',title:title+'仅用于本次测试场景。',description:['在本次明确的隔离测试场景内按已经确认的建议处理需求。'],examples:['同样两张需求先确认测试范围，再记录本次规则优化的文字，不直接改变原计划。'],scope:'仅适用于本条隔离测试场景。',rationale:'测试确认后规则才写入规则库。',impact:'仅改变本次规则库内容，不改变排程。',acceptance:['通过本条测试场景检查来源与确认记录。'],conflictsWith:[]});
 const proposal=await submit('rule','试着添加一条合并清洗的规则');
 assert.equal((await post({id:randomUUID(),mode:'apply',proposalId:proposal.job.id})).status,409);
 assert.equal(calls.length,3);
 await callback(proposal.job,{state:'proposal',summary:'建议合并相同产品批次，先比对清洗次数。',recommendations:['以冻结计划对照。'],ruleChanges:[newRule('合并清洗')]});
 assert.equal((await post({id:randomUUID(),mode:'apply',proposalId:proposal.job.id},'other')).status,403);
 const confirmed=await submit('apply','',{proposalId:proposal.job.id});
 assert.doesNotMatch(calls.at(-1).prompt,/建议合并相同产品批次/);
 assert.match(readReference(dispatchedPacket(calls.at(-1)).approved.proposalRef).reply.summary,/建议合并相同产品批次/);
 assert.equal((await post({id:randomUUID(),mode:'apply',proposalId:proposal.job.id})).status,409);
 await callback(confirmed.job,{state:'applied',summary:'已修改演示规则并验证。'});
 assert.equal((await history()).at(-1).reply.state,'applied');

 const protectedPlan=await submit('plan','优先安排 N2 和 N4');
 await callback(protectedPlan.job,{state:'replan',summary:'按需求优先重排 N2。'});
 const protectedConfirmation=await submit('apply-plan','',{proposalId:protectedPlan.job.id});
 assert.equal((await waitForReply(protectedConfirmation.job)).reply.state,'blocked');
 assert.equal(JSON.parse(fs.readFileSync(path.join(db,'state.json'),'utf8')).runs.length,1);
 const unknown=await post({id:randomUUID(),mode:'plan',text:'优先安排 N2 和 N999'});
 assert.equal(unknown.status,422);
 assert.equal((await unknown.json()).error,'ASSISTANT_DEMAND_UNRESOLVED');
 const broadQuestion=await submit('plan','尽量多拍几个，先帮我分析一下');
 const broadPacket=dispatchedPacket(calls.at(-1));
 assert.deepEqual(broadQuestion.job.targets,[]);
 assert.deepEqual(referencedRun(broadPacket).result.demandResults.filter(demand=>demand.status!=='scheduled').map(demand=>demand.id),targetIds);
 assert.doesNotMatch(calls.at(-1).prompt,/"N2"|"N4"/);
 await callback(broadQuestion.job,{state:'answer',summary:'可以先比较未排需求的资源与交期，是否允许移动已排任务？',recommendations:['先核对资源限制，再确定优先范围。']});
 assert.equal((await waitForReply(broadQuestion.job)).reply.state,'answer');
 const vagueImmediate=await submit('plan','请立即调整当前排程，尽量多排几个');
 assert.equal(vagueImmediate.job.mode,'plan');
 assert.equal(vagueImmediate.job.confirmedAt,undefined);
 await callback(vagueImmediate.job,{state:'answer',summary:'先分析可调整范围，再给出具体建议。'});
 const invalidChoice=await submit('plan','结合当前计划，建议先调整哪些？');
 await callback(invalidChoice.job,{state:'replan',summary:'建议优先排入 N999。',executionPlan:{priorityDemandIds:['N999'],keepDeliveryDemandIds:[]}});
 assert.equal((await waitForReply(invalidChoice.job)).reply.state,'blocked');
 assert.equal((await post({id:randomUUID(),mode:'apply-plan',proposalId:invalidChoice.job.id})).status,409);
 const expandedChoice=await submit('plan','先研究 N2');
 await callback(expandedChoice.job,{state:'replan',summary:'建议一起安排 N2、N4。',executionPlan:{priorityDemandIds:['N2','N4'],keepDeliveryDemandIds:[]}});
 assert.equal((await waitForReply(expandedChoice.job)).reply.state,'blocked');
 assert.equal(JSON.parse(fs.readFileSync(path.join(db,'state.json'),'utf8')).runs.length,1);
 const requestPlan=await submit('plan','那可以改动其他任务，尽量多排几个，给出具体方案',{allowMove:true});
 const discussionPacket=dispatchedPacket(calls.at(-1));
 assert.ok(referencedHistory(discussionPacket).some(line=>line.text.includes('尽量多拍几个')&&line.reply.recommendations?.length));
 const proposalBody={id:randomUUID(),mode:'apply-plan',proposalId:requestPlan.job.id};
 assert.equal((await post(proposalBody)).status,409);
 const specification={priorityDemandIds:['N4','N2'],keepDeliveryDemandIds:[]};
 workerResults.set(requestPlan.job.deliveryId,verifiedWorkerReply(requestPlan.job,{state:'replan',summary:'优先安排 N4 和 N2，可能挪动 N1 和 N3。',executionPlan:specification}));
 assert.equal((await forwardedCallback(requestPlan.job)).status,204);
 const approvedProposal=await waitForReply(requestPlan.job);
 assert.equal(approvedProposal.reply.state,'replan');
 assert.deepEqual(approvedProposal.targets,specification.priorityDemandIds);
 assert.deepEqual(approvedProposal.reply.executionPlan,specification);
 assert.equal(JSON.parse(fs.readFileSync(path.join(db,'state.json'),'utf8')).runs.length,1);
 assert.equal((await post(proposalBody,'other')).status,403);
 assert.equal((await post({...proposalBody,allowMove:true})).status,422);
 const beforeConfirmation=calls.length;
 const planConfirmation=await submit('apply-plan','',{proposalId:requestPlan.job.id});
 assert.equal(planConfirmation.job.localExecution,true);
 assert.equal(planConfirmation.job.status,'calculating');
 assert.ok(planConfirmation.job.confirmedAt);
 assert.equal(planConfirmation.job.deliveryId,undefined);
 assert.equal((await post(planConfirmation.requestBody)).status,200);
 assert.equal((await post(proposalBody)).status,409);
 const done=await waitForReply(planConfirmation.job);
 assert.equal(calls.length,beforeConfirmation);
 assert.deepEqual(workerOrders.at(-1).slice(0,2),specification.priorityDemandIds);
 assert.ok(done.replyStats.executionMs>=0);
 assert.equal(done.replyStats.creditsUsed,0);
 assert.equal(done?.status,'completed',JSON.stringify(done));
 assert.equal(done.reply.state,'updated',JSON.stringify(done));
 const saved=await (await request('/workbooks/runs/'+done.reply.runId)).json();
 for(const id of targetIds)assert.equal(saved.result.demandResults.find(r=>r.id===id).status,'scheduled');
 assert.ok(done.reply.changedTasks>0);
 assert.ok(done.reply.findings.some(line=>line.includes('已执行方案')&&line.includes('N4 和 N2')));
 assert.ok(done.reply.findings.some(line=>line.includes('改为未排')&&line.includes('N1')&&line.includes('N3')));
 assert.ok(done.reply.findings.some(line=>line.includes('冻结的产能模拟条件')));
 assert.deepEqual(done.reply.affectedDemands.map(demand=>demand.id).sort(),['N1','N3']);
 assert.equal(saved.inputHash,inputHash);
 assert.equal(saved.result.verification.status,'pass');
 assert.equal(saved.assistantParentRunId,runId);
 assert.equal(saved.assistantSourceRunId,runId);
 assert.equal(saved.version,d.version);
 const list=await (await request('/workbooks/runs?summary=1&datasetId='+d.id)).json();
 assert.deepEqual(list.map(r=>r.id),[saved.id]);
 const current=await (await request('/workbooks/runs/'+runId+'?current=1&view=workbench')).json();
 assert.equal(current.id,saved.id);
 const historyUrl='/workbooks/runs/'+runId+'/assistant-changes';
 const changes=await (await request(historyUrl)).json();
 assert.deepEqual(changes.changes,[{id:saved.id,at:saved.assistantAppliedAt,source:'assistant',modifierUserId:'admin'}]);
 const change=await (await request(historyUrl+'?changeId='+saved.id)).json();
 assert.deepEqual([...change.targets].sort(),targetIds);
 assert.equal(change.conversation[0].speaker,'user');assert.equal(change.conversation[0].text,'请按建议调整当前计划。');
 assert.ok(change.conversation.some(message=>message.text.includes('完整排入的需求由')));
 assert.ok(!change.conversation.some(message=>targetIds.some(id=>message.text.includes(id))));
 assert.deepEqual(change.affectedDemands.map(item=>item.id).sort(),['N1','N3']);
 assert.equal(change.before.scheduled,2);
 assert.equal(change.after.scheduled,2);
 assert.equal(change.modifierUserId,'admin');
 assert.equal(assistant.changeUserId({...saved,assistantParentRunId:'unrelated-source'}),undefined);
 assert.ok(!('breakdown' in change),'default detail stays compact');
 const stateBeforeExpansion=fs.readFileSync(path.join(db,'state.json'),'utf8');
 const expanded=await (await request(historyUrl+'?changeId='+saved.id+'&expand=1&modifierUserId=someone-else')).json();
 assert.equal(expanded.modifierUserId,'admin','the requesting viewer or query cannot replace the recorded confirmer');
 assert.equal(expanded.breakdown.available,true);
 assert.deepEqual(expanded.breakdown.before,change.before);assert.deepEqual(expanded.breakdown.after,change.after);
 assert.deepEqual(expanded.breakdown.demands.filter(row=>row.affected).map(row=>row.id).sort(),['N1','N3']);
 assert.ok(expanded.breakdown.demands.some(row=>row.beforeTasks.length));
 assert.equal(fs.readFileSync(path.join(db,'state.json'),'utf8'),stateBeforeExpansion,'expanding is read only');

 const source=JSON.parse(fs.readFileSync(path.join(db,'state.json'),'utf8'));
 assert.equal(source.runs.length,2);assert.equal(source.runs.find(r=>r.id===runId).resultHash,resultHash);
 const controller=new AbortController();
 const stream=await request(at+'/events'+query,{signal:controller.signal,headers:{'x-test-user':'admin'}});
 assert.match(stream.headers.get('content-type'),/event-stream/);
 const {value}=await stream.body.getReader().read();
 assert.match(new TextDecoder().decode(value),/N2 遇到容量限制/);
 controller.abort();

 const savedReply={state:'answer',summary:'工作区的原始咨询答复。',durationMs:999,creditsUsed:999,model:'fake-model'};
 function forwardedCallback(job,deliveryId){
  return request(assistantCallbackPath,{method:'POST',headers:{'content-type':'application/json'},
   body:JSON.stringify({correlationId:job.id,runId:deliveryId,returnTo:{workspaceId:'APS-Test2',appId:'aps-test2-r1'},text:'不得采用这段内容'})});
 }
 const forwarded=(await submit('consult','分钟级排程方式是什么？')).job;
 const workerResult={...verifiedWorkerReply(forwarded,savedReply),createdAt:timing.createdAt,completedAt:timing.completedAt,
  done:{usage:{total_tokens:4200,input_tokens:2900,output_tokens:100}}};
 workerResults.set(forwarded.deliveryId,{...workerResult,returnTo:{...workerResult.returnTo,correlationId:randomUUID()}});
 assert.equal((await forwardedCallback(forwarded)).status,503);
 assert.equal((await history()).at(-1).status,'waiting');
 workerResults.set(forwarded.deliveryId,workerResult);
 assert.equal((await forwardedCallback(forwarded)).status,204);
 const returned=(await history()).at(-1);
 assert.equal(returned.reply.summary,savedReply.summary);
 assert.equal(returned.receipt,undefined);
 assert.ok(returned.recoveredAt);
 assert.deepEqual(returned.replyStats,{elapsedMs:102345,totalTokens:4200,inputTokens:2900,outputTokens:100});
 assert.equal((await forwardedCallback(forwarded)).status,204);
 assert.equal((await history()).at(-1).updatedAt,returned.updatedAt);

 const lost=(await submit('consult','排程复杂度是多少？')).job;
 workerResults.set(lost.deliveryId,verifiedWorkerReply(lost,savedReply));
 assert.deepEqual(await history('other',true),[]);
 assert.equal((await history()).at(-1).status,'waiting');
 assert.equal((await history('admin',true)).at(-1).reply.summary,savedReply.summary);

 loseReceipt=true;
 const missed=(await submit('consult','核对丢失提交回执。')).job;
 loseReceipt=false;
 assert.equal(missed.code,'MISSING_WORKSPACE_RECEIPT');
 const delivered='dlv_receipt_lost',lateJob={...missed,deliveryId:delivered};
 workerResults.set(delivered,{...verifiedWorkerReply(lateJob,savedReply),result:'{"state":"answer","summary":"被截断'});
 assert.equal((await forwardedCallback(missed,delivered)).status,503);
 assert.equal((await history()).at(-1).code,'WORKSPACE_REPLY_INCOMPLETE');
 assert.equal((await callback(missed,savedReply)).status,204);
 assert.equal((await waitForReply(missed)).reply.summary,savedReply.summary);

 const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jY1sAAAAASUVORK5CYII=';
 const image={type:'image/png',data:png};
 assert.equal((await post({id:randomUUID(),mode:'consult',images:[{...image,data:'YWJj'}]})).status,422);
 assert.equal((await post({id:randomUUID(),mode:'consult',images:[image,image,image,image]})).status,413);
 assert.equal((await post({id:randomUUID(),mode:'plan',images:[image]})).status,409);
 const screenshot=await submit('consult','',{images:[image]});
 assert.deepEqual(screenshot.job.imageFiles,['screenshot-1.png']);
 assert.deepEqual(uploadFiles,[{...image,name:'screenshot-1.png'}]);
 const imagePrompt=JSON.parse(calls.at(-1).prompt.split('\n').at(-1));
 assert.deepEqual(imagePrompt.imageFiles,['screenshot-1.png']);
 assert.match(imagePrompt.question,/截图/);
 assert.equal((await post(screenshot.requestBody)).status,200);
 assert.equal((await post({...screenshot.requestBody,images:[image,image]})).status,409);
 assert.equal(uploadFiles.length,1);
 assert.equal((await callback(screenshot.job,{state:'answer',summary:'已读截图。'})).status,204);
 const imageTurn=(await history()).at(-1);
 assert.deepEqual(imageTurn.imageFiles,['screenshot-1.png']);
 assert.equal(imageTurn.reply.summary,'已读截图。');
 assert.ok(!JSON.stringify(imageTurn).includes(png));
 assert.ok(!fs.readFileSync(path.join(dir,'aps-assistant',screenshot.job.id+'.json'),'utf8').includes(png));

 const stale=await post({id:randomUUID(),mode:'plan',text:'优先调整 N2'});
 assert.equal(stale.status,409);
 assert.equal((await stale.json()).error,'ASSISTANT_PLAN_CHANGED');
 const nextContext=await (await request('/workbooks/equipment/context?request='+encodeURIComponent(JSON.stringify({datasetId:d.id,version:d.version,runId:done.reply.runId})))).json();
 identity=nextContext.identity;query='?identity='+encodeURIComponent(JSON.stringify(identity));
 const nextHistory=await (await request(at+'/history'+query,{headers:{'x-test-user':'admin'}})).json();
 assert.equal(nextHistory.sessionId,originalSession);
 assert.ok(nextHistory.turns.some(turn=>turn.id===done.id&&turn.sourceRunId===runId));
 assert.deepEqual(await history('other'),[]);
 const openQuestion=await submit('plan','怎样改善今天的未排需求？');
 const followUp=dispatchedPacket(calls.at(-1));
 assert.equal(followUp.sessionId,originalSession);
 assert.ok(referencedHistory(followUp).some(line=>line.reply.summary==='已读截图。'));
 assert.deepEqual(openQuestion.job.targets,[]);
 await callback(openQuestion.job,{state:'answer',summary:'先讨论资源和交期，明确调整目标后再提出方案。'});
 assert.equal((await waitForReply(openQuestion.job)).reply.state,'answer');
 const planScreenshot=await submit('plan','',{images:[image]});
 assert.match(planScreenshot.job.text,/截图/);
 assert.deepEqual(planScreenshot.job.targets,[]);
 await callback(planScreenshot.job,{state:'answer',summary:'结合截图，可以继续讨论调整优先级。'});
 assert.equal((await waitForReply(planScreenshot.job)).reply.state,'answer');

 const conversational=await submit('plan','想先排 N2 和 N4，允许调整其他需求',{allowMove:true});
 await callback(conversational.job,{state:'replan',summary:'建议先排 N2、N4。'});
 const naturalRule=await submit('rule','已有排程都保留，建议只补空档。');
 const ruleSuggestion={state:'proposal',summary:'保留原排程，只补空档。',findings:['同一冻结输入。'],recommendations:['独立校验后记录影响。'],ruleChanges:[newRule('只补空档')]};
 await callback(naturalRule.job,ruleSuggestion);
 const beforeTextApproval=calls.length;
 const ambiguous=await post({id:randomUUID(),mode:'consult',text:'可以执行'});
 assert.equal(ambiguous.status,409);
 assert.equal((await ambiguous.json()).error,'ASSISTANT_APPROVAL_AMBIGUOUS');
 const changed=await post({id:randomUUID(),mode:'plan',text:'按上一条建议执行，并增加 N1。'});
 assert.equal(changed.status,409);
 assert.equal((await changed.json()).error,'ASSISTANT_APPROVAL_SCOPE_CHANGED');
 assert.equal(calls.length,beforeTextApproval);
 const directText='按上一条建议，即刻生效';
 const direct=await submit('plan',directText);
 assert.equal(direct.job.mode,'direct-plan');
 assert.equal(direct.job.proposalId,conversational.job.id);
 assert.deepEqual(direct.job.targets,targetIds);
 assert.equal((await post(direct.requestBody)).status,200);
 const directDone=await waitForReply(direct.job);
 assert.equal(calls.length,beforeTextApproval);
 assert.match(directDone.reply.summary,/已经全部排入/);
 const typing=await submit('rule','执行处理建议',{images:[image]});
 assert.equal(typing.job.mode,'apply');
 assert.equal(typing.job.proposalId,naturalRule.job.id);
 assert.equal(typing.job.text,'执行处理建议');
 assert.equal(calls.length,beforeTextApproval+1);
 const rulePacket=dispatchedPacket(calls.at(-1));
 assert.equal(rulePacket.mode,'apply');
 assert.equal(rulePacket.approved.source,'message');
 assert.equal(rulePacket.approved.confirmationText,'执行处理建议');
 assert.equal(readReference(rulePacket.approved.proposalRef).reply.summary,ruleSuggestion.summary);
 assert.equal(readReference(rulePacket.approved.proposalRef).reply.ruleChanges[0].title,ruleSuggestion.ruleChanges[0].title);
 assert.deepEqual(rulePacket.imageFiles,['screenshot-1.png']);
 assert.equal((await post(typing.requestBody)).status,200);
 assert.equal((await post({...typing.requestBody,id:randomUUID()})).status,409);
 assert.equal(calls.length,beforeTextApproval+1);
 assert.equal((await callback(typing.job,{state:'applied',summary:'已按原建议执行。'})).status,204);
 const nextRule=await submit('rule','测试训练用的新规则。');
 await callback(nextRule.job,{state:'proposal',summary:'只针对测试范围调整一条规则。',ruleChanges:[newRule('独立测试范围')]});
 const inlineApproval='前一次的记录只是核对。\n我“确认”执行，注意如果修改了代码，请记录影响。';
 const viaConsult=await submit('consult',inlineApproval);
 assert.equal(viaConsult.job.mode,'apply');
 assert.equal(viaConsult.job.proposalId,nextRule.job.id);
 assert.equal((await callback(viaConsult.job,{state:'applied',summary:'已执行。'})).status,204);
 const queryRule=await submit('rule','可以执行吗？');
 assert.equal(queryRule.job.mode,'rule');
 assert.equal((await callback(queryRule.job,{state:'answer',summary:'这是一条说明。'})).status,204);
 assert.equal((await waitForReply(queryRule.job)).reply.state,'answer');
 const activated=await (await request('/workbooks/datasets/'+d.id+'/workbench?preferredRunId='+runId)).json();
 assert.equal(activated.activeResultRunId,done.reply.runId);

 assert.equal((await post({id:randomUUID(),mode:'direct-plan',text:'先排 N2；即刻生效'})).status,422);

 beforeWorkerReceipt=async id=>{
  assert.equal((await callback({id},{state:'answer',summary:'结果先于提交回执到达。'})).status,204);
 };
 const early=await submit('consult','核对提前回传的投递编号');
 beforeWorkerReceipt=undefined;
 const earlyHistory=(await history()).find(turn=>turn.id===early.job.id);
 assert.equal(early.job.deliveryId,'dlv_'+calls.length);
 assert.equal(earlyHistory.deliveryId,early.job.deliveryId);
 assert.equal(earlyHistory.status,'completed');
 assert.equal(earlyHistory.reply.summary,'结果先于提交回执到达。');
 assert.deepEqual(await history('other'),[]);

 const devConfiguration=await (await request(at+'/status?workspaceId=APS-Dev')).json();
 assert.equal(devConfiguration.available,true);
 assert.equal(devConfiguration.workspace.id,'APS-Dev');
 assert.equal(devConfiguration.defaultWorkspace,'APS-Test2');
 assert.equal(devConfiguration.workspaces.find(item=>item.id==='APS-QA').linked,false);
 assert.doesNotMatch(JSON.stringify(devConfiguration),/fixture-dev-secret|fixture-qa-secret/);
 const devHistory=(recover=false)=>request(at+'/history'+query+'&workspaceId=APS-Dev'+(recover?'&recover=1':''),{headers:{'x-test-user':'admin'}}).then(res=>res.json());
 const devBefore=await devHistory();
 assert.notEqual(devBefore.sessionId,originalSession);
 assert.deepEqual(devBefore.turns,[]);
 assert.equal((await post({id:randomUUID(),mode:'consult',text:'检查计划',workspaceId:'APS-QA'})).status,503);
 assert.equal((await post({id:randomUUID(),mode:'apply',proposalId:nextRule.job.id,workspaceId:'APS-Dev'})).status,409);
 const dev=await submit('consult','由开发工作区核对计划',{workspaceId:'APS-Dev'});
 assert.equal(dev.job.workspaceId,'APS-Dev');
 assert.equal(workerDestinations.at(-1),'APS-Dev');
 const sentDev=calls.at(-1),devPacket=dispatchedPacket(sentDev);
 assert.equal(devPacket.sessionId,devBefore.sessionId);
 assert.equal(devPacket.workspaceId,'APS-Dev');
 assert.deepEqual(devPacket.previous,[]);
 assert.equal((await post({...dev.requestBody,workspaceId:'APS-Test2'})).status,409);
 const devReply={state:'answer',summary:'开发工作区确认保留设备原计划。'};
 assert.equal((await callback(dev.job,devReply,{signWith:calls.find(item=>item.correlationId===early.job.id).callbackSecret})).status,401);
 assert.equal((await callback(dev.job,devReply,{workspace:'APS-Test2'})).status,404);
 assert.equal((await callback(dev.job,devReply,{returnWorkspace:'APS-Dev'})).status,404);
 assert.equal((await callback(dev.job,devReply)).status,204);
 assert.equal((await devHistory()).turns[0].reply.summary,devReply.summary);
 assert.ok(!(await history()).some(turn=>turn.id===dev.job.id));
 const devRecovered=await submit('consult','恢复开发工作区的回执',{workspaceId:'APS-Dev'});
 workerResults.set(devRecovered.job.deliveryId,verifiedWorkerReply(devRecovered.job,devReply));
 assert.equal((await devHistory(true)).turns.find(turn=>turn.id===devRecovered.job.id).reply.summary,devReply.summary);
 const multiWorkspaceArchive=await (await request(at+'/conversations',{headers:{'x-test-user':'admin'}})).json();
 assert.ok(multiWorkspaceArchive.items.some(item=>item.id===devBefore.sessionId&&item.workspaceId==='APS-Dev'));

 failDispatch=true;
 const failed=await submit('consult','测试发送异常');
 assert.equal(failed.job.code,'WORKSPACE_HTTP_404');
 assert.equal(failed.job.dispatchInfo.httpStatus,404);
 assert.equal(failed.job.dispatchInfo.traceId,undefined);
 assert.equal(failed.job.callbackInfo,undefined);
 assert.doesNotMatch(JSON.stringify(failed.job),/fixture-secret|private upstream detail/);
 timeoutDispatch=true;
 const timeout=await submit('consult','核对网络超时');
 assert.equal(timeout.job.code,'WORKSPACE_SUBMIT_UNCERTAIN');
 assert.equal(timeout.job.dispatchInfo.failure,'timeout');
 assert.equal(timeout.job.dispatchInfo.httpStatus,undefined);
 assert.ok(timeout.job.dispatchInfo.durationMs>=0);
 assert.doesNotMatch(JSON.stringify(timeout.job),/private network cause/);

 const data=JSON.parse(fs.readFileSync(path.join(db,'state.json'),'utf8'));
 const original=data.runs.find(run=>run.id===runId);
 const manualId=randomUUID(),capacityId=randomUUID(),unrelatedId=randomUUID();
 const manualAt='2090-01-01T00:00:00.000Z',capacityAt='2090-01-01T00:05:00.000Z';
 data.runs.unshift({...original,id:manualId},{...original,id:capacityId,planRevision:{label:'V1 CR1',at:capacityAt,previousRunId:manualId,actor:'https://identity#capacity.user'}},
  {...original,id:unrelatedId});
 data.urgentPlans=[{datasetId:d.id,id:'linked',planVersions:[{runId:manualId,previousRunId:saved.id,at:manualAt,actor:'https://identity#manual.user'},
  {runId:capacityId,previousRunId:manualId,at:capacityAt},{runId:unrelatedId,previousRunId:runId,at:manualAt}]}];
 fs.writeFileSync(path.join(db,'state.json'),JSON.stringify(data));
 const historyOfCapacity='/workbooks/runs/'+capacityId+'/assistant-changes';
 const inherited=await (await request(historyOfCapacity)).json();
 assert.deepEqual(inherited.changes,[
  {id:capacityId,at:capacityAt,source:'capacity',modifierUserId:'capacity.user'},
  {id:manualId,at:manualAt,source:'manual',modifierUserId:'manual.user'},
  {id:saved.id,at:saved.assistantAppliedAt,source:'assistant',modifierUserId:'admin'},
 ]);
 const manual=await (await request(historyOfCapacity+'?changeId='+manualId)).json();
 assert.equal(manual.source,'manual');
 assert.match(manual.findings[0],/手工采用/);
 assert.equal((await request(historyOfCapacity+'?changeId='+unrelatedId)).status,404);
});

test('restart resumes the approved plan and replays its saved result without a second solve',async t=>{
 for(const committed of [false,true]){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aps-plan-resume-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const jobs=path.join(dir,'aps-assistant');fs.mkdirSync(jobs);
  const approvalId=randomUUID(),proposalId=randomUUID(),at=new Date().toISOString();
  const identity={runId:'BASE',fingerprint:'FROZEN'},executionPlan={priorityDemandIds:['N2'],keepDeliveryDemandIds:[]};
  const reply={state:'replan',summary:'按原分析先排 N2。',findings:[],recommendations:[],executionPlan};
  const approved={id:approvalId,approvalId,proposalId,identity,mode:'apply-plan',status:'calculating',actor:'admin',reply,
   targets:['N2'],allowMove:true,confirmedAt:at,executionStartedAt:at,executionAttempts:1,localExecution:true};
  const file=id=>path.join(jobs,id+'.json');
  fs.writeFileSync(file(proposalId),JSON.stringify({id:proposalId,identity,mode:'plan',status:'completed',actor:'admin',targets:['N2'],allowMove:true,reply}));
  fs.writeFileSync(file(approvalId),JSON.stringify(approved));
  const result={state:'updated',summary:'已排入并校验通过',runId:'NEW',applied:true,findings:[],recommendations:[]};
  let executions=0;
  const assistant=createWorkbookAssistant({dataDir:dir,env:{APS_DIALOG_WORKSPACE_ID:'APS-Test2',APS_DIALOG_RETURN_WORKSPACE_ID:'APS-Test2',
   APS_DIALOG_API_KEY:'fixture',PRAETOR_API_URL:'https://example.test'},authorize(){},async runPlan(_ctx,job){
    executions++;assert.deepEqual(job.executionPlan,executionPlan);return result;
   }});
  assistant.register(express.Router(),{readRun:id=>id==='BASE'?{result:{demandResults:[{id:'N2',status:'unplanned'}]}}:
   {assistantOutcome:result,finishedAt:at},readMetadata:()=>({runs:committed?[{id:'NEW',assistantJobId:approvalId}]:[]})});
  await new Promise(resolve=>setImmediate(resolve));
  await new Promise(resolve=>setImmediate(resolve));
  const after=JSON.parse(fs.readFileSync(file(approvalId),'utf8'));
  assert.equal(after.status,'completed');
  assert.equal(after.reply.runId,'NEW');
  assert.equal(after.replyStats.creditsUsed,0);
  assert.equal(executions,committed?0:1);
 }
});
