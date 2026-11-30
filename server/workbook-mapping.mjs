const rows=(d,t)=>d.tables?.[t]||[];
// Reconcile references only. Never invent a line, route, physical tool or WIP.
// Name aliases must come from an explicitly adopted mapping JSON.
export function reconcileWorkbookMapping(d){
 if(!d.mapping||d.productionContract==='workbook-minute-v2')return d;
 const m=structuredClone(d.mapping),routes=rows(d,'工艺路线'),products=new Set(routes.map(r=>r['成品编号']));
 m.sfRoutes=(m.sfRoutes||[]).filter(r=>!products.has(r['成品编号']));
 const allRoutes=[...routes,...m.sfRoutes],resources=rows(d,'设备与工装'),ids=new Set(resources.map(r=>r['资源编号']));
 const oldResources=m.resources||[],supplementalGroups=new Set(m.sfRoutes.map(r=>r['设备组编号']));
 m.resources=[...resources.map(r=>({id:r['资源编号'],line_id:m.line?.id,group:r['资源组编号'],kind:r['资源类别'],units:Number(r['可用数量']),batch_kg:Number(r['单次批量上限千克']),daily_kg:Number(r['标准日产能千克']),occupancy_kg:Number(r['同时占位上限千克'])||0})),...(m.resources||[]).filter(r=>!ids.has(r.id)&&supplementalGroups.has(r.group))];
 m.tool_pools=Object.fromEntries(Object.entries(m.tool_pools||{}).map(([type,pool])=>{
  const old=pool.filter(id=>resources.some(r=>r['资源编号']===id&&r['资源类别']==='工装'));
  // The table's explicit group name is the tool type. Custom subsets remain
  // explicit; extend a standard pool only when every member shares that type.
  const groups=new Set(old.map(id=>resources.find(r=>r['资源编号']===id)?.['资源组编号']));
  const originalGroup=oldResources.filter(r=>r.kind==='工装'&&groups.has(r.group));
  const standard=old.length&&groups.size===1&&old.every(id=>resources.find(r=>r['资源编号']===id)?.['资源组名称']===type)&&originalGroup.length>0&&originalGroup.every(r=>pool.includes(r.id));
  return [type,standard?resources.filter(r=>r['资源类别']==='工装'&&r['资源组名称']===type).map(r=>r['资源编号']):old];
 }));
 const wips=new Set(rows(d,'期初在制').map(w=>w['在制批次编号']));
 m.wip_remaining=(m.wip_remaining||[]).filter(w=>wips.has(w.id));
 m.labor_pools=structuredClone(rows(d,'班组资源'));
 m.feed_mappings=rows(d,'物料清单').flatMap(b=>{
  const previous=(m.feed_mappings||[]).filter(f=>f.bom_id===b['用量关系编号']);
  const applicable=allRoutes.filter(r=>r['成品编号']===b['父项编号']);
  if(previous.length>1)return previous; // Ambiguity must remain blocking.
  if(previous.length===1&&(!previous[0].source_feed_name||previous[0].source_feed_name===b['投料位置'])&&applicable.some(r=>r['路线工序编号']===previous[0].route_step_id))return previous;
  const name=String(b['投料位置']||'').trim();
  const direct=applicable.filter(r=>[r['路线工序编号'],r['工序编号'],r['工序名称']].includes(name));
  const alias=m.feed_name_aliases?.[name];
  const matches=direct.length?direct:typeof alias==='string'?applicable.filter(r=>r['工序名称']===alias):[];
  if(!name||matches.length!==1)return [];
  return [{bom_id:b['用量关系编号'],parent:b['父项编号'],source_feed_name:name,route_step_id:matches[0]['路线工序编号'],source:{sheet:'物料清单',row:b._row,cell:b._cells?.['投料位置']},mapping_source:direct.length?'当前文件父项及投料位置唯一匹配':'已采用映射JSON中的明确投料名称对应'}];
 });
 d.mapping=m;return d;
}
