import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {baseRuleEntries,baseRulesMetadata,createRuleCatalog,listRules,ruleDetails,retiredRuleIds} from './rules-knowledge.mjs';

import {baseRuleNumberCeiling} from './rules-business-content.mjs';
import {createRuleReferenceCounter,ruleMetrics} from './rules-metrics.mjs';

const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fail=(status,code,message)=>{throw Object.assign(Error(message),{status,code});};
const text=(value,label,max=1500)=>{
 if(typeof value!=='string'||!value.trim()||value.length>max)fail(422,'RULE_CHANGE_INPUT',label+'须为完整且长度合适的说明。');
 return value.trim();
};
const paragraphs=(value,label,max=6)=>{
 if(!Array.isArray(value)||!value.length||value.length>max)fail(422,'RULE_CHANGE_INPUT',label+'须提供1至'+max+'条完整说明。');
 return value.map(v=>text(v,label));
};
const brief=entry=>({id:entry.id,number:entry.number,title:entry.title,description:entry.details,examples:entry.examples||[entry.example].filter(Boolean),scope:entry.scope||'按现有业务说明的适用范围',revision:entry.revision});

export function createRulesLibrary({dataDir}={}){
 const referenceCount=createRuleReferenceCounter(dataDir);
 const file=dataDir&&path.join(dataDir,'rules-knowledge','confirmed-changes.json');
 const baseHash=digest(baseRuleEntries.map(({id,number,title,details,category})=>({id,number,title,details,category})));
 function read(){
  if(!file)return {version:1,sequence:0,records:{},commits:{},proposals:{}};
  try{
   const state=JSON.parse(fs.readFileSync(file,'utf8'));
   if(state.version!==1||!Number.isSafeInteger(state.sequence)||!state.records||!state.commits||!state.proposals)throw Error('Invalid rules store');
   return state;
  }catch(error){if(error.code==='ENOENT')return {version:1,sequence:0,records:{},commits:{},proposals:{}};throw Object.assign(Error('规则库记录暂不可读，未执行更新。'),{status:503,code:'RULES_STORE_UNAVAILABLE'});}
 }
 const revision=state=>digest({baseHash,sequence:state.sequence,records:state.records});
 function catalog(state=read()){
  const records=baseRuleEntries.map(entry=>({...state.records[entry.id]||entry,number:entry.number}));
  const ids=new Set(records.map(entry=>entry.id));
  const extras=Object.values(state.records).filter(entry=>!ids.has(entry.id)&&!retiredRuleIds.has(entry.id));
  let nextNumber=Math.max(baseRuleNumberCeiling,...records.map(entry=>entry.number),...extras.map(entry=>Number.isSafeInteger(entry.number)?entry.number:0));
  const used=new Set(records.map(entry=>entry.number));
  for(const entry of extras){
   const number=Number.isSafeInteger(entry.number)&&entry.number>baseRuleNumberCeiling&&!used.has(entry.number)?entry.number:++nextNumber;
   used.add(number);records.push({...entry,number});
  }
  return createRuleCatalog(records.map(entry=>({...entry,revision:digest({title:entry.title,details:entry.details,scope:entry.scope,category:entry.category})})),revision(state));
 }
 const snapshot=()=>{
  const current=catalog();
  return {revision:current.metadata.snapshot.catalogRevision,sourceSnapshot:current.metadata.snapshot.sha,
   categories:current.metadata.groups.map(({id,title})=>({id,title})),
   rules:current.entries.map(entry=>({...brief(entry),category:entry.category,maturity:entry.maturity.label,
    knowledgeState:entry.approval?'用户确认的知识文字，尚未自动改变执行逻辑。':'源码归纳的现状，尚未完成逐条业务签认。'}))};
 };
 function normalizeChanges(changes,expectedRevision){
  const current=catalog();
  if(current.metadata.snapshot.catalogRevision!==expectedRevision)fail(409,'RULES_REVISION_CHANGED','规则库在分析期间已有更新，请重新分析后确认。');
  if(!Array.isArray(changes)||!changes.length||changes.length>6)fail(422,'RULE_CHANGE_DETAILS_REQUIRED','本次建议缺少可审阅的规则变更明细，请让AI补充关联规则、修改内容与适用场景。');
  const revised=new Set();
  return changes.map(change=>{
   if(!change||!['revise','create','variant'].includes(change.action))fail(422,'RULE_CHANGE_INPUT','请选择修正规则、新增规则或按场景新增规则。');
   const existing=change.action==='create'?null:current.entries.find(e=>e.id===change.ruleId);
   if(change.action!=='create'&&!existing)fail(422,'RULE_CHANGE_NOT_FOUND','建议引用的已有业务规则不存在，请核对规则编号。');
   if(change.action==='revise'&&revised.has(existing.id))fail(422,'RULE_CHANGE_DUPLICATE','同一批提案不能重复修正同一条规则。');
   if(change.action==='revise')revised.add(existing.id);
   const category=change.category||existing?.category||'strategy';
   if(!baseRulesMetadata.groups.some(g=>g.id===category))fail(422,'RULE_CHANGE_INPUT','请使用现有的业务分类。');
   const conflictsWith=change.conflictsWith??[];
   if(!Array.isArray(conflictsWith)||conflictsWith.length>10||new Set(conflictsWith).size!==conflictsWith.length||conflictsWith.some(id=>!current.entries.some(e=>e.id===id)))
    fail(422,'RULE_CHANGE_CONFLICT_INPUT','冲突说明须引用现有规则，且不能重复。');
   const related=change.action==='variant'?[...new Set([existing.id,...conflictsWith])]:conflictsWith;
   const conflictResolution=related.length?text(change.conflictResolution,'冲突处理与场景划分'):'';
   // Replies dispatched before examples became mandatory already contain
   // authored acceptance scenarios. Reuse those scenarios as illustrations;
   // never discard a complete proposal merely because the app was upgraded.
   const examples=paragraphs(change.examples===undefined&&Array.isArray(change.acceptance)?
    change.acceptance.slice(0,2).map(s=>'示意场景：'+s):change.examples,'业务例子',2);
   return {action:change.action,...(existing?{ruleId:existing.id,before:brief(existing)}:{}),category,
    title:text(change.title,'一句话规则',220),description:paragraphs(change.description,'业务说明'),examples,scope:text(change.scope,'适用场景'),
    rationale:text(change.rationale,'修正或新增的原因'),impact:text(change.impact,'预期影响'),acceptance:paragraphs(change.acceptance,'验收办法'),
    conflictsWith:related,conflictRules:related.map(id=>brief(current.entries.find(e=>e.id===id))),conflictResolution};
  });
 }
 function normalizeImpacts(impacts){
  if(impacts===undefined)return [];
  if(!Array.isArray(impacts)||impacts.length>10)fail(422,'RULE_IMPACT_INPUT','规则影响说明格式无效。');
  const current=catalog();return impacts.map(impact=>{
   const entry=current.entries.find(e=>e.id===impact.ruleId);if(!entry)fail(422,'RULE_CHANGE_NOT_FOUND','影响说明引用了不存在的业务规则。');
   return {ruleId:entry.id,number:entry.number,title:entry.title,impact:text(impact.impact,'规则影响')};
  });
 }
 function applyChanges(proposal,approval){
  if(!file)fail(503,'RULES_STORE_UNAVAILABLE','规则库尚未配置持久化位置。');
  if(!approval?.id||!approval.proposalId||!approval.actor||approval.role!=='admin'||!approval.confirmedAt)
   fail(403,'RULE_APPROVAL_REQUIRED','规则变更需要应用管理员明确确认。');
  const signature=digest({proposal,actor:approval.actor,proposalId:approval.proposalId});
  const directory=path.dirname(file);fs.mkdirSync(directory,{recursive:true,mode:0o700});
  let lock;try{lock=fs.openSync(file+'.lock','wx',0o600);}catch(error){if(error.code==='EEXIST')fail(409,'RULES_STORE_BUSY','规则库正在更新，请稍后重试。');throw error;}
  try{
   const state=read(),prior=state.commits[approval.id];
   if(prior){if(prior.signature!==signature)fail(409,'RULE_APPROVAL_CONFLICT','确认记录与原提案不一致。');return prior.receipt;}
   if(state.proposals[approval.proposalId])fail(409,'RULE_PROPOSAL_ALREADY_APPLIED','这条提案已经更新过规则库。');
   const changes=normalizeChanges(proposal.ruleChanges,proposal.rulesRevision),current=catalog(state),at=new Date().toISOString(),affected=[];
   for(const [index,change] of changes.entries()){
    const original=change.ruleId&&current.entries.find(e=>e.id===change.ruleId);
    const id=change.action==='revise'?original.id:'B-'+digest([approval.id,index]).slice(0,14);
    if(change.action!=='revise'&&[...current.entries,...affected].some(e=>e.title===change.title&&e.scope===change.scope))
     fail(409,'RULE_CHANGE_DUPLICATE','同一场景已有相同规则，请修正原条目或明确不同场景。');
    const provenance={proposalId:approval.proposalId,confirmationId:approval.id,confirmedAt:approval.confirmedAt,
     approvedBy:approval.name||approval.actor.split('#').at(-1),workspaceId:approval.workspaceId,
     action:change.action,relatedRuleId:original?.id,previousRevision:original?.revision,recordedAt:at};
    const inherited=original||baseRuleEntries[0];
    const entry={...(change.action==='revise'?original:{}),id,key:change.action==='revise'?original.key:'confirmed-'+id,kind:'business',
     number:change.action==='revise'?original.number:Math.max(baseRuleNumberCeiling,...current.entries.map(entry=>entry.number),...affected.map(entry=>entry.number))+1,
     category:change.category,title:change.title,summary:change.title,details:change.description,scope:change.scope,example:change.examples[0],examples:change.examples,
     tags:change.action==='revise'?original.tags:[],sources:change.action==='revise'?original.sources:[],
     sourceKinds:[...new Set([...(change.action==='revise'?original.sourceKinds:[]),'proposal'])],
     observations:[...(change.action==='revise'?original.observations:[]),{id:'U-'+digest([approval.id,index]).slice(0,14),kind:'proposal',title:'用户确认的规则变更',
      summary:change.rationale,details:[change.scope,change.rationale,change.impact,...change.examples,...change.acceptance],sources:[]}],
     originSummary:[...(change.action==='revise'?original.originSummary.filter(o=>o.kind!=='proposal'):[]),{kind:'proposal',label:'用户确认记录',count:1,description:'本版本来自AI排程助手的规则优化提案，由用户审阅并明确确认后入库。'}],
     inputOrigins:change.action==='revise'?original.inputOrigins:[],approval:provenance,conflictsWith:change.conflictsWith,conflictRules:change.conflictRules,conflictResolution:change.conflictResolution,
     acceptance:change.acceptance,impact:change.impact,revisions:[...(change.action==='revise'?original.revisions||[]:[]),
      ...(change.action==='revise'?[{title:original.title,description:original.details,examples:original.examples,scope:original.scope,revision:original.revision,replacedAt:at}]:[])],
     maturity:{...inherited.maturity,level:'L1',label:'L1 · 定义清楚',provisional:false,summary:'本版本的规则文字与适用场景已由用户确认入库；工程考题和执行实现仍需另行验证。',
      scenarios:[],gaps:['为本次确认的规则版本补充场景、数据与预期，并验证检查器与变更回归。'],confirmation:'用户已确认入库',
      nextStep:'围绕本次修正或新增的场景建立考题，确认预期后再推进自动验证。',businessStatus:'已确认的是规则库内容，尚未自动修改排程算法、配置或生产计划。',
      latestVerification:'本次只保存经过确认的知识变更，未将旧规则的考题或历史通过结论沿用为本版本通过。',assessedAt:at},
    };
    entry.sourceCount=entry.sources.length;entry.sourceEntryCount=entry.observations.length;
    state.records[id]=entry;affected.push({id,number:entry.number,title:entry.title,action:change.action,scope:entry.scope,created:change.action!=='revise'});
   }
   state.sequence++;
   const receipt={confirmationId:approval.id,proposalId:approval.proposalId,recordedAt:at,affectedRules:affected};
   state.commits[approval.id]={signature,receipt};state.proposals[approval.proposalId]=approval.id;
   const temporary=file+'.'+randomUUID()+'.tmp';
   try{fs.writeFileSync(temporary,JSON.stringify(state),{flag:'wx',mode:0o600});fs.renameSync(temporary,file);}finally{fs.rmSync(temporary,{force:true});}
   return receipt;
  }finally{fs.closeSync(lock);fs.rmSync(file+'.lock',{force:true});}
 }
 return {snapshot,normalizeChanges,normalizeImpacts,applyChanges,confirmationReceipt:id=>read().commits[id]?.receipt,listRules:filters=>listRules(filters,catalog()),ruleDetails:id=>{const detail=ruleDetails(id,catalog());return {...detail,metrics:ruleMetrics(detail,referenceCount(id))};}};
}
