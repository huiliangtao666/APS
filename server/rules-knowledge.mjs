import {ruleInventory} from './rules-inventory.generated.mjs';
import {buildBusinessRules} from './rules-business.mjs';
import {ruleMetrics} from './rules-metrics.mjs';
import {ruleMaturity} from './rules-maturity.generated.mjs';

const business=buildBusinessRules(ruleInventory),entries=business.entries.map(entry=>{
 const assessment=ruleMaturity.assessments[entry.key];
 if(!assessment)throw Error('Missing rule maturity assessment: '+entry.key);
 return {...entry,maturity:{...assessment,assessedAt:ruleMaturity.assessedAt,sourceSha:ruleMaturity.sourceSha,
  framework:ruleMaturity.framework,levels:ruleMaturity.levels,basis:ruleMaturity.basis}};
});
const snapshot={...ruleInventory.snapshot,ruleCount:entries.length,sourceEntryCount:ruleInventory.entries.length,
 method:'按业务含义归纳现有代码与配置，将相关参数、策略和检查合并说明；不同入口、版本及候选口径保留在说明与来源中。'};
const metadata={snapshot,groups:business.groups,kinds:ruleInventory.kinds};
const byId=new Map([...ruleInventory.entries,...entries].map(entry=>[entry.id,entry]));
const searchable=new Map(entries.map(entry=>[entry.id,[entry.id,entry.title,...entry.details,...(entry.examples||[entry.example||'']),entry.maturity.level,entry.maturity.label,...(entry.tags||[]),
 ...entry.observations.map(item=>[item.id,item.title,item.summary,...item.details].join(' ')),
 ...entry.sources.map(source=>source.path+' '+source.symbol)].join(' ').toLocaleLowerCase()]));
const fail=(message,status=422)=>{throw Object.assign(Error(message),{status,code:'RULES_KNOWLEDGE_INPUT'});};
const baseCatalog={entries,metadata,byId,searchable};
export {entries as baseRuleEntries,metadata as baseRulesMetadata};
export const retiredRuleIds=new Set(business.excluded.map(entry=>entry.id));
export function createRuleCatalog(records,revision){
 const catalogMetadata={...metadata,snapshot:{...metadata.snapshot,ruleCount:records.length,catalogRevision:revision,
  sourceEntryCount:new Set(records.flatMap(e=>e.observations.map(o=>o.id))).size},
  groups:metadata.groups.map(g=>({...g,count:records.filter(e=>e.category===g.id).length})),
  kinds:[...metadata.kinds,{id:'proposal',title:'用户确认提案'}]};
 return {entries:records,metadata:catalogMetadata,byId:new Map([...ruleInventory.entries,...records].map(e=>[e.id,e])),
  searchable:new Map(records.map(e=>[e.id,[e.id,e.title,e.scope||'',...e.details,...(e.examples||[e.example||'']),e.maturity.label,...(e.tags||[]),
   ...e.observations.map(o=>[o.id,o.title,...o.details].join(' ')),...e.sources.map(s=>s.path+' '+s.symbol)].join(' ').toLocaleLowerCase()]))};
}

export function listRules({q='',category='',kind='',page=1,limit=60,order='asc'}={},catalog=baseCatalog){
 const {entries,metadata,searchable}=catalog;
 if(typeof q!=='string'||q.length>300||typeof category!=='string'||typeof kind!=='string')fail('规则筛选条件无效。');
 if(category&&!metadata.groups.some(group=>group.id===category)||kind&&!metadata.kinds.some(group=>group.id===kind))fail('请选择现有规则分类。');
 if(!['asc','desc'].includes(order))fail('请选择有效的规则显示顺序。');
 const n=Number(page),size=Number(limit);
 if(!Number.isSafeInteger(n)||n<1||!Number.isSafeInteger(size)||size<1||size>100)fail('规则清单页码无效。');
 const words=q.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
 const filtered=entries.filter(entry=>(!category||entry.category===category)&&(!kind||entry.sourceKinds.includes(kind))&&words.every(word=>searchable.get(entry.id).includes(word)))
  .sort((a,b)=>order==='desc'?b.number-a.number:a.number-b.number);
 const pages=Math.max(1,Math.ceil(filtered.length/size)),current=Math.min(n,pages);
 return {snapshot:metadata.snapshot,groups:metadata.groups,kinds:metadata.kinds,total:filtered.length,page:current,pages,
  items:filtered.slice((current-1)*size,current*size).map(({id,number,title,summary,category,kind,sourceCount,sourceEntryCount,maturity})=>({id,number,title,summary,category,kind,sourceCount,sourceEntryCount,
   maturity:{level:maturity.level,label:maturity.label,provisional:maturity.provisional}}))};
}
export function ruleDetails(id,catalog=baseCatalog){
 const {byId,metadata}=catalog;
 if(typeof id!=='string'||!/^([BR])-[a-f\d]{14}$/.test(id))fail('规则编号无效。');
 const entry=byId.get(id);if(!entry)fail('未找到此规则记录。',404);
 return {...entry,snapshot:metadata.snapshot,metrics:ruleMetrics(entry)};
}
