import {createHash} from 'node:crypto';
import {businessRuleDefinitions,retiredBusinessRules} from './rules-business-content.mjs';
import {businessRuleExamples} from './rules-business-examples.mjs';

export const businessGroups=[
 ['strategy','排程目标与方案选择'],['material','物料、库存与采购'],['process','工艺、清洗与生产批次'],
 ['resource','设备、人员与共享资源'],['calendar','时间、班次与交付'],['execution','执行、插单与方案采用'],
 ['parameter','规则生效与来源追溯'],['data','业务资料、导入与报表'],['solver','计算边界与结果可信性'],['assistant','AI 讨论与计划调整'],
];
const expandCodes=value=>(value||'').split(',').filter(Boolean).flatMap(part=>{
 const [a,b=a]=part.split('-').map(Number);return Array.from({length:b-a+1},(_,i)=>'CP'+String(a+i).padStart(3,'0'));
});
const matches=(pattern,value)=>!!pattern&&new RegExp(pattern,'i').test(value);
const defaults={strategy:'objective-comparison',material:'material-identity',process:'route-order',resource:'equipment-binding',
 calendar:'time-origin',execution:'urgent-source',parameter:'parameter-precedence',data:'input-validity',solver:'solver-model',assistant:'assistant-dialogue'};
const originKinds={catalog:'规则目录',algorithm:'排程方法',logic:'处理逻辑',configuration:'配置与说明',parameter:'参数目录',boundary:'参数边界',schema:'工作簿资料定义',validation:'业务检查'};
// Explicit ownership for cross-cutting implementation summaries: a broad file or
// keyword match must not hide FEFO inside the solver or material quality rules.
const logicOwnership=new Map([
 ['strategy-default',['未明确选策略时使用基础排程']],['strategy-backfill',['默认跨班次补排开关','多轮补空档保留保护对象']],
 ['batch-compatibility',['合批开关与适用场景','合批候选按产品和最晚到货日归组']],['delivery-window',['最大允许逾期天数可以留空']],
 ['objective-comparison',['候选排序先考虑最低排入数量缺口','单目标与加权目标口径','迟交改善保留原覆盖范围和原交付']],
 ['search-budget',['搜索最多评价十二个候选','求解时限扣除交付和检查预留']],['strategy-tabu',['禁忌搜索保留四轮交换限制']],['strategy-annealing',['退火温度逐轮下降']],
 ['independent-check',['只评价独立检查通过的搜索候选']],['exact-quantity',['十进制数量按声明精度无损整数化','大数量拆成分段整数保留精度']],
 ['solver-status',['可行、最优、未知和不可行分别保留']],['exclusive-resource',['机器区间与累计资源约束']],
 ['fefo',['精确模型保留先到期先使用料规则','合格且到期条件满足的批次先到期先分配']],['solver-model',['精确模型不凭空制造额外产出']],
 ['cleaning-direction',['清洗前序事件排序不等于生产串行','换型清洗按相邻顺序与方向政策处理']],['purchase-selection',['缺料时按采购优先级选择供货关系']],
 ['bom-basis',['按父项基准产出比例计算子项需求','旧投入配方与新损耗配方并存']],['production-loss',['逐物料生产损耗汇总后反算目标投入']],
 ['expected-supply',['预计供给保留独立可用时间']],['material-transaction',['物料预分配先试算再提交']],
 ['labor-windows',['人员占用按参与区段检查','分钟资源候选结合班次与占用窗口']],['route-order',['工艺按顺序逐道制造']],['waiting-limit',['最大等待缺口单独检查']],
 ['batch-capacity',['组批资源容量与设备装载量一致性']],['tool-occupation',['工装和空间保留联合占用口径']],
 ['factory-calendar',['工厂开工日允许显式覆盖内置日历','代码内置默认班次配置']],
 ['parameter-precedence',['手工维护、参数文件与业务文件分层','配置值严格区分空白和零','同一目录存在参数别名映射','候选和暂停状态保留但不自动采用']],
 ['urgent-source',['插单先冻结来源再校验结果']],['daily-close',['日结计算余额并执行对账']],
 ['assistant-dialogue',['AI 讨论先读取当前冻结运行']],['assistant-protection',['AI 调整保护未授权移动的已排任务']],['assistant-version',['AI 调整需要独立复核及版本一致']],
].flatMap(([key,titles])=>titles.map(title=>[title,key])));

export function buildBusinessRules(inventory){
 const definitions=businessRuleDefinitions.map(item=>({...item,codes:expandCodes(item.selectors.cp),members:[]}));
 const ownership=new Map(),fallbacks=[];
 for(const entry of inventory.entries){
  const file=entry.sources[0].path;
  const words=[entry.title,entry.summary,...entry.details,...(entry.tags||[])].join(' ');
  const ownCodes=[entry.title,...(entry.tags||[])].join(' ').match(/CP\d{3}/g)||[];
  let chosen=definitions.filter(d=>d.selectors.titles?.includes(entry.title));
  if(entry.kind==='logic'&&logicOwnership.has(entry.title))chosen=[definitions.find(d=>d.key===logicOwnership.get(entry.title))];
  if(entry.kind==='algorithm')chosen=definitions.filter(d=>d.selectors.algorithms?.includes(entry.title));
  if(['parameter','boundary'].includes(entry.kind))chosen=definitions.filter(d=>d.codes.some(code=>ownCodes.includes(code)));
  if(entry.kind==='schema')chosen=definitions.filter(d=>d.selectors.tables?.includes(entry.title.split(' · ')[0]));
  if(entry.kind==='catalog')chosen=definitions.filter(d=>d.selectors.catalog?.some(code=>entry.tags?.includes(code)));
  if(!chosen.length){
   const scored=definitions.map(d=>({d,score:(matches(d.selectors.match,words)?200:0)+(matches(d.selectors.files,file)?100:0)})).filter(x=>x.score);
   scored.sort((a,b)=>b.score-a.score);
   if(scored.length)chosen=[scored[0].d];
  }
  if(!chosen.length){
   chosen=[definitions.find(d=>d.key===defaults[entry.category])];
   fallbacks.push({id:entry.id,path:file,title:entry.title,businessKey:chosen[0]?.key});
  }
  if(!chosen[0])throw Error('Unassigned rule observation: '+entry.id);
  ownership.set(entry.id,chosen.map(d=>d.key));
  for(const definition of chosen)definition.members.push(entry);
 }
 const categoryOrder=new Map(businessGroups.map(([id],i)=>[id,i]));
 const entries=definitions.sort((a,b)=>categoryOrder.get(a.category)-categoryOrder.get(b.category)).map((definition,index)=>{
  if(!definition.members.length)throw Error('Business rule has no source: '+definition.key);
  const examples=[...new Set([definition.example,...(businessRuleExamples[definition.key]||[])].filter(Boolean))].slice(0,2);
  if(!examples.length)throw Error('Business rule has no illustration: '+definition.key);
  const sources=new Map();
  for(const member of definition.members)for(const source of member.sources){
   const key=source.path+':'+source.line+':'+source.offset;
   if(!sources.has(key))sources.set(key,{...source,observationIds:[],observationKinds:[]});
   const collected=sources.get(key);collected.observationIds.push(member.id);
   if(!collected.observationKinds.includes(member.kind))collected.observationKinds.push(member.kind);
  }
  const kinds=[...new Set(definition.members.map(member=>member.kind))];
  const codes=[...new Set(definition.members.flatMap(member=>[member.title,...(member.tags||[])].join(' ').match(/CP\d{3}/g)||[]))].sort();
  const inputOrigins=[...new Set(definition.members.map(member=>member.inputOrigin).filter(url=>typeof url==='string'&&url.startsWith('https://')))];
  const originSummary=Object.entries(originKinds).filter(([kind])=>kinds.includes(kind)).map(([kind,label])=>({kind,label,
   count:definition.members.filter(member=>member.kind===kind).length,
   description:kind==='schema'?'相关工作簿字段共同说明这条业务约束需要哪些资料。':kind==='parameter'||kind==='boundary'?'相关配置项及取值边界被归并到同一业务含义中，编号保留供追溯。':kind==='algorithm'?'排程方法的处理步骤被改写为业务上的方案选择方式。':kind==='catalog'?'规则目录记录了原有约束名称、适用范围及支持标记。':'相应实现及检查记录提供了条件、处理方式和入口差异的依据。',
  }));
  return {id:'B-'+createHash('sha256').update(definition.key).digest('hex').slice(0,14),key:definition.key,number:index+1,kind:'business',
   category:definition.category,title:definition.title,summary:definition.title,details:definition.details,example:examples[0],examples,
   tags:codes,sourceKinds:kinds,sourceCount:sources.size,sourceEntryCount:definition.members.length,sources:[...sources.values()],originSummary,inputOrigins,
   observations:definition.members.map(({id,title,summary,details,kind,tags,sources,inputOrigin})=>({id,title,summary,details,kind,tags,sources,inputOrigin})),
  };
 });
 const retained=entries.filter(entry=>!retiredBusinessRules[entry.key]);
 const excluded=entries.filter(entry=>retiredBusinessRules[entry.key]).map(entry=>({...entry,reason:retiredBusinessRules[entry.key]}));
 const mapped=new Set(retained.flatMap(entry=>entry.observations.map(item=>item.id)));
 return {entries:retained,excluded,groups:businessGroups.map(([id,title])=>({id,title,count:retained.filter(e=>e.category===id).length})),
  coverage:{sourceEntryCount:inventory.entries.length,mappedSourceEntryCount:mapped.size,
   excludedSourceEntryCount:inventory.entries.filter(entry=>!mapped.has(entry.id)).length,
   businessRuleCount:retained.length,fallbacks},
 };
}
