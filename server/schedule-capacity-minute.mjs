import {eventPeak,unionMinutes,weightSharedResource} from './workbook-minute.mjs';

const ratio=(used,available)=>available>0&&used!==null?used/available:null;
const number=value=>value===null||value===undefined||value===''||!Number.isFinite(Number(value))?null:Number(value);
const intersects=(a,b)=>a.flatMap(x=>b.map(y=>({start:Math.max(x.start,y.start),end:Math.min(x.end,y.end)})).filter(x=>x.start<x.end));

export function minuteEquipmentLoad(resource,crews,calendar,day,shifts,own,stops,startedKg){
 const start=day*1440,end=start+1440,id=resource['资源编号'],shiftBound=resource['生产日历方式']==='工厂班次';
 const enabled=number(resource['可用数量'])>0,shared=weightSharedResource(resource);
 const stopped=unionMinutes(stops,start,end),naturalMinutes=unionMinutes(own,start,end);
 const eligible=crews.map(c=>({crew:c,today:shifts(c,day,id)}));
 const windows=shiftBound?eligible.flatMap(({crew,today})=>[...shifts(crew,day-1,id),...today]):[{start,end}];
 const workStops=intersects(windows,stops),occupied=intersects(windows,own);
 const availableMinutes=!enabled?0:shiftBound&&(!calendar||!crews.length)?null:unionMinutes(windows,start,end)-unionMinutes(workStops,start,end);
 const occupiedMinutes=availableMinutes===null?null:unionMinutes(occupied,start,end)-unionMinutes(intersects(occupied,stops),start,end);
 const ratedKg=number(resource['标准日产能千克']),factoryShifts=number(calendar?.['生产班次数']),factoryStandard=number(calendar?.['日产能分母']);
 const capacities=eligible.flatMap(({crew,today})=>{
  const standard=number(crew['标准日班次数']);
  if(!(standard>0)||!(factoryStandard>0)||factoryShifts===null||ratedKg===null)return [];
  const regular=today.filter(s=>!s.overtime).length,overtime=today.filter(s=>s.overtime).reduce((n,s)=>n+s.capacityKg,0);
  return [ratedKg*Math.min(factoryShifts/factoryStandard,regular/standard)+overtime];
 });
 const dailyKg=!enabled?0:capacities.length?Math.max(...capacities):null;
 const spaceKg=number(resource['同时占位上限千克']),peak=shared&&own.some(o=>number(o.quantity)===null)?null:eventPeak(own.map(o=>({...o,amount:shared?Number(o.quantity):1})),start,end);
 const used=shared?peak:occupiedMinutes,available=shared?(enabled?spaceKg:0):availableMinutes;
 const occupancyLoad=ratio(used,available),kgLoad=ratio(startedKg,dailyKg),loads=[occupancyLoad,kgLoad].filter(n=>n!==null);
 return {used,available,unit:shared?'占位千克（峰值）':'可用时段内分钟',load:loads.length?Math.max(...loads):null,occupancyLoad,startedKg,dailyKg,stopped,naturalMinutes,availableMinutes,occupiedMinutes,peak,
  overload:(!enabled&&naturalMinutes>0)||(peak!==null&&(shared?spaceKg!==null&&peak>spaceKg+1e-6:peak>1))||(dailyKg!==null&&startedKg>dailyKg+1e-6),
  parameters:{标准日产能千克:ratedKg,单次批量上限千克:number(resource['单次批量上限千克']),生产班次数:factoryShifts,日产能分母:factoryStandard,...(shared?{同时占位上限千克:spaceKg}:{})},
  explanation:(shared?'按同时占位千克峰值核对重量共享设备。':'按班次或自然日历扣除已知停机，计算可用时段内占用。')+'任务、清洗与在制的自然占用采用区间并集。开工批量按开工日计入，日量上限取兼容班组各自折算后的最大值。'};
}

export function minuteCrewLoad(input,crew,segments,start,end){
 const id=crew['班组编号'],base=number(crew['每班可用人数']);
 const changes=(input.scenarioConditions?.personnel||[]).filter(o=>o.crew===id);
 const events=new Map([[start,[0,0]]]);
 function add(a,b,amount,dimension){
  a=Math.max(a,start);b=Math.min(b,end);
  if(a>=b)return;
  for(const [minute,delta] of [[a,amount],[b,-amount]]){
   if(!events.has(minute))events.set(minute,[0,0]);
   events.get(minute)[dimension]+=delta;
  }
 }
 let people=0,capacity=base,used=0,available=base,load=0,overload=false;
 const unknown=base===null||segments.some(o=>number(o.amount)===null);
 if(unknown)return {used:null,available,load:null,overload};
 for(const o of segments)add(o.start,o.end,Number(o.amount),0);
 for(const o of changes)add(o.start,o.end,o.after-o.before,1);
 for(const [minute,[delta,extra]] of [...events].sort((a,b)=>a[0]-b[0])){
  if(minute>=end)break;
  people+=delta;capacity+=extra;
  const weight=capacity>0?people/capacity:people>0?Infinity:0;
  if(weight>load||weight===load&&people>used){used=people;available=capacity;load=weight;}
  if(people>capacity)overload=true;
 }
 return {used,available,load:Number.isFinite(load)&&(used>0||available>0)?load:null,overload};
}
