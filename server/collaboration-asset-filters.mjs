// Facets come from explicit asset definitions and references, never inferred bindings.
export function createAssetFilters({rows,lookup,model}){
 const entity=new Map(model.nodes.map(item=>[item.id,item.title]));
 const table=new Map(model.sourceTables.map(item=>[item.id,item.title]));
 const relation=new Map(model.relations.map(item=>[item.id,item]));
 const names=ids=>ids.map(id=>entity.get(id)).filter(Boolean);
 const relationEntities=id=>{const item=relation.get(id);return item?names([item.a,item.b]):[];};
 const endpoints=row=>{
  if(row.category==='definition')return row.raw.applications.flatMap(relationEntities);
  if(row.category==='relation')return names([row.raw.a,row.raw.b]);
  if(row.category==='constraint')return relationEntities(row.raw.application);
  return [];
 };
 const dimension=(key,label,values)=>({key,label,values});
 const scope=dimension('scope','资料来源',row=>[row.scope]);
 const kind=label=>dimension('kind',label,row=>[row.kind]);
 const owner=label=>dimension('owner',label,row=>[row.facts.所属本体||entity.get(row.raw.entity)||entity.get(row.raw.owner)]);
 const related=dimension('entity','涉及本体',endpoints);
 const definitions={
  '':[scope,kind('资产性质')],
  table:[scope,kind('表或结构类型')],
  field:[dimension('table','所属表',row=>[row.table]),dimension('datatype','数据类型',row=>[row.facts.数据类型])],
  entity:[dimension('business','业务分类',row=>[row.facts.业务分类]),dimension('status','映射状态',row=>[row.status])],
  property:[owner('所属本体'),kind('属性角色')],
  metric:[owner('所属本体'),kind('指标类型')],
  definition:[kind('关系类型'),related],
  relation:[kind('关系类型'),related],
  variant:[dimension('relation','所属关系',row=>row.links.filter(link=>link.group==='所属关系').map(link=>lookup.get(link.id)?.title)),kind('关系类型')],
  dependency:[dimension('from','起点本体',row=>names([row.raw.from?.[0]])),dimension('to','终点本体',row=>names([row.raw.to?.[0]]))],
  mapping:[dimension('table','来源表',row=>[table.get(row.raw.table)]),owner('目标本体')],
  path:[dimension('owner','涉及本体',row=>names(row.raw.steps.map(pair=>pair[0]))),dimension('table','来源表',row=>row.raw.sources.map(item=>table.get(item.table)))],
  action:[owner('所属本体'),dimension('actor','执行角色',row=>row.raw.actors)],
  constraint:[dimension('source','约束来源',row=>[row.raw.source]),related],
  process:[dimension('owner','涉及本体',row=>names(row.raw.entities))],
  storage:[],
  reference:[dimension('collection','参考类别',row=>[row.facts.参考类别]),kind('定义类型')],
 };
 const labels={scope:{current:'当前应用结构',v7:'完整图谱 v7',owl:'OWL 参考'},collection:{rules:'参考规则',dependencies:'参考依赖',terms:'模型条目',schema:'本体定义'}};
 const cache=new Map();
 function schema(category){
  if(cache.has(category))return cache.get(category);
  const members=rows.filter(row=>!category||(category==='metric'?row.metric:row.category===category));
  const facets=(definitions[category]||[]).map(spec=>{
   const values=new Map(members.map(row=>[row.id,[...new Set((spec.values(row)||[]).filter(value=>typeof value==='string'&&value.trim()))]]));
   return {...spec,values};
  }).filter(spec=>new Set([...spec.values.values()].flat()).size>1);
  cache.set(category,facets);return facets;
 }
 function parse(category,raw='{}'){
  if(typeof raw!=='string'||raw.length>2000)throw Error('资产筛选条件无效。');
  let selected;try{selected=JSON.parse(raw);}catch{throw Error('资产筛选条件无效。');}
  const specs=schema(category);
  if(!selected||Array.isArray(selected)||typeof selected!=='object'||Object.entries(selected).some(([key,value])=>!specs.some(spec=>spec.key===key)||typeof value!=='string'||value.length>200))throw Error('请选择当前资产分类支持的筛选条件。');
  return selected;
 }
 const matches=(row,specs,selected,except)=>specs.every(spec=>spec.key===except||!selected[spec.key]||spec.values.get(row.id)?.includes(selected[spec.key]));
 function options(category,candidates,selected){
  const specs=schema(category);
  return specs.map(spec=>{
   const counts=new Map();
   for(const row of candidates)if(matches(row,specs,selected,spec.key))for(const value of spec.values.get(row.id)||[])counts.set(value,(counts.get(value)||0)+1);
   // Keep the selected value visible even when the other filters yield no matches.
   if(selected[spec.key]&&!counts.has(selected[spec.key]))counts.set(selected[spec.key],0);
   return {key:spec.key,label:spec.label,options:[...counts].sort(([a],[b])=>a.localeCompare(b,'zh-CN')).map(([value,count])=>({value,label:labels[spec.key]?.[value]||value,count}))};
  });
 }
 return {parse,options,matches:(row,category,selected)=>matches(row,schema(category),selected)};
}
