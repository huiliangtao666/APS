import {ruleInventory} from './rules-inventory.generated.mjs';

const {entries,...metadata}=ruleInventory;
const byId=new Map(entries.map(entry=>[entry.id,entry]));
const searchable=new Map(entries.map(entry=>[entry.id,[entry.id,entry.title,entry.summary,...entry.details,...(entry.tags||[]),...entry.sources.map(source=>source.path+' '+source.symbol)].join(' ').toLocaleLowerCase()]));
const fail=(message,status=422)=>{throw Object.assign(Error(message),{status,code:'RULES_KNOWLEDGE_INPUT'});};

export function listRules({q='',category='',kind='',page=1,limit=60}={}){
 if(typeof q!=='string'||q.length>300||typeof category!=='string'||typeof kind!=='string')fail('规则筛选条件无效。');
 if(category&&!metadata.groups.some(group=>group.id===category)||kind&&!metadata.kinds.some(group=>group.id===kind))fail('请选择现有规则分类。');
 const n=Number(page),size=Number(limit);
 if(!Number.isSafeInteger(n)||n<1||!Number.isSafeInteger(size)||size<1||size>100)fail('规则清单页码无效。');
 const words=q.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
 const filtered=entries.filter(entry=>(!category||entry.category===category)&&(!kind||entry.kind===kind)&&words.every(word=>searchable.get(entry.id).includes(word)));
 const pages=Math.max(1,Math.ceil(filtered.length/size)),current=Math.min(n,pages);
 return {snapshot:metadata.snapshot,groups:metadata.groups,kinds:metadata.kinds,total:filtered.length,page:current,pages,
  items:filtered.slice((current-1)*size,current*size).map(({id,number,title,summary,category,kind,sources})=>({id,number,title,summary,category,kind,sourceCount:sources.length}))};
}
export function ruleDetails(id){
 if(typeof id!=='string'||!/^R-[a-f\d]{14}$/.test(id))fail('规则编号无效。');
 const entry=byId.get(id);if(!entry)fail('未找到此规则记录。',404);
 return {...entry,snapshot:metadata.snapshot};
}
