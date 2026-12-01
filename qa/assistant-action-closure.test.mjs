import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {randomUUID,createHmac} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {Worker} from 'node:worker_threads';
import express from 'express';
import {requestedGradePolicy,gradePriority,gradeComparison} from '../server/workbook-assistant-priority.mjs';
import {createRulesLibrary} from '../server/rules-library.mjs';
import {createWorkbookAssistant,assistantCallbackPath} from '../server/workbook-assistant.mjs';
import {executeAssistantPlan} from '../server/workbook-assistant-plan.mjs';
import {createWorkbookRouter} from '../server/workbook-router.mjs';
import {calculateWorkbook} from '../server/workbook-plan.mjs';
import {refreshDerived,hash} from '../server/workbook-model.mjs';
import {dayFixture} from './urgent-day-fixture.mjs';
import {urgentFixture} from './urgent-order-fixture.mjs';

const question='需求计划中的客户等级代表排序优先级，甲级优先于乙级优先于丙级，请根据这条规则重排当前计划，并且分析对于现有规则集的影响。';
const policy={kind:'customer-grade',gradeOrder:['甲级','乙级','丙级']};
function fixture(minute=false){
 const input=minute?urgentFixture():dayFixture(),selection={startDay:1,endDay:2,currentDay:1};
 if(minute)input.tables['生产班次'][0]['结束分钟偏移']='2100';
 const template=input.tables['客户与交付'][0];
 input.tables['客户与交付']=policy.gradeOrder.map((grade,i)=>({...template,'客户编号':'C'+i,'客户等级':grade,'服务优先级':String(i+1)}));
 for(const row of input.tables['每日需求']){
  row['客户编号']=row['需求编号']==='N2'?'C0':row['需求编号']==='N3'?'C1':'C2';
  row['客户等级']=row['需求编号']==='N2'?'甲级':row['需求编号']==='N3'?'乙级':'丙级';
 }
 for(const resource of input.tables['设备与工装'].filter(r=>r['资源类别']==='设备'))resource['标准日产能千克']=minute?'12':'6';
 refreshDerived(input,1);
 return {input,selection,plan:calculateWorkbook(input,selection,'baseline')};
}
const change=()=>({action:'create',category:'strategy',title:'等级优先场景按甲、乙、丙级依次尝试需求。',
 description:['本次按客户等级顺序尝试，仍须满足设备、人员和物料等硬约束。'],scope:'仅本次合成等级优先场景。',
 rationale:'用户已经明确客户等级的排序含义。',impact:'可能提高甲级覆盖，同时减少丙级覆盖。',
 acceptance:['只有一个位置时，甲级先于丙级取得位置；丙级仍保留为未排。'],conflictsWith:[]});

test('mixed task intent is bounded, grade data is checked and priority comparison cannot trade a higher grade for lower grades',()=>{
 assert.deepEqual(requestedGradePolicy(question),policy);
 for(const text of ['甲级优先于乙级优先于丙级，请只分析，不重排。','客户优先级是什么意思？','如果甲级优先于乙级优先于丙级，可否重排？'])assert.equal(requestedGradePolicy(text),null,text);
 const {input,plan}=fixture();assert.deepEqual(gradePriority(input,plan,policy).order,['N2','N3','N1']);
 const upgraded={...plan,demandResults:plan.demandResults.map(d=>({...d,status:d.id==='N1'?'unplanned':'scheduled'}))};
 assert.ok(gradeComparison(input,plan,upgraded,policy).improvement>0);
 input.tables['每日需求'][1]['客户等级']='丙级';assert.throws(()=>gradePriority(input,plan,policy),/不一致/);
});

test('older proposals retain their authored scenarios as examples and still require explicit confirmation',()=>{
 const library=createRulesLibrary(),revision=library.snapshot().revision,normalized=library.normalizeChanges([change()],revision);
 assert.match(normalized[0].examples[0],/只有一个位置/);assert.equal(library.listRules().total,84);
 assert.throws(()=>library.normalizeChanges([{...change(),examples:[]}],revision),/1至2/);
});


async function appFixture(t,minute=false){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aps-action-closure-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const {input,selection,plan}=fixture(minute),db=path.join(dir,'workbooks'),runId=randomUUID();fs.mkdirSync(db);
 fs.writeFileSync(path.join(db,'input.json.gz'),gzipSync(JSON.stringify(input)));
 fs.writeFileSync(path.join(db,'state.json'),JSON.stringify({datasets:[{id:input.id,versions:[{id:input.id,version:input.version,ref:'input.json.gz'}]}],previews:[],records:[],
  runs:[{id:runId,datasetId:input.id,version:input.version,inputRef:'input.json.gz',inputHash:hash(input),resultHash:hash(plan),status:plan.status,selection,result:plan}]}));
 const stateFile=path.join(db,'state.json'),before=fs.readFileSync(stateFile),calls=[],orders=[],workerOptions=[],secrets=new Map();
 let prior;
 const assistant=createWorkbookAssistant({dataDir:dir,workspaceRoot:dir,env:{PRAETOR_API_URL:'https://example.test',PRAETOR_WORKSPACE_ID:'APS-Test2',
  APS_DIALOG_WORKSPACE_ID:'APS-Test2',APS_DIALOG_RETURN_WORKSPACE_ID:'APS-Test2',APS_DIALOG_API_KEY:'test-worker'},
  authorize(req,res,next){req.apsAssistant={actor:req.get('x-test-user')||'admin',role:req.get('x-test-user')==='query'?'query':'admin'};next();},
  fetchRun:async(url,options)=>{
   if(!options.method)return Response.json(prior);
   const call=JSON.parse(options.body);calls.push(call);secrets.set(call.correlationId,call.callbackSecret);
   return Response.json({id:'dlv_'+calls.length},{status:201});
  },runPlan:executeAssistantPlan});
 const app=express();app.post(assistantCallbackPath,express.raw({type:'application/json'}),assistant.callback);app.use(express.json());
 app.use('/workbooks',createWorkbookRouter({dataDir:dir,workbookAssistant:assistant,permission:()=> (_req,_res,next)=>next(),actorKey:req=>req.apsAssistant?.actor||'admin',requestId:()=>randomUUID(),
  workerFactory:workerData=>{orders.push(workerData.strategy);workerOptions.push(workerData);return new Worker(new URL('../server/calculation-worker.mjs',import.meta.url),{workerData});}}));
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
 t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
 const origin='http://127.0.0.1:'+server.address().port;
 const identity=(await (await fetch(origin+'/workbooks/equipment/context?request='+encodeURIComponent(JSON.stringify({datasetId:input.id,version:input.version,runId})))).json()).identity;
 let selectedIdentity=identity;
 const post=(body,user='admin')=>fetch(origin+'/workbooks/assistant/turns',{method:'POST',headers:{'content-type':'application/json','x-test-user':user},body:JSON.stringify({identity:selectedIdentity,...body})});
 const history=async(user='admin',recover=false)=>(await (await fetch(origin+'/workbooks/assistant/history?identity='+encodeURIComponent(JSON.stringify(identity))+(recover?'&recover=1':''),{headers:{'x-test-user':user}})).json()).turns;
 const callback=async(job,reply)=>{
  const delivery='receipt-'+job.id,raw=JSON.stringify({correlationId:job.id,workspaceId:'APS-Test2',returnTo:{workspaceId:'APS-Test2'},text:JSON.stringify(reply)});
  const signature=createHmac('sha256',secrets.get(job.id)).update(delivery+'.'+raw).digest('hex');
  return fetch(origin+assistantCallbackPath,{method:'POST',headers:{'content-type':'application/json','x-praetor-event':'run.completed','x-praetor-delivery':delivery,'x-praetor-signature':'sha256='+signature},body:raw});
 };
 const wait=async(id,user='admin')=>{
  for(let n=0;n<160;n++){const job=(await history(user)).find(j=>j.id===id);if(['completed','failed'].includes(job?.status))return job;await new Promise(r=>setTimeout(r,30));}
  assert.fail('real solver did not finish');
 };
 const select=async id=>{selectedIdentity=(await (await fetch(origin+'/workbooks/equipment/context?request='+encodeURIComponent(JSON.stringify({datasetId:input.id,version:input.version,runId:id})))).json()).identity;};
 return {dir,db,input,runId,identity,stateFile,before,calls,orders,workerOptions,post,history,callback,wait,select,setPrior:value=>{prior=value;},assistant};
}

test('mixed rule request runs the real solver, reports partial grade coverage, and separately confirms knowledge and the exact candidate',async t=>{
 const f=await appFixture(t),id=randomUUID();
 const response=await f.post({id,mode:'rule',text:question});assert.equal(response.status,202);const job=await response.json();
 assert.match(f.calls[0].prompt,/实际试排/);assert.doesNotMatch(f.calls[0].prompt,/"N1"|"N2"|"N3"/);
 await f.callback(job,{state:'proposal',summary:'按客户等级优先试排，并审阅一条规则。',findings:['明确甲、乙、丙的顺序。'],ruleChanges:[change()]});
 const completed=await f.wait(id);assert.equal(completed.reply.state,'proposal');assert.equal(completed.reply.planTrial.status,'passed',JSON.stringify(completed));
 assert.deepEqual(f.orders,[['N2','N3','N1']]);
 const before=completed.reply.planTrial.comparison.before,after=completed.reply.planTrial.comparison.after;
 assert.equal(before[0].scheduled,0);assert.equal(after[0].scheduled,1);assert.equal(after[2].unplanned,1);
 assert.deepEqual(fs.readFileSync(f.stateFile),f.before,'trial must never replace the original plan');
 const rulesFile=path.join(f.dir,'rules-knowledge','confirmed-changes.json');assert.equal(fs.existsSync(rulesFile),false);
 assert.equal((await f.post({id:randomUUID(),mode:'apply-plan',proposalId:id},'query')).status,403);
 const ruleResponse=await f.post({id:randomUUID(),mode:'apply',proposalId:id});assert.equal(ruleResponse.status,202);const confirmation=await ruleResponse.json();
 await f.callback(confirmation,{state:'applied',summary:'确认原规则文字。'});
 assert.equal(fs.existsSync(rulesFile),true);assert.deepEqual(fs.readFileSync(f.stateFile),f.before);
 const appliedResponse=await f.post({id:randomUUID(),mode:'apply-plan',proposalId:id});assert.equal(appliedResponse.status,202,JSON.stringify(await appliedResponse.clone().json()));
 const applied=await f.wait((await appliedResponse.json()).id);assert.equal(applied.reply.state,'updated',JSON.stringify(applied));
 assert.equal(applied.text,'采用建议的试排结果，更新当前计划。');
 const approvalFile=path.join(f.dir,'aps-assistant',applied.id+'.json'),approvalRecord=JSON.parse(fs.readFileSync(approvalFile));
 assert.deepEqual(approvalRecord.targets,['N2','N3','N1']);
 approvalRecord.text='确认调整排程 · N2、N3、N1';fs.writeFileSync(approvalFile,JSON.stringify(approvalRecord));
 assert.equal((await f.history()).find(turn=>turn.id===applied.id).text,'采用建议的试排结果，更新当前计划。');
 assert.equal(JSON.parse(fs.readFileSync(approvalFile)).text,approvalRecord.text,'legacy history is projected without rewriting the audit record');
 assert.equal(f.calls.length,2,'adopting a computed candidate must not call the LLM again');
 assert.equal(f.orders.length,1,'reuse the exact independently verified preview, rather than solving again');
 const state=JSON.parse(fs.readFileSync(f.stateFile,'utf8'));assert.equal(state.runs.length,2);
 const saved=state.runs.find(r=>r.id===applied.reply.runId);assert.equal(saved.result.verification.status,'pass');
 assert.equal(saved.result.demandResults.find(d=>d.id==='N2').status,'scheduled');
 assert.equal(saved.result.demandResults.find(d=>d.id==='N1').status,'unplanned');
 assert.equal((await f.post({id:randomUUID(),mode:'apply-plan',proposalId:id})).status,409);
});

test('an in-flight old reply rejected by an upgrade can recover its complete proposal without another model request or production plan write',async t=>{
 const f=await appFixture(t),id=randomUUID(),response=await f.post({id,mode:'rule',text:question}),job=await response.json();
 const file=path.join(f.dir,'aps-assistant',id+'.json'),stored=JSON.parse(fs.readFileSync(file,'utf8'));
 delete stored.responseContractRevision;stored.status='completed';stored.code='RULE_CHANGE_INPUT';stored.reply={state:'blocked',summary:'业务例子须提供1至6条完整说明。',findings:[],recommendations:[]};
 fs.writeFileSync(file,JSON.stringify(stored));
 f.setPrior({id:job.deliveryId,workspaceId:'APS-Test2',status:'completed',completedAt:new Date().toISOString(),
  returnTo:{workspaceId:'APS-Test2',appId:'fixture',path:assistantCallbackPath,correlationId:id},
  result:JSON.stringify({state:'proposal',summary:'完整的原始规则提案。',ruleChanges:[change()]})});
 await f.history('admin',true);const recovered=await f.wait(id);
 assert.equal(recovered.reply.state,'proposal');assert.equal(recovered.reply.planTrial.status,'passed');
 assert.match(recovered.reply.ruleChanges[0].examples[0],/只有一个位置/);assert.equal(f.calls.length,1);
 assert.deepEqual(fs.readFileSync(f.stateFile),f.before);
 assert.equal(JSON.parse(fs.readFileSync(file)).responseContractRevision,2);
});

test('read-only users retain a reviewable rule proposal and receive a concrete permission reason instead of triggering the solver',async t=>{
 const f=await appFixture(t),id=randomUUID(),response=await f.post({id,mode:'rule',text:question},'query'),job=await response.json();
 await f.callback(job,{state:'proposal',summary:'待审阅的排序规则。',ruleChanges:[change()]});
 const completed=await f.wait(id,'query');assert.equal(completed.reply.state,'proposal');assert.equal(completed.reply.planTrial.status,'blocked');
 assert.match(completed.reply.planTrial.summary,/无排程维护权限/);assert.equal(f.orders.length,0);assert.deepEqual(fs.readFileSync(f.stateFile),f.before);
});

test('adopting the candidate first still permits confirmation of that same rule proposal, without permitting unrelated source changes',async t=>{
 const f=await appFixture(t),id=randomUUID(),job=await (await f.post({id,mode:'rule',text:question})).json();
 await f.callback(job,{state:'proposal',summary:'先试排，再分别确认。',ruleChanges:[change()]});await f.wait(id);
 const adopted=await f.post({id:randomUUID(),mode:'apply-plan',proposalId:id});assert.equal(adopted.status,202);
 const done=await f.wait((await adopted.json()).id);assert.equal(done.reply.state,'updated');await f.select(done.reply.runId);
 const approved=await f.post({id:randomUUID(),mode:'apply',proposalId:id});assert.equal(approved.status,202,JSON.stringify(await approved.clone().json()));
 await f.callback(await approved.json(),{state:'applied',summary:'确认同一输入和原提案。'});
 assert.equal(fs.existsSync(path.join(f.dir,'rules-knowledge','confirmed-changes.json')),true);
 const state=JSON.parse(fs.readFileSync(f.stateFile));state.runs.push({...state.runs.at(-1),id:randomUUID(),assistantJobId:undefined,assistantParentRunId:undefined});
 fs.writeFileSync(f.stateFile,JSON.stringify(state));await f.select(state.runs.at(-1).id);
 assert.equal((await f.post({id:randomUUID(),mode:'apply',proposalId:id})).status,409);
});

test('minute trials carry grade order into actual shift backfill and preserve a fully covered plan when coverage cannot improve',async t=>{
 const f=await appFixture(t,true),id=randomUUID(),job=await (await f.post({id,mode:'rule',text:question})).json();
 await f.callback(job,{state:'proposal',summary:'按等级实际试排分钟计划。',ruleChanges:[change()]});
 const completed=await f.wait(id);assert.equal(completed.reply.planTrial.status,'not-improved',JSON.stringify(completed));
 assert.equal(f.workerOptions[0].gradePriorityBackfill,true);
 assert.equal(completed.reply.planTrial.comparison.after[0].scheduled,1);assert.deepEqual(f.orders,[['N2','N3','N1']]);
 assert.deepEqual(fs.readFileSync(f.stateFile),f.before);
});

test('open questions and follow-ups retain conversation context without requiring grade wording, demand numbers or a rule proposal',async t=>{
 const f=await appFixture(t);
 for(const [mode,text,summary] of [
  ['consult','这份计划为什么安排得不均衡？','本次可以结合设备占用和交付窗口分析负荷分布。'],
  ['rule','如果保持已排任务不动，哪种办法更稳妥？','可以先评估保留已排任务的补排方式及其适用范围。'],
  ['plan','能否减少换型清洗？我还想对比不同办法。','可以比较同品相邻安排与原顺序的清洗影响，先核对可调整范围。']]){
  const id=randomUUID(),response=await f.post({id,mode,text});assert.equal(response.status,202);const job=await response.json();
  assert.match(f.calls.at(-1).prompt,/自由提问、继续追问/);
  const envelope=JSON.parse(f.calls.at(-1).prompt.split('\n').at(-1));
  const packet=JSON.parse(fs.readFileSync(path.join(f.dir,envelope.contextRef.path)));
  assert.equal(packet.planRequest,undefined);
  if(f.calls.length>1){assert.equal(packet.previous.length,f.calls.length-1);assert.ok(packet.previous[0].reference);}
  await f.callback(job,{state:'answer',summary,findings:['依据当前冻结排程中的实际任务安排。']});
  const answer=await f.wait(id);assert.equal(answer.reply.state,'answer');assert.equal(answer.reply.summary,summary);
  assert.equal(answer.reply.planTrial,undefined);assert.equal(answer.reply.ruleChanges,undefined);
 }
 assert.equal(f.orders.length,0);assert.deepEqual(fs.readFileSync(f.stateFile),f.before);
});
