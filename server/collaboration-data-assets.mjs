import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createAssetFilters} from './collaboration-asset-filters.mjs';

const hash=value=>createHash('sha256').update(value).digest('hex');
const fail=message=>{throw Object.assign(Error(message),{status:422,code:'DATA_ASSET_QUERY'});};
export const assetCategories=[['table','数据原表与源结构'],['field','表字段与数据字典'],['entity','本体与业务对象'],['property','本体属性'],['metric','数据指标'],['definition','关系定义'],['relation','关系应用'],['dependency','字段依赖'],['mapping','来源映射'],['path','关联读取路径'],['action','业务行动'],['constraint','约束说明'],['process','业务流程'],['storage','存储与取数位置'],['reference','OWL 参考定义']].map(([id,label])=>({id,label}));
const scopes=[{id:'current',label:'当前应用结构'},{id:'v7',label:'完整图谱 v7'},{id:'owl',label:'OWL 参考'}];
const stateLabels={mapped:'有映射依据',projection:'派生说明',concept:'概念建议',existing:'已登记来源',current:'当前结构声明',reference:'参考定义'};
const paragraph=(title,...lines)=>({title,lines:lines.flat().filter(v=>typeof v==='string'&&v.trim())});
const plain=value=>value==null?'':Array.isArray(value)?value.map(plain).filter(Boolean).join('、'):typeof value==='object'?JSON.stringify(value):String(value);

export function createDataAssetCatalog({graphText,schemaText}){
 const matched=graphText.match(/<script id="model" type="application\/json">([\s\S]*?)<\/script>/);
 if(!matched)throw Error('知识图谱模型不完整。');
 const model=JSON.parse(matched[1]),schema=JSON.parse(schemaText);
 const source={graph:{file:'public/knowledge/aps-ontology-v7.html.txt',sha256:hash(graphText),version:model.version,codeSha:model.codeSha},
  current:{file:'server/workbook-schema.json',sha256:hash(schemaText),version:schema.version}};
 const rows=[],lookup=new Map(),sourceTables=new Map(model.sourceTables.map(t=>[t.id,t])),entities=new Map(model.nodes.map(n=>[n.id,n]));
 const stable=(category,scope,key)=>'DA-'+hash(category+'|'+scope+'|'+key).slice(0,20);
 function add(category,scope,key,title,summary,kind,raw,facts={},sections=[]){
  const row={id:stable(category,scope,key),category,scope,key,title:plain(title),summary:plain(summary)||'按该来源版本的原始定义解释。',kind:plain(kind),status:scope==='current'?'当前结构声明':scope==='owl'?'参考定义':stateLabels[raw.status||raw.availability]||(kind==='概念建议'?'概念建议':'图谱登记'),
   facts:Object.fromEntries(Object.entries(facts).map(([label,value])=>[label,value===undefined?undefined:typeof value==='number'?value:plain(value)])),sections,links:[],children:[],source:scope==='current'?source.current:source.graph,raw};
  if(lookup.has(row.id))throw Error('数据资产编号重复。');
  rows.push(row);lookup.set(row.id,row);return row;
 }
 function connect(row,category,scope,key,label,group='关联资产'){
  row.links.push({id:stable(category,scope,key),label,group});
 }
 const endpoint=pair=>{const [owner,field]=pair||[],node=entities.get(owner);return field?`${node?.title||owner} · ${node?.fields.find(f=>f.id===field)?.label||field}`:node?.title||owner;};
 const bindSource=(row,tableId,fieldId)=>{const table=sourceTables.get(tableId),field=table?.fields.find(f=>f.id===fieldId);if(table&&field)connect(row,'field','v7',tableId+':'+fieldId,table.title+' · '+field.name,'源字段');};
 const bindProperty=(row,pair,group='本体字段')=>{if(Array.isArray(pair)&&entities.get(pair[0])?.fields.some(f=>f.id===pair[1]))connect(row,'property','v7',pair.join(':'),endpoint(pair),group);};
 for(const [name,table] of Object.entries(schema.tables)){
  const parent=add('table','current',name,name,`“${name}”是当前应用声明的${table.kind}工作表，包含 ${table.fields.length} 个字段，按${table.key||'原定义'}识别记录。`,table.kind,table,
   {表名:name,资料类别:table.category,表类型:table.kind,记录标识:table.key,字段数:table.fields.length},[paragraph('使用说明','这里登记工作簿的结构定义。具体字段是否被某次运行采用，需要结合该次输入和冻结版本核对。')]);
  for(const field of table.fields){
   const row=add('field','current',name+':'+field.name,name+' · '+field.name,`“${field.name}”属于“${name}”。该字段的原始说明为：${field.meaning||field.rule||'业务含义按该表及采用版本的原定义解释'}。`,table.kind,field,
    {所属原表:name,字段名称:field.name,数据类型:field.type,单位:field.unit||'原定义未单列单位',是否可选:field.optional?'原定义标记为可选':'原定义未标记可选',记录键声明:table.key,字段标识说明:table.key===field.name?'与原表记录键声明一致':'是否参与复合键需结合原表记录键声明核对',派生声明:field.derived?'有派生声明':'无派生声明'});
   row.table=name;connect(row,'table','current',name,name,'所属原表');parent.children.push({id:row.id,label:field.name,type:field.type,unit:field.unit||'',note:field.meaning||field.rule||''});
   const snapshot=model.sourceTables.find(t=>t.title===name),old=snapshot?.fields.find(f=>f.name===field.name);
   if(old)connect(row,'field','v7',snapshot.id+':'+old.id,'查看图谱中同名字段的登记','版本对照');
  }
 }
 for(const table of model.sourceTables){
  const parent=add('table','v7',table.id,table.title,`“${table.title}”在完整图谱中登记为${table.kind}，包含 ${table.fields.length} 个字段。${table.note||''}`,table.kind,table,
   {源结构:table.title,资料性质:table.kind,业务粒度:table.grain,主键或标识:plain(table.pk)||'原定义未单列',取数路径:table.path,字段数:table.fields.length,实现依据:table.file});
  for(const field of table.fields){
   const row=add('field','v7',table.id+':'+field.id,table.title+' · '+field.name,`“${field.name}”属于图谱登记的“${table.title}”。${field.meaning||'含义按原图谱定义解释。'}`,table.kind,field,
    {所属源结构:table.title,字段名称:field.name,数据类型:field.datatype,单位:field.unit||'原定义未单列单位',是否可选:field.optional?'原定义标记为可选':'原定义未标记可选',主键字段:field.pk?'是':'否',字段路径:field.path,派生声明:field.declaredDerived?'有派生声明':'无派生声明'});
   row.table=table.title;connect(row,'table','v7',table.id,table.title,'所属源结构');parent.children.push({id:row.id,label:field.name,type:field.datatype,unit:field.unit||'',note:field.meaning||field.rule||''});
   if(schema.tables[table.title]?.fields.some(f=>f.name===field.name))connect(row,'field','current',table.title+':'+field.name,'查看当前应用同名字段的结构声明','版本对照');
  }
 }
 for(const node of model.nodes){
  const parent=add('entity','v7',node.id,node.title,node.description,'本体对象',node,{业务身份:node.identity,业务分类:node.category,适用范围:node.scope,属性数:node.fields.length});
  for(const field of node.fields){
   const role=model.roles[field.role]||field.role,row=add('property','v7',node.id+':'+field.id,node.title+' · '+field.label,`“${field.label}”是“${node.title}”的${role}。${field.meaning||''}`,role,field,
    {所属本体:node.title,字段角色:role,数据类型:field.datatype,单位:field.unit,业务粒度:field.grain,归属说明:field.ownerDescription,汇总口径:field.aggregation,计算定义:field.formula});
   row.metric=['atomic','derived','load'].includes(field.role);row.role=field.role;
   connect(row,'entity','v7',node.id,node.title,'所属本体');parent.children.push({id:row.id,label:field.label,type:role,unit:field.unit||'',note:field.meaning||field.rule||''});
   for(const binding of field.sources||[])bindSource(row,binding.table,binding.field);
  }
 }
 for(const definition of model.relationDefinitions){
  const row=add('definition','v7',definition.id,definition.label,definition.meaning||definition.roles,definition.kind,definition,
   {业务角色:definition.roles,身份与关联:definition.joinPolicy,反向读取:definition.inversePolicy,对应数量口径:definition.cardinalityPolicy});
  for(const id of definition.applications)connect(row,'relation','v7',id,model.relations.find(r=>r.id===id)?.label||id,'关系应用');
 }
 for(const relation of model.relations){
  const row=add('relation','v7',relation.id,relation.label,relation.effects||relation.join,relation.kind,relation,
   {起点:endpoint([relation.a,relation.af]),终点:endpoint([relation.b,relation.bf]),计算定义:relation.formula,身份与关联:relation.join,业务粒度:relation.grain,对应数量口径:relation.cardinality,实现依据:relation.code},
   [paragraph('适用条件',relation.conditions),paragraph('影响与异常',relation.effects,relation.exceptions),paragraph('业务示例',relation.example),paragraph('反向读取与边界',plain(relation.reverseRead),plain(relation.negative))]);
  if(relation.definitionId)connect(row,'definition','v7',relation.definitionId,'查看共享关系定义','关系定义');
  for(const id of [relation.a,relation.b])if(entities.has(id))connect(row,'entity','v7',id,entities.get(id).title,'参与本体');
  for(const pair of [...relation.inputs,...relation.outputs,...relation.attributes])bindProperty(row,pair);
  for(const variant of relation.variants||[]){
   const v=add('variant','v7',variant.id,relation.label+' · '+variant.id,variant.expression||variant.when,relation.kind,variant,{适用条件:variant.when,分支定义:variant.expression,继承边界:variant.inherit});
   connect(v,'relation','v7',relation.id,relation.label,'所属关系');connect(row,'variant','v7',variant.id,variant.when||variant.id,'关系变体');
  }
 }
 for(const dependency of model.dependencies){
  const row=add('dependency','v7',dependency.id,endpoint(dependency.from)+' → '+endpoint(dependency.to),dependency.note,dependency.category||dependency.role,dependency,
   {依赖作用:dependency.role,起点:endpoint(dependency.from),终点:endpoint(dependency.to),适用条件:dependency.when,实现依据:dependency.code},[paragraph('解释与边界',dependency.note,dependency.endpointPolicy,dependency.constraintMeaning)]);
  bindProperty(row,dependency.from);bindProperty(row,dependency.to);connect(row,'relation','v7',dependency.application,'查看所属关系应用','关系应用');
 }
 for(const [index,mapping] of model.sourceMappings.entries()){
  const table=sourceTables.get(mapping.table),field=table?.fields.find(f=>f.id===mapping.field);
  const row=add('mapping','v7',String(index),(table?.title||mapping.table)+' · '+(field?.name||mapping.field)+' → '+endpoint([mapping.owner,mapping.property]),
   `这条登记把“${table?.title}”的“${field?.name}”连接到“${endpoint([mapping.owner,mapping.property])}”，用于追溯来源；来源绑定本身不是数量等式。`,'显式来源绑定',mapping);
  bindSource(row,mapping.table,mapping.field);bindProperty(row,[mapping.owner,mapping.property]);
 }
 for(const readPath of model.readPaths){
  const row=add('path','v7',readPath.id,readPath.title,readPath.policy,'关联读取',readPath,{采用范围:readPath.scope,缺失时如何处理:readPath.onMissing},[paragraph('按什么顺序读取',readPath.steps.map(endpoint).join(' → ')),paragraph('读取边界',readPath.policy)]);
  for(const pair of readPath.steps)bindProperty(row,pair);for(const item of readPath.sources)bindSource(row,item.table,item.field);
 }
 for(const action of model.actionCapabilities){
  const row=add('action','v7',action.id,action.label,action.description,'行动能力定义',action,{业务角色:plain(action.actors),执行前提:action.preconditions,输入:plain(action.inputs),影响:plain(action.effects)});
  connect(row,'entity','v7',action.entity,entities.get(action.entity)?.title||action.entity,'所属本体');
  for(const id of action.constraintIds||[])connect(row,'constraint','v7',id,'查看行动约束 '+id,'关联约束');
 }
 for(const constraint of model.constraints){
  const row=add('constraint','v7',constraint.id,constraint.description,constraint.evaluation,'图谱约束说明',constraint,{来源说明:constraint.source,约束性质:constraint.severity,判断边界:constraint.evaluation});
  if(constraint.application)connect(row,'relation','v7',constraint.application,'查看关系应用','所属关系');
  if(constraint.dependency)connect(row,'dependency','v7',constraint.dependency,'查看字段依据','字段依赖');
 }
 for(const step of model.processSteps){
  const row=add('process','v7',step.id,step.title,step.details||step.summary,'业务流程',step,{业务输入:step.inputs,业务输出:step.outputs,检查内容:step.checks,实现依据:step.code});
  for(const id of step.entities)connect(row,'entity','v7',id,entities.get(id)?.title||id,'涉及本体');
  for(const id of step.applications)connect(row,'relation','v7',id,'关系应用 '+id,'涉及关系');
 }
 for(const [key,value] of Object.entries(model.storage))add('storage','v7',key,({index:'数据集目录',snapshot:'业务快照',inputs:'输入记录',result:'排程结果',query:'查询派生',scope:'登记范围'})[key]||key,value,'存储与取数说明',{key,description:value},{取数说明:value});
 for(const [collection,values] of Object.entries(model.owlReference))if(Array.isArray(values))for(const [index,item] of values.entries()){
  const title=item.label||item.title||item.id||'OWL '+collection+' '+(index+1),kind=plain(item.types)||({rules:'参考规则',dependencies:'参考依赖',terms:'模型条目',schema:'本体定义'})[collection]||'参考定义';
  add('reference','owl',collection+':'+index,title,`“${title}”是原 OWL 保存的${kind}，供与 APS 定义对照。${model.owlReference.policy}`,
   kind,item,{参考文件:model.owlReference.filename,原件校验:model.owlReference.sha256,参考本体:model.owlReference.ontology,参考类别:collection});
 }
 // Only existing, explicit bindings become links; no field-name equality is promoted to a relationship.
 for(const row of rows)row.links=row.links.filter((link,index,list)=>lookup.has(link.id)&&list.findIndex(x=>x.id===link.id&&x.group===link.group)===index);
 const reverse=new Map();
 for(const row of rows)for(const link of row.links){
  const incoming=reverse.get(link.id)||[];incoming.push({id:row.id,label:row.title,group:'反向追溯',category:row.category});reverse.set(link.id,incoming);
 }
 const byCategory=category=>category==='metric'?rows.filter(r=>r.metric):rows.filter(r=>r.category===category);
 const categories=[...assetCategories];categories.splice(7,0,{id:'variant',label:'关系场景与变体'});
 const counts=categories.map(c=>({...c,count:byCategory(c.id).length}));
 const search=new Map(rows.map(row=>[row.id,JSON.stringify([row.title,row.summary,row.kind,row.status,row.facts,row.sections,row.raw]).toLocaleLowerCase()]));
 const assetFilters=createAssetFilters({rows,lookup,model});
 function select(options={}){
  const {q='',category='',scope='',kind='',status='',facets='{}',page=1,limit=40}=options;
  if([q,category,scope,kind,status].some(v=>typeof v!=='string')||q.length>200||kind.length>100||status.length>100)fail('查询内容或筛选条件无效。');
  if(category&&!categories.some(c=>c.id===category)||scope&&!scopes.some(s=>s.id===scope))fail('请选择已登记的资产分类和资料来源。');
  const n=Number(page),size=Number(limit);if(!Number.isSafeInteger(n)||n<1||!Number.isSafeInteger(size)||size<1||size>100)fail('资产清单页码无效。');
  const words=q.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  let selected;try{selected=assetFilters.parse(category,facets);}catch(error){fail(error.message);}
  const candidates=rows.filter(row=>(!category||(category==='metric'?row.metric:row.category===category))&&(!scope||row.scope===scope)&&words.every(word=>search.get(row.id).includes(word)));
  const legacy=candidates.filter(row=>(!kind||row.kind===kind)&&(!status||row.status===status));
  const items=legacy.filter(row=>assetFilters.matches(row,category,selected));
  const pages=Math.max(1,Math.ceil(items.length/size)),current=Math.min(n,pages);
  return {items,current,pages,size,filters:assetFilters.options(category,legacy,selected),kinds:[...new Set(candidates.filter(row=>!status||row.status===status).map(row=>row.kind))].sort(),statuses:[...new Set(candidates.filter(row=>!kind||row.kind===kind).map(row=>row.status))].sort()};
 }
 const summary=row=>({id:row.id,title:row.title,category:row.category,scope:row.scope,kind:row.kind,status:row.status,summary:row.summary,table:row.table});
 return {
  list(options){const {items,current,pages,size,kinds,statuses,filters}=select(options);return {source,categories:counts,scopes,kinds,statuses,filters,category:options?.category||'',total:items.length,page:current,pages,
   items:items.slice((current-1)*size,current*size).map(summary),totals:{assets:rows.length,currentTables:Object.keys(schema.tables).length,currentFields:Object.values(schema.tables).reduce((sum,t)=>sum+t.fields.length,0),graphTables:model.sourceTables.length,graphFields:model.sourceTables.reduce((sum,t)=>sum+t.fields.length,0),entities:model.nodes.length,properties:model.nodes.reduce((sum,n)=>sum+n.fields.length,0),sourceMappings:model.sourceMappings.length}};},
  detail(id){
   if(typeof id!=='string'||!/^DA-[a-f0-9]{20}$/.test(id)||!lookup.has(id))throw Object.assign(Error('未找到此数据资产。'),{status:404,code:'DATA_ASSET_NOT_FOUND'});
   const row=lookup.get(id);return {...row,scopeLabel:scopes.find(s=>s.id===row.scope).label,categoryLabel:categories.find(c=>c.id===row.category).label,
    links:row.links.map(link=>({...link,category:lookup.get(link.id).category,scope:lookup.get(link.id).scope})),incoming:reverse.get(id)||[]};
  },
 };
}

let cached;
export function dataAssetCatalog(){
 if(!cached){
  const graphPath=path.resolve('public/knowledge/aps-ontology-v7.html.txt');
  const graphText=fs.readFileSync(fs.existsSync(graphPath)?graphPath:path.resolve('dist/knowledge/aps-ontology-v7.html.txt'),'utf8');
  const schemaText=fs.readFileSync(new URL('./workbook-schema.json',import.meta.url),'utf8');
  cached=createDataAssetCatalog({graphText,schemaText});
 }
 return cached;
}
