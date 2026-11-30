import {rows} from './workbook-model.mjs';
// Theory identifies the capacity bottleneck; actual utilisation is a separate
// source of checks. A resource can constrain steady-state output with no task.
export function scheduleCapacitySuggestions(input,options,resources,theoretical,day){
 const out=new Map(),selected=theoretical?.selected,byId=new Map(options.map(o=>[o.id,o])),routes=[...rows(input,'工艺路线'),...(input.mapping?.sfRoutes||[])];
 const add=(o,after,label,reason,priority)=>{if(!o||!Number.isFinite(after)||after===o.value||o.max!==undefined&&after>o.max||out.has(o.id))return;out.set(o.id,{id:o.id,label,reason,priority,patch:{id:o.id,before:o.value,after}});};
 const people=(id,reason,priority)=>{const o=byId.get('CP119|'+id+'|每班可用人数');add(o,o?.value+2,(o?.name||id)+'增配2名同技能班组人员',reason+'；提高每班可用人数，仍须重排核对设备、工装和物料。',priority);};
 for(const b of selected?.bottlenecks||[]){
  const why='当前联合上限 '+selected.total+' kg/日，受“'+b.name+'”约束',key=b.source.key;
  if(b.kind==='crew'){
   people(key,why,0);
   const related=routes.filter(r=>r['班组编号']===key),crew=rows(input,'班组资源').find(r=>r['班组编号']===key),sunday=new Date(selected.date+'T00:00:00Z').getUTCDay()===0;
   const shifts=sunday?Number(crew?.['周日班次数']):Number(crew?.['标准日班次数']),standard=Number(crew?.['标准日班次数']),calendar=selected.calendar;
   if(sunday&&shifts<standard){const o=options.find(o=>o.object===key&&o.field==='周日班次数');add(o,Math.min(standard,shifts+1),(o?.name||key)+'增加周日工作班次',why+'；本日班组 '+shifts+' / 标准 '+standard+' 班。延长有效工作时间须同时满足工厂开工与班次。',1);}
   if(calendar?.actualShifts<Math.min(3,calendar.standardShifts,shifts/standard*calendar.standardShifts)){const o=options.find(o=>o.table==='工厂日历'&&o.object===String(day)&&o.field==='生产班次数');add(o,Math.min(3,o?.value+1),'本日增加1个生产班次',why+'；工厂班次少于班组可用班次。增加工时通过本日原生班次参数表达，仍受日历交集约束。',1);}
   const groups=new Set(related.map(r=>r['设备组编号']));
   for(const r of rows(input,'设备与工装').filter(r=>r['资源类别']==='设备'&&groups.has(r['资源组编号'])&&Number(r['可用数量']??1)>0)){
    const o=options.find(o=>o.object===r['资源编号']&&o.field==='标准日产能千克');add(o,Math.round(o?.value*1.2*1000)/1000,(r['资源名称']||r['资源编号'])+'提高处理效率20%',why+'；该班组参与此设备工序。以标准日产能提高20%模拟可变加工效率，固定跨日历时不缩短；单项可能仍受其他约束。',2);
   }
  }else{
   const ids=b.kind==='equipment'?rows(input,'设备与工装').filter(r=>r['资源类别']==='设备'&&r['资源组编号']===key).map(r=>r['资源编号']):[...new Set([...Object.entries(input.mapping?.tool_pools||{}).filter(([name])=>name===key||b.id.includes(name)).flatMap(([,ids])=>ids),...rows(input,'设备与工装').filter(r=>r['资源类别']==='工装'&&(r['资源组名称']===key||b.id.includes(r['资源组名称']||'\0'))).map(r=>r['资源编号'])])];
   for(const id of ids){const o=byId.get('add|'+id);add(o,1,(o?.name||id)+(b.kind==='tools'?'新增1套同型工装':'新增1台兼容设备'),why+'；增加独立实体后仍须真实重排验证改善。',0);}
  }
 }
 for(const r of resources.filter(r=>r.overload||r.load!==null&&r.load>=.9)){
  if(r.kind==='crew')people(r.id,'实际同时用人峰值 '+r.used+' / '+r.available+' 人',10);
  else {
   const o=byId.get('add|'+r.id),usage=r.used===null?'占用待核':r.used+' / '+r.available+' '+r.unit;
   const daily=r.dailyKg>0&&r.startedKg/r.dailyKg>=.9?'，开工日投产 '+r.startedKg+' / '+r.dailyKg+' 千克':'';
   add(o,1,r.name+(r.kind==='tools'?'新增1套同型工装':'新增1台兼容设备'),'实际 '+usage+daily+'；增加资源后仍需重排，核查设备、人员、工装及物料配套。',10);
  }
 }
 return [...out.values()].sort((a,b)=>a.priority-b.priority);
}
