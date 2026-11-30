import {metricNumber as n,metricUnit as unit} from './workbook-material-indicators.mjs';
import {routeMinutes} from './workbook-minute.mjs';
const rows=(d,t)=>d.tables?.[t]||[];
export function projectionBase(v,clock){const current=n(v.run.selection.currentDay);return Math.max(clock.at,current===null?clock.at:current*1440);}
// These dates are display-only lower-bound estimates. They never contribute
// to inventory, reservations, confirmed transit, or feasible production supply.
export function procurementProjection(v,{material,id,u,order,relationId,clock}){
 const d=v.input,all=rows(d,'供应商与供货条件').filter(r=>(!r['物料编号']||r['物料编号']===id)&&unit(r['数量单位']??u)===u),selected=all.find(r=>r['供货关系编号']===(relationId||material?.['参考供货关系编号']));
 let lead=n(selected?.['采购导期天数']),source=selected?'供货关系 '+selected['供货关系编号']+' / 采购导期天数':'';
 if(lead===null){const candidates=all.map(r=>({r,days:n(r['采购导期天数'])})).filter(x=>x.days!==null&&x.days>=0).sort((a,b)=>a.days-b.days);if(candidates.length){lead=candidates[0].days;source='适用供货关系最短采购导期 / '+candidates[0].r['供货关系编号'];}}
 if(lead===null){lead=n(material?.['采购提前期天数']);source='物料主数据 / 采购提前期天数';}
 const base=order===null?projectionBase(v,clock):Math.max(order,projectionBase(v,clock));
 return {base,arrival:lead===null||lead<0?null:base+lead*1440,cycleDays:lead,basis:lead===null?'未保存有效采购周期，不能推算日期':source+' = '+lead+' 天；最早发起日 + 采购导期，不含检验期；未计资源、缺料及延期风险'};
}
export function productionProjection(v,{material,id,quantity,clock,wipId,start}){
 const d=v.input,routes=[...rows(d,'工艺路线'),...(d.mapping?.sfRoutes||[])].filter(r=>r['成品编号']===id),mapping=(d.mapping?.wip_remaining||[]).find(w=>w.id===wipId),factor=v.run.result.timeUnit==='minute'?1:1440;
 let base=projectionBase(v,clock),days=null,basis='';
 if(mapping&&Array.isArray(mapping.remaining_route_steps)&&mapping.remaining_route_steps.length){
  const occupied=v.run.result.timeUnit==='minute'?n(mapping.current_occupancy_minute_interval?.[1]):n(mapping.current_occupancy_day_interval?.[1]);if(occupied!==null)base=Math.max(base,occupied*factor);
  const remaining=mapping.remaining_route_steps.map(id=>routes.find(r=>r['路线工序编号']===id));
  if(remaining.every(Boolean)&&quantity!==null){let minutes=0,known=true;for(const route of remaining){try{minutes+=routeMinutes(route,quantity);}catch{const fixed=n(route['跨日历时天数']);if(fixed>0)minutes+=fixed*1440;else known=false;}}if(known){days=Math.ceil(minutes/1440);basis='在制剩余工序 '+mapping.remaining_route_steps.join('、')+' / 最短参数历时合计 '+minutes+' 分钟，按天向上取整为 '+days+' 天；基准不早于当前占位结束';}}
 }
 if(days===null){days=n(material?.['生产提前期天数']);basis='物料主数据 / 生产提前期天数 = '+(days===null?'-':days)+' 天（'+(wipId?'剩余工序时长不完整，按本级生产周期参考':'本级最小生产周期')+'）';if(!wipId&&start!==null)base=Math.max(base,start);}
 if(days===null&&routes.length&&quantity!==null){try{const minutes=routes.reduce((s,r)=>s+routeMinutes(r,quantity),0);days=Math.ceil(minutes/1440);basis='工艺路线参数历时合计 '+minutes+' 分钟，按天向上取整为 '+days+' 天';}catch{}}
 return {base,finish:days===null||days<0?null:base+days*1440,cycleDays:days,basis:basis+'；仅为未确认完工参考，不代表资源、物料、日历约束已满足'};
}
