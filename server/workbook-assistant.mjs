import {createRuleReviews,pendingRuleReview} from './rule-reviews.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {historyUserId} from './workbook-history-details.mjs';
import {createHash,createHmac,randomBytes,randomUUID,timingSafeEqual} from 'node:crypto';
import {praetorActor,readPraetorIdentityConfig,requireHuman} from '@praetor/lite-app-server';
import {openStore,subjectKey} from './auth/store.mjs';
import {isTrustedWrite} from './write-request.mjs';
import {workbookDateLabel,assistantInstruction,assistantPacket,assistantReply} from './workbook-assistant-contract.mjs';
import {prepareAssistantContext,assistantWorkspaceFile} from './workbook-assistant-context.mjs';
import {assistantExecutionPlan,assistantPlanProtection} from './workbook-assistant-plan.mjs';
import {createWorkbookQueryReader,workbookQueryBoundContext} from './workbook-query-report-context.mjs';
import {demandDeliveryEvidence,demandDeliveryExplanation} from './workbook-delivery-summary.mjs';
import {assistantConfig} from './companion/operations.mjs';
import {readAssistantImages} from './workbook-assistant-images.mjs';
import {approvesPreviousPlan,requestsImmediatePlan} from '../src/lib/assistant-plan-intent.ts';
import {currentWorkbookRuns,workbookPlanId} from './workbook-read-metadata.mjs';
import {workspaceRoles} from './collaboration-business-content.mjs';
import {createRulesLibrary} from './rules-library.mjs';
import {requestedGradePolicy,gradePriority} from './workbook-assistant-priority.mjs';

export const assistantCallbackPath='/praetor/agent-result';
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const busy=new Set(['submitting','waiting','unconfirmed','calculating']);
const awaitingResult=new Set(['submitting','waiting','unconfirmed']);
const deliveryPattern=/^dlv_[\w-]{1,120}$/;
const recoverableModes=new Set(['consult','plan','rule','apply','apply-plan','direct-plan']);
const retryablePlanErrors=new Set(['PLAN_INTERRUPTED','PLAN_EXECUTION_FAILED']);
const problem=(status,code,message)=>Object.assign(Error(message),{status,code});
const key=(...items)=>createHash('sha256').update(JSON.stringify(items)).digest('hex');
const time=()=>new Date().toISOString();
const effects={consult:['answer','blocked'],plan:['answer','replan','blocked'],'apply-plan':['replan','blocked'],'direct-plan':['replan','blocked'],rule:['proposal','answer','blocked'],apply:['applied','blocked']};
const demandTokens=text=>new Set(text.toUpperCase().match(/[A-Z0-9][A-Z0-9_-]*/g));
const legacySchemaReply=job=>job?.mode==='rule'&&job.status==='completed'&&job.code==='RULE_CHANGE_INPUT'&&!job.responseContractRevision;

function runStatistics(event={},sentAt,receivedAt){
 const timestamp=value=>typeof value==='string'?Date.parse(value):NaN;
 const nonNegative=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0?value:undefined;
 const completed=timestamp(event.completedAt),started=timestamp(event.startedAt);
 const submitted=timestamp(event.createdAt),localStart=timestamp(sentAt),localEnd=timestamp(receivedAt);
 const durationMs=nonNegative(event.durationMs)??nonNegative(event.done?.durationMs)??nonNegative(completed-started);
 const elapsedMs=nonNegative(completed-(Number.isFinite(submitted)?submitted:localStart))??nonNegative(localEnd-localStart);
 const creditsUsed=nonNegative(event.creditsUsed)??nonNegative(event.done?.creditsUsed)??nonNegative(event.usage?.creditsUsed)??nonNegative(event.usage?.credits_used);
 const model=[event.model,event.done?.model,event.usage?.model].find(value=>typeof value==='string'&&
  /^(?!(?:ak|sk)[_-])[a-z\d][a-z\d._:/-]{0,99}$/i.test(value));
 const tokens=(...fields)=>{
  for(const source of [event.usage,event.done?.usage,event.done,event]){
   for(const field of fields)if(Number.isSafeInteger(source?.[field])&&source[field]>=0)return source[field];
  }
 };
 return {durationMs,elapsedMs,creditsUsed,model,totalTokens:tokens('totalTokens','total_tokens'),
  inputTokens:tokens('inputTokens','input_tokens','promptTokens','prompt_tokens'),
  outputTokens:tokens('outputTokens','output_tokens','completionTokens','completion_tokens')};
}

function planTargets(demands,text){
 const byId=new Map(demands.map(demand=>[demand.id.toUpperCase(),demand.id]));
 const prefixes=new Set(),numericLengths=new Set(),aliases=new Map();
 for(const [code,id] of byId){
  const match=code.match(/^([A-Z][A-Z_-]*)(\d+)$/);
  if(!match)continue;
  const [,prefix,number]=match;
  prefixes.add(prefix);
  if(number.length>=3){
   numericLengths.add(number.length);
   aliases.set(number,aliases.has(number)?null:id);
  }
 }
 const targets=new Set(),unresolved=[];
 for(const token of demandTokens(text)){
  const exact=byId.get(token);
  if(exact){targets.add(exact);continue;}
  const alias=aliases.get(token);
  if(alias){targets.add(alias);continue;}
  if(/^\d+$/.test(token)&&numericLengths.has(token.length)||prefixes.has(token.match(/^([A-Z][A-Z_-]*)\d+$/)?.[1]))unresolved.push(token);
 }
 for(const match of text.toUpperCase().matchAll(/([A-Z][A-Z_-]*\d+)((?:\s*(?:、|，|,|和|与|及)\s*\d+(?![A-Z0-9_-]|\s*(?:天|日|月|年|小时|分钟|公斤|千克|吨|%|％)))+)/g)){
  const [,anchor,suffixes]=match;
  if(!byId.has(anchor))continue;
  const digits=anchor.match(/\d+$/)[0];
  for(const suffix of suffixes.match(/\d+/g)){
   if(suffix.length>=digits.length)continue;
   const expanded=anchor.slice(0,-suffix.length)+suffix,id=byId.get(expanded);
   if(id)targets.add(id);else unresolved.push(expanded);
  }
 }
 if(unresolved.length)throw problem(422,'ASSISTANT_DEMAND_UNRESOLVED','这些需求编号不在当前排程中或不唯一，请核对后填写完整编号：'+unresolved.join('、'));
 return [...targets];
}

function assistantWorkers(env){
 const workers=new Map();
 if(!env.PRAETOR_API_URL)return workers;
 const url=new URL(env.PRAETOR_API_URL);
 if(!['https:','http:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)return workers;
 const basePath=(env.PRAETOR_BASE_PATH||'').replace(/^\/+|\/+$/g,'');
 const pathname=url.pathname.replace(/\/+$/,'');
 if(basePath&&!pathname.endsWith('/'+basePath))url.pathname=pathname+'/'+basePath;
 const caller=env.PRAETOR_WORKSPACE_ID||env.APS_DIALOG_RETURN_WORKSPACE_ID;
 const prefixes=['APS_DIALOG',...(env.APS_DIALOG_TARGET_PREFIXES||'').split(',').map(prefix=>prefix.trim()).filter(prefix=>/^APS_DIALOG_[A-Z0-9_]+$/.test(prefix))];
 for(const prefix of prefixes){
  const workspace=env[prefix+'_WORKSPACE_ID'],secret=env[prefix+'_API_KEY'],returnWorkspace=env[prefix+'_RETURN_WORKSPACE_ID'];
  if(/^APS-[\w-]{1,80}$/.test(workspace||'')&&secret&&caller&&returnWorkspace===caller&&!workers.has(workspace))
   workers.set(workspace,{workspace,secret,returnWorkspace,url:url.href.replace(/\/+$/,'')});
 }
 return workers;
}

export function createWorkbookAssistant({dataDir,env=process.env,fetchRun=fetch,authorize,runPlan,workspaceRoot='/workspace',rulesLibrary=createRulesLibrary({dataDir}),permissions}){
 const dir=path.join(dataDir,'aps-assistant'),listeners=new Map();
 let workers=new Map();
 try{workers=assistantWorkers(env);}catch{/* Surface invalid configuration through status. */}
 const legacyWorkspace=env.APS_DIALOG_WORKSPACE_ID||'APS-Test2';
 const defaultWorkspace=[env.APS_DIALOG_DEFAULT_WORKSPACE_ID,legacyWorkspace,...workers.keys()].find(id=>workers.has(id))||legacyWorkspace;
 const workspaceIds=[...new Set([defaultWorkspace,...workspaceRoles.map(role=>role.id),...workers.keys()])];
 const identity=authorize?true:readPraetorIdentityConfig(env);
 const store=identity&&!authorize?openStore(dataDir):null;
 const configured=!!workers.size&&!!identity&&env.PRAETOR_APP_MODE!=='dev';
 let signatureSecret;
 if(configured){
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const secretFile=path.join(dir,'callback-key');
  try{fs.writeFileSync(secretFile,randomBytes(32).toString('hex'),{mode:0o600,flag:'wx'});}
  catch(error){if(error.code!=='EEXIST')throw error;}
  signatureSecret=fs.readFileSync(secretFile,'utf8');
 }
 let workbook,readContext;
 const jobWorkspace=job=>job.workspaceId||legacyWorkspace;
 const sessionKey=(workspace,actor,ref,planId)=>'aps-plan-'+key(workspace,actor,ref.datasetId,ref.version,planId);
 const channel=job=>job.sessionId||sessionKey(jobWorkspace(job),job.actor,job.identity,
  workbookPlanId(workbook.readMetadata().runs.find(run=>run.id===job.identity.runId)||{id:job.identity.runId}));
 const file=id=>path.join(dir,id+'.json');
 function read(id){
  if(typeof id!=='string'||!uuid.test(id))return;
  try{return JSON.parse(fs.readFileSync(file(id),'utf8'));}
  catch(error){if(error.code!=='ENOENT')throw error;}
 }
 const conversationText=({mode,proposalId,text})=>mode==='apply-plan'&&proposalId&&/^确认调整排程\s*·/.test(text)?'采用建议的试排结果，更新当前计划。':text;
 const visible=({id,workspaceId,mode,status,createdAt,updatedAt,text,identity,reply,code,deliveryId,receipt,proposalId,confirmedAt,allowMove,targets,imageFiles,dispatchInfo,callbackInfo,resultRecovery,replyStats,localExecution,executionPhase,ruleReview})=>
  ({id,workspaceId:workspaceId||legacyWorkspace,mode,status,createdAt,updatedAt,text:conversationText({mode,proposalId,text}),sourceRunId:identity.runId,reply,code,deliveryId,receipt,proposalId,confirmedAt,allowMove:mode==='plan'?allowMove:undefined,
   targets:mode==='plan'||mode==='direct-plan'?targets:undefined,imageFiles,dispatchInfo,callbackInfo,recoveredAt:resultRecovery?.at,
   localExecution,executionPhase,ruleReview,replyStats:replyStats??(reply?runStatistics({completedAt:resultRecovery?.completedAt},createdAt,callbackInfo?.at):undefined)});
 function save(job){
  if(permissions&&pendingRuleReview(job)&&!job.ruleReview)job.ruleReview={status:'pending',submittedAt:job.createdAt};
  const previous=permissions&&job.mode==='rule'?read(job.id):undefined;
  if(previous?.ruleReview&&['approved','cancelled'].includes(previous.ruleReview.status)&&!['approved','cancelled'].includes(job.ruleReview?.status))job={...job,ruleReview:previous.ruleReview,reply:{...job.reply,...(previous.reply?.ruleLibrary?{ruleLibrary:previous.reply.ruleLibrary}:{})}};
  job.updatedAt=time();
  const tmp=file(job.id)+'.'+randomUUID()+'.tmp';
  try{fs.writeFileSync(tmp,JSON.stringify(job),{mode:0o600,flag:'wx'});fs.renameSync(tmp,file(job.id));}
  finally{fs.rmSync(tmp,{force:true});}
  for(const listener of listeners.get(channel(job))||[])listener(visible(job));
  return job;
 }
 function planSession(actor,{identity,run},workspace){
  const planId=workbookPlanId(run),revisions=workbook.readMetadata().runs.filter(r=>
   r.datasetId===run.datasetId&&r.version===run.version&&workbookPlanId(r)===planId);
  return {id:sessionKey(workspace,actor,identity,planId), actor, workspace, identity, ids:new Set(revisions.map(r=>r.id)), current:currentWorkbookRuns(revisions)[0]};
 }
 function session({id,actor,workspace,identity,ids}){
  return fs.readdirSync(dir).filter(name=>name.endsWith('.json')).map(name=>read(name.slice(0,-5)))
   .filter(j=>j?.actor===actor&&jobWorkspace(j)===workspace&&(j.sessionId===id||!j.sessionId&&j.identity.datasetId===identity.datasetId&&
    j.identity.version===identity.version&&ids.has(j.identity.runId))).sort((a,b)=>a.createdAt.localeCompare(b.createdAt));
 }
 const status=(workspace=defaultWorkspace)=>!workers.has(workspace)?{available:false,code:'WORKSPACE_LINK_REQUIRED',message:'所选工作区尚未接通排程助手。'}
  :!identity?{available:false,code:'MANAGED_IDENTITY_REQUIRED',message:'请为此应用启用托管身份后使用 AI 助手。'}
  :env.PRAETOR_APP_MODE==='dev'?{available:false,code:'INACTIVE_RETURN_TARGET',message:'工作区回执由平台发往正式应用。当前预览可查看窗口。'}
  :{available:true,code:'READY',message:'已配置所选工作区通道。'};
 const requireConnection=(workspace=defaultWorkspace)=>{
  const s=status(workspace);
  if(!s.available)throw problem(503,s.code,s.message);
  return workers.get(workspace);
 };
 const actorMiddleware=praetorActor({env});
 const conversationPrincipal=(req,res,next)=>{
  if(permissions)return permissions.principal(req,res,next);
  if(!identity)return res.status(503).json({error:'MANAGED_IDENTITY_REQUIRED',message:'请从已登录的 APS 应用入口查看排程对话。'});
  return authorize?authorize(req,res,next):actorMiddleware(req,res,()=>{
   try{
    const person=requireHuman(req),actor=subjectKey(person),member=store.member(actor);
    if(member?.status!=='active')throw problem(403,'ASSISTANT_MEMBER_REQUIRED','当前账号还未加入此应用的 AI 助手成员。');
    req.apsAssistant={actor,role:member.role,name:person.displayName||member.name};next();
   }catch(error){res.status(error.status||403).json({error:error.code||'ASSISTANT_USER_REQUIRED',message:error.code?error.message:'请使用已授权的账号登录。'});}
  });
 };
 const principal=(req,res,next)=>{
  if(!configured){const s=status();return res.status(503).json({error:s.code,message:s.message});}
  return conversationPrincipal(req,res,next);
 };
 function conversations(user,selectedId){
  const {actor,role}=user;
  let files;
  try{files=fs.readdirSync(dir);}catch(error){if(error.code==='ENOENT')return [];throw error;}
  const {datasets,runs}=workbook.readMetadata();
  const datasetById=new Map(datasets.map(dataset=>[dataset.id,dataset]));
  const runById=new Map(runs.map(run=>[run.id,run]));
  const archive=new Map();
  for(const name of files){
   if(!name.endsWith('.json'))continue;
   const job=read(name.slice(0,-5));
   if(typeof job?.actor!=='string'||!job.actor||!job.identity||(role!=='admin'&&job.actor!==actor))continue;
   const {datasetId,version,runId}=job.identity;
   const planId=workbookPlanId(runById.get(runId)||{id:runId});
   const owner=job.actor,workspaceId=jobWorkspace(job);
   const id=job.sessionId||sessionKey(workspaceId,owner,job.identity,planId);
   if(selectedId&&id!==selectedId)continue;
   const archiveKey=key(owner,id);
   const conversation=archive.get(archiveKey)||{id,workspaceId,account:{id:key(owner),username:owner.slice(owner.lastIndexOf('#')+1),own:owner===actor},
    datasetId,datasetName:datasetById.get(datasetId)?.name||datasetId,
    version,runId:planId,startedAt:job.createdAt,updatedAt:job.updatedAt||job.createdAt,turns:[]};
   conversation.turns.push(visible(job));
   if(job.createdAt<conversation.startedAt)conversation.startedAt=job.createdAt;
   if((job.updatedAt||job.createdAt)>conversation.updatedAt)conversation.updatedAt=job.updatedAt||job.createdAt;
   archive.set(archiveKey,conversation);
  }
  return [...archive.values()].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
 }
 const rights=(user,mode)=>permissions?(mode==='apply'?!!permissions.canOperate(user.actor):true):mode==='apply'?user.role==='admin':['plan','apply-plan'].includes(mode)?['admin','planner','supervisor'].includes(user.role):true;
 const api=fn=>(req,res,next)=>Promise.resolve().then(()=>fn(req,res)).catch(error=>{
  if(res.headersSent)return next(error);
  res.status(error.status||500).json({error:error.code||'ASSISTANT_ERROR',message:error.status?error.message:'AI 助手暂时无法处理，请查看诊断信息。'});
 });
 const context=(ref,req)=>workbookQueryBoundContext(workbook,ref,workbook.actorKey(req),readContext);
 function evidence(v,text,targets){
  const p=v.run.result,demands=p.demandResults||[],requested=new Set(targets);
  const words=demandTokens(text);
  const named=demands.filter(r=>requested.has(r.id)||words.has(r.id.toUpperCase()));
  const selected=named.length?named:[...demands.filter(r=>r.status!=='scheduled'),...demands.filter(r=>r.status==='scheduled'&&r.lateDays>0),...demands.filter(r=>r.status==='scheduled'&&!(r.lateDays>0))].slice(0,12);
  const selectedIds=new Set(selected.slice(0,8).map(r=>r.id));
  const tasks=(p.tasks||[]).filter(task=>(task.demandIds||[task.orderId]).some(id=>selectedIds.has(id)));
  const index=demandDeliveryEvidence(v.input,p);
  const counts=new Map();
  for(const finding of p.findings||[]){const code=finding.code||'未分类';counts.set(code,(counts.get(code)||0)+1);}
  const summary={selected:demands.length,scheduled:demands.filter(r=>r.status==='scheduled').length,
   late:demands.filter(r=>r.status==='scheduled'&&r.lateDays>0).length,algorithm:p.solver?.optimizationAlgorithm?.name||p.solver?.actual||null,
   findings:Object.fromEntries(counts)};
  return {...summary,policy:{startDay:v.run.selection.startDay,endDay:v.run.selection.endDay,maxLateDays:v.run.selection.maxLateDays,
   frozenCapacityScenario:Boolean(v.input.scenarioConditions),
   allowDemandMerge:v.run.selection.allowDemandMerge===true,allowShiftBackfill:v.run.selection.allowShiftBackfill!==false},
   independentCheck:p.verification&&{status:p.verification.status,scope:p.verification.scope,notChecked:p.verification.notChecked,
    issues:p.verification.issues?.slice(0,5).map(issue=>String(issue).slice(0,300))},
   taskCount:tasks.length,timeUnit:p.timeUnit||'day',minuteOrigin:v.identity.minuteOrigin,
   tasks:tasks.slice(0,10).map(t=>({id:t.id,demandIds:(t.demandIds||[t.orderId]).filter(id=>selectedIds.has(id)),
    operation:t.operation||t.routeStepId,machine:t.machine,crew:t.crew,people:t.people,tools:t.tools,start:t.start,end:t.end})),
   demands:selected.slice(0,12).map(r=>({id:r.id,product:r.productId,quantity:r.quantity,unit:r.unit,status:r.status,reason:demandDeliveryExplanation(v.input,p,r,index).slice(0,210),
    due:workbookDateLabel(r.latestArrivalDay,v.identity.dayZero),arrival:workbookDateLabel(r.arrivalDay,v.identity.dayZero),lateDays:r.lateDays}))};
 }
 function payloadContext(v,text,targets,{plan=false}={}){return {runId:v.run.id,version:v.run.version,dataset:v.run.datasetId,...evidence(v,text,targets),
  ...(plan?{adjustmentScope:{unplannedDemandIds:v.run.result.demandResults.filter(r=>r.status!=='scheduled').map(r=>r.id),
   scheduledDemandIds:v.run.result.demandResults.filter(r=>r.status==='scheduled').map(r=>r.id)}}:{})};}
 const runUrl=worker=>worker.url+'/api/open/workspaces/'+encodeURIComponent(worker.workspace)+'/runs';
 const callbackKey=job=>job?.workspaceId?createHmac('sha256',signatureSecret).update('aps-assistant:'+job.workspaceId+':'+job.id).digest('hex'):signatureSecret;
 function rulesContextMatches(proposal,identity){
  if(proposal.identity.fingerprint===identity.fingerprint)return true;
  if(proposal.mode!=='rule'||!proposal.reply?.planTrial||!['datasetId','version','inputHash','fileHash','parameterHash','mappingHash','scope'].every(field=>proposal.identity[field]===identity[field]))return false;
  const run=workbook.readRun(identity.runId),adoption=run?.assistantJobId&&read(run.assistantJobId);
  return run?.assistantParentRunId===proposal.identity.runId&&adoption?.proposalId===proposal.id&&adoption.actor===proposal.actor&&
   jobWorkspace(adoption)===jobWorkspace(proposal)&&adoption.reply?.runId===identity.runId&&adoption.reply?.applied===true;
 }
 function acceptResult(job,result){
  if(job.mode==='rule'){
   try{
    const ruleImpacts=rulesLibrary.normalizeImpacts(result.ruleImpacts);
    if(result.state==='proposal'){
     const reply={...result,ruleChanges:rulesLibrary.normalizeChanges(result.ruleChanges,job.rulesRevision),rulesRevision:job.rulesRevision,ruleImpacts};
     const policy=job.planRequest?.priorityPolicy||requestedGradePolicy(job.text);
     if(policy)return startRulePreview(job,reply,policy);
     return save({...job,status:'completed',code:undefined,reply});
    }
    return save({...job,status:'completed',code:undefined,reply:{...result,ruleImpacts}});
   }catch(error){return save({...job,status:'completed',code:error.code,reply:{state:'blocked',summary:error.message,
    findings:result.findings,recommendations:['本次提案未通过检查，未修改规则库。请让助手重新生成完整提案；无需您填写内部字段。']}});}
  }
  if(job.mode==='apply'&&result.state==='applied'){
   try{
    const proposal=read(job.proposalId),member=store?.member(job.actor);
    if(!proposal||proposal.mode!=='rule'||proposal.status!=='completed'||proposal.reply?.state!=='proposal'||proposal.actor!==job.actor||
     jobWorkspace(proposal)!==jobWorkspace(job)||!rulesContextMatches(proposal,job.identity)||job.approvalId!==job.id||!job.confirmedAt||
     job.approvedRole!=='admin'||(permissions?!permissions.canOperate(job.actor):store&&(member?.status!=='active'||member.role!=='admin')))throw problem(403,'RULE_APPROVAL_REQUIRED','规则确认身份或提案已失效，未修改规则库。');
    const ruleLibrary=rulesLibrary.applyChanges(proposal.reply,{id:job.id,proposalId:proposal.id,actor:job.actor,role:job.approvedRole,
     name:job.approvedName,confirmedAt:job.confirmedAt,workspaceId:jobWorkspace(job)});
    if(permissions)save({...proposal,ruleReview:{status:'approved',reviewer:job.actor.split('#').at(-1),reviewedAt:job.confirmedAt,reviewJobId:job.id,sessionId:job.sessionId},reply:{...proposal.reply,ruleLibrary}});
    return save({...job,status:'completed',code:undefined,reply:{state:'applied',summary:'已更新 '+ruleLibrary.affectedRules.length+' 条规则。',
     findings:ruleLibrary.affectedRules.map(rule=>(rule.action==='revise'?'修改':'新增')+'第'+rule.number+'条规则：'+rule.title),
     recommendations:['可在 AI 协作工作台 → 项目知识库 → 规则与约束查看；本次未修改排程算法、配置或生产计划。'],ruleLibrary}});
   }catch(error){return save({...job,status:'completed',code:error.code,reply:{state:'blocked',summary:error.message,findings:[],recommendations:['规则库未更新，请核对最新版本并重新形成提案。']}});}
  }
  if(job.mode==='plan'&&result.state==='replan'){
   const run=workbook.readRun(job.identity.runId);
   const targets=job.targets?.length?job.targets:result.executionPlan?.priorityDemandIds;
   const existing=new Set(run?.result?.demandResults.map(demand=>demand.id));
   const validTargets=Array.isArray(targets)&&targets.length>0&&new Set(targets).size===targets.length&&targets.every(id=>existing.has(id));
   const executionPlan=validTargets&&run?.result&&assistantExecutionPlan(targets,result,run);
   if(!executionPlan)return save({...job,status:'completed',code:undefined,reply:{state:'blocked',
    summary:'建议的执行范围尚未明确，或与当前排程不一致。请继续说明目标，让 AI 完善具体调整方案。',findings:result.findings,recommendations:result.recommendations}});
   return save({...job,targets:[...targets],status:'completed',code:undefined,reply:{...result,executionPlan}});
  }
  if(!['apply-plan','direct-plan'].includes(job.mode)||result.state!=='replan')return save({...job,status:'completed',code:undefined,reply:result});
  return startExecution(job,result);
 }
 function startRulePreview(job,reply,priorityPolicy){
  try{
   if((job.previewAttempts||0)>=2)throw Error('试排被中断，已保留规则提案和原计划，请重新提交本次试排。');
   const member=store?.member(job.actor);
   if(job.canPreview===false||store&&(member?.status!=='active'||!rights(member,'plan')))throw Error('当前账号无排程维护权限，规则提案已保留，未进行试排。');
   const base=workbook.readRun(job.identity.runId);
   const {input}=workbookQueryBoundContext(workbook,job.identity,job.businessActor);
   const targets=gradePriority(input,base.result,priorityPolicy).order;
   const executionPlan={priorityDemandIds:targets,keepDeliveryDemandIds:[],priorityPolicy};
   const preview=save({...job,status:'calculating',code:undefined,executionPhase:'preview',targets,previewAllowMove:true,previewAttempts:(job.previewAttempts||0)+1,
    reply:{...reply,executionPlan},executionStartedAt:time(),planRequest:{priorityPolicy}});
   setImmediate(()=>{
    void Promise.resolve().then(()=>runPlan(workbook,{...preview,allowMove:true,executionPlan},preview.reply,{previewOnly:true})).then(outcome=>{
     const fresh=read(job.id);if(fresh?.status!=='calculating'||fresh.executionPhase!=='preview')return;
     const planTrial=outcome.planTrial||{status:'blocked',summary:outcome.summary,findings:outcome.findings};
     save({...fresh,status:'completed',executionPhase:undefined,previewCandidate:outcome.candidate,workspaceReply:reply,
      reply:{...fresh.reply,summary:outcome.state==='preview'?'规则提案已形成，并已完成客户等级优先的实际试排。':'规则提案已保留；'+planTrial.summary,
       recommendations:['审阅具体规则变更后，可以确认更新规则库。',...(planTrial.status==='passed'?['查看各等级收益和代价后，可以直接采用已算出的试排结果。']:[])],planTrial},
      replyStats:{...fresh.replyStats,executionMs:Math.max(0,Date.now()-Date.parse(fresh.executionStartedAt))}});
    }).catch(()=>{
     const fresh=read(job.id);if(fresh?.status==='calculating')save({...fresh,status:'completed',executionPhase:undefined,
      reply:{...fresh.reply,planTrial:{status:'blocked',summary:'实际试排未完成，原计划和规则库均未修改。'}}});
    });
   });
   return preview;
  }catch(error){return save({...job,status:'completed',code:undefined,reply:{...reply,planTrial:{status:'blocked',summary:error.message}}});}
 }
 function finishExecution(job,outcome,at=time()){
  const executionMs=Math.max(0,Date.parse(at)-Date.parse(job.executionStartedAt||at));
  return save({...job,status:'completed',code:undefined,reply:{...outcome,findings:[
   (outcome.applied?'已执行方案 · ':'已确认方案 · ')+job.reply.summary,...outcome.findings]},replyStats:{...job.replyStats,executionMs,
   ...(job.localExecution?{creditsUsed:0}:{})}});
 }
 function startExecution(job,result){
  const proposal=read(job.proposalId),member=store?.member(job.actor);
  const compound=proposal?.mode==='rule'&&proposal.reply?.planTrial?.status==='passed';
  const matchesProposal=(compound||proposal?.mode==='plan')&&proposal.status==='completed'&&
   (compound||proposal.reply?.state==='replan')&&proposal.actor===job.actor&&jobWorkspace(proposal)===jobWorkspace(job)&&proposal.identity.fingerprint===job.identity.fingerprint&&
   (compound?proposal.previewAllowMove:proposal.allowMove)===job.allowMove&&JSON.stringify(job.targets)===JSON.stringify(proposal.targets);
  const matchesApproval=job.mode==='direct-plan'?
   (job.proposalId?approvesPreviousPlan(job.text)&&matchesProposal:requestsImmediatePlan(job.text)):matchesProposal;
  if(job.approvalId!==job.id||!job.confirmedAt||!matchesApproval||!job.targets?.length||
     store&&(member?.status!=='active'||!rights(member,'apply-plan')))
   return save({...job,status:'failed',code:'ASSISTANT_APPROVAL_INVALID'});
  const approved=proposal?.reply??result,base=workbook.readRun(job.identity.runId);
  const executionPlan=base?.result&&assistantExecutionPlan(job.targets,approved,base);
  if(!executionPlan)return save({...job,status:'failed',code:'ASSISTANT_APPROVAL_INVALID'});
  const prior=workbook.readMetadata().runs.find(run=>run.assistantJobId===job.id&&!run.deletedAt);
  const committed=prior&&workbook.readRun(prior.id);
  if(committed?.assistantOutcome)return finishExecution({...job,reply:approved},committed.assistantOutcome,committed.finishedAt);
  if((job.executionAttempts||0)>=2)return save({...job,status:'failed',code:'PLAN_INTERRUPTED'});
  const calculating=save({...job,status:'calculating',code:undefined,reply:approved,executionPlan,
   executionStartedAt:time(),executionAttempts:(job.executionAttempts||0)+1});
  setImmediate(()=>{
   void Promise.resolve().then(()=>runPlan(workbook,{...calculating,...(compound?{approvedCandidate:proposal.previewCandidate}:{})},approved)).then(outcome=>{
    const fresh=read(job.id);
    if(fresh?.status==='calculating')finishExecution(fresh,outcome);
   }).catch(error=>{
    const fresh=read(job.id);
    if(fresh?.status==='calculating')save({...fresh,status:'failed',code:error.code||'PLAN_EXECUTION_FAILED'});
   });
  });
  return calculating;
 }
 async function recoverWorkerResult(id,returnAppId,hintDelivery){
  const job=read(id);
  const deliveryId=job?.deliveryId||hintDelivery;
  const worker=job&&workers.get(jobWorkspace(job));
  if(!configured||!worker||!recoverableModes.has(job?.mode)||!(awaitingResult.has(job.status)||legacySchemaReply(job))||!deliveryPattern.test(deliveryId||''))return job;
  let run;
  try{
   const response=await fetchRun(runUrl(worker)+'/'+encodeURIComponent(deliveryId),{
    headers:{Authorization:'Bearer '+worker.secret},redirect:'error',signal:AbortSignal.timeout(5000)
   });
   if(response.ok)run=await response.json();
  }catch{/* Keep the original request pending if the workspace cannot be reached. */}
  const current=read(id),target=run?.returnTo;
  if(!current||current.deliveryId&&current.deliveryId!==deliveryId||!(awaitingResult.has(current.status)||legacySchemaReply(current))||
     run?.id!==deliveryId||run.workspaceId!==worker.workspace||target?.workspaceId!==worker.returnWorkspace||
     target.correlationId!==id||target.path!==assistantCallbackPath||!target.appId||returnAppId&&target.appId!==returnAppId)return current;
  const resultRecovery={source:'praetor-open-agent-api',deliveryId:run.id,completedAt:run.completedAt,at:time()};
  const fetched={...current,deliveryId,resultRecovery,replyStats:runStatistics(run,current.createdAt)};
  if(['failed','interrupted','cancelled'].includes(run.status))return save({...fetched,status:'failed',code:'WORKSPACE_'+run.status.toUpperCase()});
  if(run.status!=='completed')return current.deliveryId?current:save({...current,deliveryId,status:'waiting',code:undefined});
  const reply=assistantReply(run.result,effects[current.mode]);
  if(reply)return acceptResult({...fetched,responseContractRevision:2,...(legacySchemaReply(current)?{recoveredSchemaError:{code:current.code,reply:current.reply,at:time()}}:{})},reply);
  if(current.code==='WORKSPACE_REPLY_INCOMPLETE')return current;
  return save({...fetched,status:'unconfirmed',code:'WORKSPACE_REPLY_INCOMPLETE'});
 }
 async function dispatch(job,worker,prompt,files){
  let dispatchInfo;
  const started=performance.now();
  const timing=()=>({at:time(),durationMs:Math.round(performance.now()-started)});
  try{
   const fields={title:'APS AI 助手 · '+(job.sessionId?.slice(9,21)||job.mode),prompt,correlationId:job.id,callbackSecret:callbackKey(job),
    returnTo:{workspaceId:worker.returnWorkspace,path:assistantCallbackPath}};
   const headers={Authorization:'Bearer '+worker.secret};
   let body;
   if(files.length){
    body=new FormData();
    for(const [field,value] of Object.entries(fields))body.set(field,typeof value==='string'?value:JSON.stringify(value));
    for(const file of files)body.append('files',new Blob([file.bytes],{type:file.type}),file.name);
   }else{
    headers['Content-Type']='application/json';
    body=JSON.stringify(fields);
   }
   const response=await fetchRun(runUrl(worker),{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),headers,body
   });
   const traceId=response.headers.get('x-request-id')||response.headers.get('x-trace-id');
   dispatchInfo={httpStatus:response.status,...timing(),...(/^(?!ak_|sk_)[\w-]{1,100}$/i.test(traceId||'')?{traceId}:{})};
   if(!response.ok){
    const latest=read(job.id);
    if(latest.status!=='submitting')return latest;
    const known=response.status>=400&&response.status<500;
    return save({...latest,dispatchInfo,status:known?'failed':'unconfirmed',code:'WORKSPACE_HTTP_'+response.status});
   }
   const result=await response.json(),current=read(job.id);
   if(typeof result.id!=='string'||!deliveryPattern.test(result.id))return current.status==='submitting'
    ?save({...current,dispatchInfo,status:'unconfirmed',code:'MISSING_WORKSPACE_RECEIPT'}):current;
   // The result callback may finish this turn before the queued response arrives.
   if(current.status!=='submitting')return current.deliveryId?current:save({...current,dispatchInfo,deliveryId:result.id});
   return save({...current,dispatchInfo,status:'waiting',deliveryId:result.id});
  }catch(error){
   dispatchInfo={...timing(),...dispatchInfo,
    failure:dispatchInfo?'response':error?.name==='TimeoutError'||error?.name==='AbortError'?'timeout':'transport'};
   const current=read(job.id);
   return current.status==='submitting'?save({...current,dispatchInfo,status:'unconfirmed',code:'WORKSPACE_SUBMIT_UNCERTAIN'}):current;
  }
 }
 function register(router,ctx){
  workbook=ctx;
  readContext=createWorkbookQueryReader(ctx);
  if(configured)for(const name of fs.readdirSync(dir)){
   const job=name.endsWith('.json')&&read(name.slice(0,-5));
   if(job?.status==='submitting')save({...job,status:'unconfirmed',code:'WORKSPACE_SUBMIT_UNCERTAIN'});
   if(job?.status==='calculating'){
    if(job.executionPhase==='preview'&&job.reply?.state==='proposal')setImmediate(()=>startRulePreview(job,job.reply,job.planRequest.priorityPolicy));
    else if(job.reply?.state==='replan')setImmediate(()=>{try{startExecution(job,job.reply);}catch{save({...job,status:'failed',code:'PLAN_INTERRUPTED'});}});
    else save({...job,status:'failed',code:'PLAN_INTERRUPTED'});
   }
   if(legacySchemaReply(job)&&deliveryPattern.test(job.deliveryId||''))setImmediate(()=>{void recoverWorkerResult(job.id).catch(()=>{});});
  }
  const base='/assistant';
  router.get(base+'/status',(req,res)=>{
   const {mode,diagnostics:{deploymentGeneration,appInstanceId,serverTime}}=assistantConfig(env);
   const platformBase=(env.PRAETOR_BASE_PATH||'').replace(/^\/+|\/+$/g,'');
   const workspaceId=req.query.workspaceId??defaultWorkspace;
   const known=workspaceIds.includes(workspaceId);
   const workbenchPath=(platformBase?'/'+platformBase:'')+'/workbench'+(workers.has(workspaceId)?'/'+encodeURIComponent(workspaceId):'');
   const workspace=env.PRAETOR_WORKSPACE_ID||workers.get(defaultWorkspace)?.returnWorkspace;
   const appCenterPath=workspace?(platformBase?'/'+platformBase:'')+'/app/'+encodeURIComponent(workspace):undefined;
   const platform=URL.canParse(env.PRAETOR_PLATFORM_ORIGIN)?new URL(env.PRAETOR_PLATFORM_ORIGIN):null;
   const workbenchOrigin=platform&&['http:','https:'].includes(platform.protocol)?platform.origin:undefined;
   res.set('Cache-Control','no-store');
   res.json({...status(workspaceId),workbenchPath,appCenterPath,workbenchOrigin,runtime:{mode:mode==='dev'?'dev':'prod',deploymentGeneration,appInstanceId,serverTime},
    defaultWorkspace,workspaces:workspaceIds.map(id=>({id,linked:workers.has(id)})),...(known?{workspace:{id:workspaceId}}:{})});
  });
  if(permissions){
   const reviews=createRuleReviews({dataDir,rulesLibrary,canOperate:permissions.canOperate,read,save,
    readJobs:()=>{try{return fs.readdirSync(dir).filter(name=>name.endsWith('.json')).map(name=>read(name.slice(0,-5))).filter(Boolean);}catch(error){if(error.code==='ENOENT')return [];throw error;}},
    sessionFor:(actor,proposal)=>{
     const run=workbook.readRun(proposal.identity.runId);
     if(!run)throw problem(409,'RULE_REVIEW_SOURCE','原分析所用的排程已不可读取，请重新分析后审核。');
     return planSession(actor,{identity:proposal.identity,run},jobWorkspace(proposal));
    }});
   reviews.recover();
   router.get(base+'/rule-reviews',conversationPrincipal,api((req,res)=>res.json(reviews.listing(req.apsAssistant.actor))));
   router.post(base+'/rule-reviews/decide',conversationPrincipal,api((req,res)=>{
    if(!isTrustedWrite(req))throw problem(403,'csrf','请求来源校验失败。');
    res.json(reviews.decide(req.apsAssistant.actor,req.body));
   }));
  }
  router.get(base+'/conversations',conversationPrincipal,api((req,res)=>{
   const user=req.apsAssistant;
   const items=conversations(user).map(({turns,...item})=>({...item,count:turns.length,
    title:[...turns].sort((a,b)=>b.createdAt.localeCompare(a.createdAt))[0]?.text?.slice(0,90)||'排程对话'}));
   res.set('Cache-Control','private, no-store').json({user:user.name||'当前登录用户',scope:user.role==='admin'?'all':'own',canReviewRules:!!permissions&&rights(user,'apply'),items});
  }));
  router.get(base+'/conversations/:id',conversationPrincipal,api((req,res)=>{
   const [item]=conversations(req.apsAssistant,req.params.id);
   if(!item)throw problem(404,'ASSISTANT_CONVERSATION_NOT_FOUND','未找到可查看的排程对话。');
   item.turns.sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
   res.set('Cache-Control','private, no-store').json(item);
  }));
  router.get(base+'/history',principal,api(async(req,res)=>{
   const worker=requireConnection(req.query.workspaceId);
   const v=context(JSON.parse(req.query.identity||'null'),req),user=req.apsAssistant;
   const scope=planSession(user.actor,v,worker.workspace);
   if(req.query.recover==='1'){
    const pending=session(scope).findLast(job=>recoverableModes.has(job.mode)&&(awaitingResult.has(job.status)||legacySchemaReply(job))&&job.deliveryId);
    if(pending)await recoverWorkerResult(pending.id);
   }
   res.set('Cache-Control','no-store');
   res.json({workspaceId:worker.workspace,sessionId:scope.id,currentRunId:scope.current?.id,turns:session(scope).map(visible),canPlan:rights(user,'plan'),canApply:rights(user,'apply')});
  }));
  router.get(base+'/events',principal,api((req,res)=>{
   const worker=requireConnection(req.query.workspaceId);
   const v=context(JSON.parse(req.query.identity||'null'),req),actor=req.apsAssistant.actor;
   const scope=planSession(actor,v,worker.workspace),id=scope.id,list=listeners.get(id)||new Set();
   res.set({'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','X-Accel-Buffering':'no'});
   res.flushHeaders();
   const send=turn=>res.write('data: '+JSON.stringify(turn)+'\n\n');
   list.add(send);listeners.set(id,list);
   for(const turn of session(scope))send(visible(turn));
   const heartbeat=setInterval(()=>res.write(': keepalive\n\n'),12000);
   const refresh=setTimeout(()=>res.end(),55000);
   res.on('close',()=>{clearInterval(heartbeat);clearTimeout(refresh);list.delete(send);if(!list.size)listeners.delete(id);});
  }));
  router.post(base+'/turns',principal,api(async(req,res)=>{
   const worker=requireConnection(req.body.workspaceId);
   if(!isTrustedWrite(req))throw problem(403,'ASSISTANT_CSRF','请从工作台提交问题。');
   const {id,identity:ref,mode,proposalId,allowMove:requestedMove=false}=req.body,user=req.apsAssistant;
   const text=typeof req.body.text==='string'?req.body.text.trim():'';
   const confirmation=mode==='apply'||mode==='apply-plan';
   if(typeof id!=='string'||!uuid.test(id)||!Object.hasOwn(effects,mode)||mode==='direct-plan'||typeof requestedMove!=='boolean'||
    (confirmation?!uuid.test(String(proposalId||''))||requestedMove||!!text||req.body.images!==undefined:
     proposalId!==undefined||text.length>4000))
    throw problem(422,'ASSISTANT_INPUT','请填写有效的问题或选择待确认的建议。');
   if(!rights(user,mode))throw problem(403,mode==='apply'?'OPERATIONS_REQUIRED':'ASSISTANT_ACTION',mode==='apply'?'由运营用户审核后统一处理。':'当前账号无权执行这项操作。');
   const v=context(ref,req);
   if(!v.run?.result)throw problem(422,'ASSISTANT_NO_PLAN','请先打开一个已保存的排程结果。');
   const images=readAssistantImages(req.body.images);
   if(!confirmation&&!text&&!images.length)throw problem(422,'ASSISTANT_INPUT','请填写问题或添加图片。');
   const imageFiles=images.length?images.map(image=>image.name):undefined;
   const imageFingerprint=images.length?key(...images.map(image=>[image.type,image.digest])):undefined;
   const question=text||(!confirmation?(mode==='plan'?'请结合当前排程分析截图，并讨论可行的调整建议。':'请结合当前排程分析截图。'):'');
   const requestFingerprint=key(mode,proposalId,requestedMove,text,imageFingerprint);
   const prior=read(id);
   if(prior){
    const legacyPlan=prior.mode==='direct-plan'&&mode==='plan';
    const legacyPrevious=legacyPlan&&prior.proposalId&&approvesPreviousPlan(text);
    const sameInput=prior.requestFingerprint?prior.requestFingerprint===requestFingerprint:
     (prior.mode===mode||legacyPlan)&&(legacyPrevious||prior.proposalId===proposalId)&&
     (confirmation||prior.text===question&&prior.imageFingerprint===imageFingerprint&&(legacyPrevious||prior.allowMove===requestedMove));
    if(prior.actor!==user.actor||jobWorkspace(prior)!==worker.workspace||prior.identity.fingerprint!==v.identity.fingerprint||!sameInput)
     throw problem(409,'ASSISTANT_REQUEST_CONFLICT','请求已存在，请刷新当前对话。');
    return res.json(visible(prior));
   }
   const scope=planSession(user.actor,v,worker.workspace),history=session(scope);
   if(history.some(j=>busy.has(j.status)&&j.status!=='unconfirmed'))throw problem(409,'ASSISTANT_BUSY','所选工作区正在处理本对话的上一条请求。');
   const compatible=history.filter(j=>j.identity.fingerprint===v.identity.fingerprint||mode==='apply'&&rulesContextMatches(j,v.identity));
   const isProposal=(job,kind)=>job.status==='completed'&&(kind==='plan'?
    (job.mode==='plan'&&job.reply?.state==='replan'||job.mode==='rule'&&job.reply?.planTrial?.status==='passed')&&job.targets?.length:
    job.mode===kind&&job.reply?.state==='proposal');
   const alreadyHandled=(proposal,kind=proposal.mode==='plan'?'plan':'rule')=>kind==='rule'&&['approved','cancelled'].includes(proposal.ruleReview?.status)||history.some(j=>j.proposalId===proposal.id&&
    (kind==='plan'?['apply-plan','direct-plan'].includes(j.mode):j.mode==='apply')&&
    !(kind==='plan'&&j.status==='failed'&&retryablePlanErrors.has(j.code)));
   const textApproval=!confirmation&&approvesPreviousPlan(text);
   let proposal;
   if(confirmation)proposal=compatible.find(j=>j.id===proposalId&&isProposal(j,mode==='apply-plan'?'plan':'rule'));
   if(textApproval){
    const kinds=mode==='consult'?['plan','rule']:[mode];
    const latest=kinds.map(kind=>compatible.findLast(j=>isProposal(j,kind))).filter(Boolean);
    const pending=latest.filter(item=>!alreadyHandled(item));
    if(pending.length>1||pending.length===1&&latest.some(item=>item.createdAt>pending[0].createdAt))
     throw problem(409,'ASSISTANT_APPROVAL_AMBIGUOUS','当前对话有不同的方案，请选择要执行的那一条。');
    proposal=pending[0]??latest[0];
    if(!proposal)throw problem(409,'ASSISTANT_APPROVAL_REQUIRED','当前排程还没有可执行的建议，请先取得具体方案。');
   }
   if((confirmation||textApproval)&&(!proposal||alreadyHandled(proposal,mode==='apply-plan'?'plan':proposal?.mode==='plan'?'plan':'rule')))
    throw problem(409,'ASSISTANT_PROPOSAL_INVALID','建议已执行或已失效，请查看对话中的最新状态。');
   const requestedTargets=mode==='plan'&&!textApproval?planTargets(v.run.result.demandResults,text):[];
   const direct=mode==='plan'&&!textApproval&&requestedTargets.length>0&&requestsImmediatePlan(text);
   const workMode=textApproval?(proposal.mode==='rule'?'apply':'direct-plan'):direct?'direct-plan':mode;
   const planConfirmation=workMode==='apply-plan'||!!proposal&&workMode==='direct-plan';
   if(!rights(user,workMode==='direct-plan'?'apply-plan':workMode))
    throw problem(403,workMode==='apply'?'OPERATIONS_REQUIRED':'ASSISTANT_ACTION',workMode==='apply'?'由运营用户审核后统一处理。':'当前账号无权执行这项操作。');
   if(workMode==='apply')rulesLibrary.normalizeChanges(proposal.reply.ruleChanges,proposal.reply.rulesRevision);
   if(mode==='plan'||planConfirmation){
    if(scope.current?.id!==v.run.id)throw problem(409,'ASSISTANT_PLAN_CHANGED','当前排程已有更新，请打开更新后的结果再试排。');
    const protection=assistantPlanProtection(workbook,v.run,v.input);
    if(protection)throw problem(422,'ASSISTANT_PLAN_PROTECTED',protection);
   }
   const targets=planConfirmation?proposal.targets:requestedTargets;
   if(textApproval&&planConfirmation&&planTargets(v.run.result.demandResults,text).some(id=>!targets.includes(id)))
    throw problem(409,'ASSISTANT_APPROVAL_SCOPE_CHANGED','本条消息提到了原建议范围外的需求，请先更新方案。');
   const allowMove=planConfirmation?(proposal.mode==='rule'?proposal.previewAllowMove:proposal.allowMove):requestedMove;
   const confirmedAt=proposal||direct?time():undefined;
   if(planConfirmation){
    const executing=startExecution({id,workspaceId:worker.workspace,requestFingerprint,actor:user.actor,businessActor:workbook.actorKey(req),mode:workMode,identity:v.identity,allowMove,targets,
     proposalId:proposal.id,approvalId:id,confirmedAt,text:textApproval?question:proposal.reply?.planTrial?'采用建议的试排结果，更新当前计划。':'请按建议调整当前计划。',imageFiles,imageFingerprint,
     createdAt:confirmedAt,sessionId:scope.id,localExecution:true},proposal.reply);
    return res.status(202).json(visible(executing));
   }
   const referenceTo=file=>assistantWorkspaceFile({workspaceRoot,worker,file});
   const savedRun=referenceTo(path.join(dataDir,'workbooks','state.json'));
   const frozenInput=v.run.inputRef&&referenceTo(path.join(dataDir,'workbooks',v.run.inputRef));
   const local=savedRun&&frozenInput;
   const contextData=local?{runId:v.run.id,version:v.run.version,dataset:v.run.datasetId,
    sources:{savedRun:{...savedRun,runId:v.run.id,inputHash:v.run.inputHash,resultHash:v.run.resultHash},frozenInput:{...frozenInput,compression:'gzip'}}}
    :payloadContext(v,proposal?.text||text,targets,{plan:['plan','direct-plan'].includes(workMode)});
   if(permissions)contextData.authorization={role:permissions.role(user.actor),canAdjustPlan:true,canModifyRules:!!permissions.canOperate(user.actor),canModifyCode:!!permissions.canOperate(user.actor),ruleApproval:'运营用户审核后由应用入库；工作区只读分析，不得直接改写规则或代码。'};
   const previous=history.filter(j=>j.status==='completed').slice(-6).map(j=>{
    const reference=local&&referenceTo(file(j.id));
    return reference?{reference}:{question:j.text,summary:j.reply?.summary,targets:j.targets,recommendations:j.reply?.recommendations};
   });
   const proposalRef=local&&proposal&&referenceTo(file(proposal.id));
   const ruleKnowledge=workMode==='rule'?rulesLibrary.snapshot():undefined;
   if(ruleKnowledge)contextData.ruleKnowledge=ruleKnowledge;
   const priorityPolicy=workMode==='rule'&&requestedGradePolicy(text);
   const planRequest=priorityPolicy?{priorityPolicy,previewOnly:true}:undefined;
   const packet=assistantPacket({mode:workMode,text:proposal?.text||question,context:contextData,targets,allowMove,imageFiles,
    approved:confirmedAt?{id,confirmedAt,...(proposal?{proposalId:proposal.id,...(proposalRef?{proposalRef}:{reply:proposal.reply})}:{}),
     ...(direct||textApproval?{source:'message',confirmationText:text}:{source:'button'})}:undefined,
    workspaceId:worker.workspace,sessionId:scope.id,history:previous,planRequest});
   const document=prepareAssistantContext({dataDir,workspaceRoot,worker,requestId:id,packet});
   const prompt=assistantInstruction({mode:workMode,text:packet.question,contextRef:document.reference,allowMove,imageFiles,workspaceId:worker.workspace,sessionId:scope.id,planRequest});
   if(Buffer.byteLength(prompt)>32*1024)throw problem(422,'ASSISTANT_INPUT_TOO_LARGE','问题和相关资料较多，请缩短本次问题。');
   const job=save({id,workspaceId:worker.workspace,requestFingerprint,sessionId:scope.id,actor:user.actor,businessActor:workbook.actorKey(req),mode:workMode,identity:v.identity,allowMove,targets,proposalId:proposal?.id,approvalId:confirmedAt?id:undefined,confirmedAt,
    text:mode==='apply'?'确认更新本条规则库提案':question,imageFiles,imageFingerprint,contextRef:document.reference,
    ...(ruleKnowledge?{rulesRevision:ruleKnowledge.revision}:{}),...(workMode==='apply'?{approvedRole:user.role,approvedName:user.name}:{}),
    ...(planRequest?{planRequest}:{}),canPreview:rights(user,'plan'),responseContractRevision:2,createdAt:time(),status:'submitting'});
   res.status(202).json(visible(await dispatch(job,worker,prompt,[...(document.attachment?[document.attachment]:[]),...images])));
  }));
 }
 const callback=api(async(req,res)=>{
  requireConnection();
  const delivery=req.get('X-Praetor-Delivery')||'',event=req.get('X-Praetor-Event'),signature=req.get('X-Praetor-Signature')||'';
  if(!Buffer.isBuffer(req.body))throw problem(422,'ASSISTANT_EVENT','回传正文格式无效。');
  let reply;
  try{reply=JSON.parse(req.body.toString('utf8'));}catch{throw problem(401,'ASSISTANT_BAD_SIGNATURE','回传签名校验失败。');}
  const job=read(reply?.correlationId),worker=job&&workers.get(jobWorkspace(job)),target=reply?.returnTo;
  if(!signature){
   // Some app relays remove the webhook headers. Treat the body only as a hint;
   // accept a result only after reading the original run with the app's own grant.
   if(!worker||!recoverableModes.has(job?.mode)||target?.workspaceId!==worker.returnWorkspace||!target.appId)
    throw problem(401,'ASSISTANT_BAD_SIGNATURE','回传签名校验失败。');
   const hintDelivery=[reply.deliveryId,reply.runId,reply.id].find(value=>typeof value==='string'&&deliveryPattern.test(value));
   const recovered=await recoverWorkerResult(job.id,target.appId,hintDelivery);
   if(!['completed','failed','calculating'].includes(recovered?.status))
    throw problem(503,'ASSISTANT_RESULT_PENDING','暂未取得同一任务的工作区结果，请重试回传。');
   return res.sendStatus(204);
  }
  const expected=createHmac('sha256',callbackKey(job)).update(delivery+'.').update(req.body).digest('hex');
  if(!delivery||!/^sha256=[0-9a-f]{64}$/.test(signature)||!timingSafeEqual(Buffer.from(expected),Buffer.from(signature.slice(7))))
   throw problem(401,'ASSISTANT_BAD_SIGNATURE','回传签名校验失败。');
  if(!worker||target?.workspaceId!==worker.returnWorkspace||reply.workspaceId&&reply.workspaceId!==worker.workspace)
   throw problem(404,'ASSISTANT_JOB_UNKNOWN','未找到对应的请求。');
  if(!['submitting','waiting','unconfirmed'].includes(job.status))return res.sendStatus(204);
  const receivedAt=time(),received={...job,receipt:delivery,callbackInfo:{event,at:receivedAt}};
  if(event!=='run.completed'){
   if(!['run.failed','run.interrupted','run.cancelled'].includes(event))throw problem(422,'ASSISTANT_EVENT','无法识别工作区回执。');
   save({...received,status:'failed',code:'WORKSPACE_'+event.slice(4).toUpperCase(),replyStats:runStatistics(reply,job.createdAt,receivedAt)});
   return res.sendStatus(204);
  }
  const result=assistantReply(reply.text??reply.result,effects[job.mode]);
  if(!result){save({...received,status:'failed',code:'WORKSPACE_REPLY_INVALID'});return res.sendStatus(204);}
  acceptResult({...received,replyStats:runStatistics(reply,job.createdAt,receivedAt)},result);
  res.sendStatus(204);
 });
 function confirmedChangeJob(run){
  if(!run?.assistantJobId)return;
  const job=read(run.assistantJobId);
  if(!job||job.approvalId!==job.id||!job.confirmedAt||job.identity?.datasetId!==run.datasetId||job.identity?.version!==run.version||
     job.identity?.runId!==run.assistantParentRunId||job.reply?.runId!==run.id||job.reply?.applied!==true)return;
  return job;
 }
 const changeConfirmation=run=>{const job=confirmedChangeJob(run);return job&&conversationText(job);};
 const changeUserId=run=>historyUserId(confirmedChangeJob(run)?.actor);
 return {register,callback,status,changeConfirmation,changeUserId};
}
