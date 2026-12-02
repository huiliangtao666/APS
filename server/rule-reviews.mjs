import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';

const fail=(status,code,message)=>{throw Object.assign(Error(message),{status,code});};
const uuid=/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const terminal=review=>['approved','cancelled'].includes(review?.status);
export function pendingRuleReview(job){
 return job.mode==='rule'&&job.status==='completed'&&job.reply?.state==='proposal'&&job.reply.ruleChanges?.length&&!job.reply.ruleLibrary&&!terminal(job.ruleReview);
}
const username=actor=>actor.slice(actor.lastIndexOf('#')+1);
function decisionId(requestId,actor,id){const hex=createHash('sha256').update(JSON.stringify([requestId,actor,id])).digest('hex');return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20,32)].join('-');}

export function createRuleReviews({dataDir,rulesLibrary,canOperate,readJobs,read,save,sessionFor}){
 function requireOperator(actor){if(!canOperate(actor))fail(403,'OPERATIONS_REQUIRED','由运营用户审核后统一处理。');}
 function recover(){
  for(const own of readJobs()){
   if(!own.reviewDecision||!own.proposalId||own.mode!=='apply')continue;
   const source=read(own.proposalId);if(!source||terminal(source.ruleReview))continue;
   const receipt=own.reply?.ruleLibrary||rulesLibrary.confirmationReceipt?.(own.id);
   if(own.reviewDecision==='approve'&&!receipt||own.reviewDecision==='cancel'&&(own.status!=='completed'||own.reply?.state!=='answer'))continue;
   const approved=own.reviewDecision==='approve';
   if(approved&&!own.reply?.ruleLibrary)save({...own,status:'completed',code:undefined,reply:{state:'applied',summary:'已完成规则修改，已恢复原审核回执。',findings:[],recommendations:[],ruleLibrary:receipt}});
   save({...source,ruleReview:{status:approved?'approved':'cancelled',reviewer:username(own.actor),reviewedAt:own.confirmedAt,reviewJobId:own.id,sessionId:own.sessionId},reply:{...source.reply,...(receipt?{ruleLibrary:receipt}:{})}});
  }
 }
 function listing(actor){
  requireOperator(actor);recover();const jobs=readJobs(),applied=new Set(jobs.filter(job=>job.mode==='apply'&&job.reply?.ruleLibrary).map(job=>job.proposalId));
  return {items:jobs.filter(job=>pendingRuleReview(job)&&!applied.has(job.id)).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).map(job=>({
   id:job.id,updatedAt:job.updatedAt,createdAt:job.createdAt,submittedBy:username(job.actor),question:job.text,workspaceId:job.workspaceId,
   datasetId:job.identity.datasetId,version:job.identity.version,runId:job.identity.runId,ruleChanges:job.reply.ruleChanges,ruleImpacts:job.reply.ruleImpacts,
   lastError:job.ruleReview?.lastError,
  }))};
 }
 function prepare(proposal){
  const current=rulesLibrary.snapshot();
  if(proposal.reply.rulesRevision!==current.revision){
   // Independent proposals can follow one another in a batch. A referenced
   // rule must still be exactly the version the reviewer just inspected.
   for(const change of proposal.reply.ruleChanges){
    const references=[...(change.action==='create'?[]:[change.before]),...(change.conflictRules||[])];
    for(const reference of references){
     const now=reference&&current.rules.find(rule=>rule.id===reference.id);
     if(!reference?.revision||!now||now.revision!==reference.revision)fail(409,'RULE_REVIEW_STALE','涉及的规则已有变化，请重新分析后再审核。');
    }
   }
  }
  return {rulesRevision:current.revision,ruleChanges:rulesLibrary.normalizeChanges(proposal.reply.ruleChanges,current.revision)};
 }
 function decideOne(actor,id,decision,requestId,expectedVersion){
  requireOperator(actor);if(!uuid.test(id))fail(422,'RULE_REVIEW_ID','待办编号无效。');
  const reviewId=decisionId(requestId,actor,id),source=read(id);if(!source)fail(404,'RULE_REVIEW_NOT_FOUND','未找到这条规则待办。');
  if(terminal(source.ruleReview)){
   if(source.ruleReview.reviewJobId===reviewId)return {id,success:true,status:source.ruleReview.status,sessionId:source.ruleReview.sessionId,receipt:source.reply?.ruleLibrary};
   fail(409,'RULE_REVIEW_HANDLED','这条规则建议已经处理，请刷新待办列表。');
  }
  if(!pendingRuleReview(source))fail(409,'RULE_REVIEW_NOT_PENDING','这条建议已处理或尚未形成完整提案。');
  const prior=read(reviewId);
  if(readJobs().some(job=>job.id!==reviewId&&job.mode==='apply'&&job.proposalId===id&&job.reply?.ruleLibrary))fail(409,'RULE_REVIEW_HANDLED','这条建议此前已完成规则修改，不再重复处理。');
  if(!prior&&expectedVersion&&source.updatedAt!==expectedVersion)fail(409,'RULE_REVIEW_CHANGED','待办内容已有变化，请刷新后重新审阅。');
  const directory=path.join(dataDir,'aps-assistant','review-locks');fs.mkdirSync(directory,{recursive:true});const lock=path.join(directory,id);
  try{fs.mkdirSync(lock);}catch(error){if(error.code==='EEXIST')fail(409,'RULE_REVIEW_BUSY','这条待办正在由另一位运营用户处理。');throw error;}
  try{
   requireOperator(actor);
   if(terminal(read(id)?.ruleReview))fail(409,'RULE_REVIEW_HANDLED','这条规则建议已由其他运营用户处理，请刷新待办。');
   if(prior&&(prior.actor!==actor||prior.reviewDecision!==decision||prior.proposalId!==id))fail(409,'RULE_REVIEW_REQUEST_CONFLICT','这次处理请求与原记录不一致。');
   const createdAt=prior?.createdAt||new Date().toISOString(),scope=sessionFor(actor,source);
   const prepared=decision==='approve'?(prior?.preparedRuleProposal||prepare(source)):undefined;
   let job=prior||save({id:reviewId,workspaceId:source.workspaceId,actor,businessActor:actor,identity:source.identity,sessionId:scope.id,
    mode:'apply',proposalId:id,approvalId:reviewId,confirmedAt:createdAt,approvedRole:'admin',approvedName:username(actor),
    reviewDecision:decision,preparedRuleProposal:prepared,createdAt,status:'calculating',localExecution:true,
    text:(decision==='approve'?'审核并确认':'审核并取消')+username(source.actor)+'提交的规则优化建议。'});
   let receipt=job.reply?.ruleLibrary;
   if(decision==='approve'&&!receipt)receipt=rulesLibrary.applyChanges(prepared,{id:reviewId,proposalId:id,actor,role:'admin',name:username(actor),confirmedAt:createdAt,workspaceId:source.workspaceId});
   const summary=decision==='approve'?'已完成 '+receipt.affectedRules.length+' 条规则的修改，由 '+username(actor)+' 审核确认。':'已取消该规则优化建议，规则库保持不变。';
   job=save({...job,status:'completed',code:undefined,reply:{state:decision==='approve'?'applied':'answer',summary,findings:[],recommendations:[],...(receipt?{ruleLibrary:receipt}:{})}});
   const review={status:decision==='approve'?'approved':'cancelled',reviewer:username(actor),reviewedAt:createdAt,reviewJobId:reviewId,sessionId:scope.id};
   save({...source,ruleReview:review,reply:{...source.reply,...(receipt?{ruleLibrary:receipt}:{})}});
   return {id,success:true,status:review.status,sessionId:scope.id,receipt,message:summary};
  }catch(error){
   const own=read(reviewId);
   if(own&&own.actor===actor&&!own.reply?.ruleLibrary&&!(own.reviewDecision==='cancel'&&own.status==='completed'&&own.reply?.state==='answer'))save({...own,status:'completed',reply:{state:'blocked',summary:error.message,findings:[],recommendations:[]}});
   const latest=read(id);if(latest&&!terminal(latest.ruleReview))save({...latest,ruleReview:{...latest.ruleReview,status:'pending',lastError:error.message}});
   throw error;
  }finally{fs.rmdirSync(lock);}
 }
 return {listing,recover,decide(actor,{ids,decision,requestId,versions={}}={}){
  requireOperator(actor);
  if(!Array.isArray(ids)||!ids.length||ids.length>100||new Set(ids).size!==ids.length||!['approve','cancel'].includes(decision)||!uuid.test(requestId||'')||!versions||typeof versions!=='object'||Array.isArray(versions))fail(422,'RULE_REVIEW_INPUT','请选择待办及确认或取消操作。');
  recover();
  return {results:ids.map(id=>{try{return decideOne(actor,id,decision,requestId,versions[id]);}catch(error){return {id,success:false,code:error.code||'RULE_REVIEW_FAILED',message:error.message};}})};
 }};
}
