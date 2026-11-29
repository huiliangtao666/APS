import {rows} from './workbook-model.mjs';
import {effectiveParameters} from './parameter-contract.mjs';
import {effectiveBom} from './query-reports/bom.mjs';
import {unionMinutes,weightSharedResource} from './workbook-minute.mjs';

const dayMinutes=1440;
const display=n=>Number.isFinite(n)?Math.floor((n+1e-9)*1000)/1000:null;
function number(value,label,positive=false){
 const n=Number(value);
 if(value==null||value===''||!Number.isFinite(n)||n<0||positive&&n===0)throw Error(label+'缺少有效参数');
 return n;
}
function group(rows,key){
 const groups=new Map();
 for(const row of rows){
  const id=row[key],list=groups.get(id);
  if(list)list.push(row);else groups.set(id,[row]);
 }
 return groups;
}

/** Fixed-mix continuous relaxation. Every coefficient is an optimistic
 * minimum per kg. Group budgets do not assign discrete batches to machines. */
export function minuteCapacityTheory(input,actual,shifts,day,date,products,detail){
 if(!products.length)throw Error('冻结运行没有可用于计算质量配比的需求');
 const start=day*dayMinutes,end=start+dayMinutes;
 const calendar=rows(input,'工厂日历').find(r=>Number(r['日序'])===day);
 if(!calendar)throw Error('工厂日历缺少日期：'+date);
 const actualShifts=number(calendar['生产班次数'],'生产班次数'),standardShifts=number(calendar['日产能分母'],'日产能分母',true);
 const graph=effectiveBom(input,day),crews=group(rows(input,'班组资源'),'班组编号'),resources=rows(input,'设备与工装');
 const machines=group(resources.filter(r=>r['资源类别']==='设备'),'资源组编号'),tools=new Map(resources.filter(r=>r['资源类别']==='工装').map(r=>[r['资源编号'],r]));
 const routes=rows(input,'工艺路线'),byProduct=group(routes,'成品编号'),byMachineGroup=group(routes,'设备组编号'),stops=group(actual.stops,'resource');
 const standardBatch=Number(effectiveParameters(input,input.parameterContext?.effectiveDay??day,input.parameterContext?.scope).find(p=>p['对象编号']==='GLOBAL'&&p['参数名称']==='标准生产批量千克')?.['参数值']??Infinity);
 const mass=products.reduce((total,p)=>total+p.share,0),constraints=new Map(),machineBudgets=new Map(),crewBudgets=new Map(),pools=new Map();
 const personnel=group(input.scenarioConditions?.personnel||[],'crew');
 const enabled=r=>Number(r?.['可用数量'])>0;
 function availableMinutes(windows,blocked){
  const cuts=windows.flatMap(w=>blocked.map(s=>({start:Math.max(w.start,s.start),end:Math.min(w.end,s.end)})));
  return unionMinutes(windows,start,end)-unionMinutes(cuts,start,end);
 }
 function crewBudget(crew){
  const id=crew['班组编号'];
  if(!crewBudgets.has(id)){
   const base=number(crew['每班可用人数'],id+'每班可用人数'),windows=[...shifts(crew,day-1),...shifts(crew,day)];
   const changes=(personnel.get(id)||[]).filter(c=>c.start<end&&c.end>start);
   const extra=changes.reduce((n,c)=>n+Math.max(0,c.after-c.before)*unionMinutes(windows,Math.max(start,c.start),Math.min(end,c.end)),0);
   crewBudgets.set(id,{minutes:unionMinutes(windows,start,end),people:base+changes.reduce((n,c)=>n+Math.max(0,c.after-c.before),0),budget:base*unionMinutes(windows,start,end)+extra});
  }
  return crewBudgets.get(id);
 }
 function machineBudget(machine,groupId){
  const id=machine['资源编号'];
  if(!machineBudgets.has(id)){
   const qualified=[...new Set((byMachineGroup.get(groupId)||[]).map(r=>r['班组编号']))].map(id=>crews.get(id)?.[0]).filter(Boolean);
   const windows=machine['生产日历方式']==='工厂班次'?qualified.flatMap(c=>[...shifts(c,day-1,id),...shifts(c,day,id)]):[{start,end}];
   const minutes=availableMinutes(windows,stops.get(id)||[]);
   const rated=number(machine['标准日产能千克'],id+'标准日产能',true);
   const daily=Math.max(0,...qualified.map(c=>{
    const today=shifts(c,day,id);
    return rated*Math.min(actualShifts/standardShifts,today.filter(w=>!w.overtime).length/number(c['标准日班次数'],id+'班组标准班次',true))+today.filter(w=>w.overtime).reduce((n,w)=>n+w.capacityKg,0);
   }));
   machineBudgets.set(id,{minutes:enabled(machine)?minutes:0,daily:enabled(machine)?daily:0});
  }
  return machineBudgets.get(id);
 }
 function add(id,kind,name,unit,budget,source,term,cost){
  let row=constraints.get(id);
  if(!row){row={id,kind,name,unit,budget,source,costPerKg:0,terms:[]};constraints.set(id,row);}
  row.costPerKg+=cost*term.quantityPerKg*term.mix;
  if(detail&&cost>0)row.terms.push({...term,coefficient:cost,contribution:cost*term.quantityPerKg*term.mix});
 }
 for(const product of products){
  let visits=0;
  function visit(id,factor){
   const material=graph.materials.get(id);
   if(!material||graph.bad.has(id)||++visits>2000)throw Error(id+' 的有效 BOM 无法展开');
   if(material['物料来源']!=='制造')return;
   const steps=byProduct.get(id)||[];
   if(!steps.length||new Set(steps.map(r=>r['路线编号'])).size!==1)throw Error(id+' 缺少唯一有效工艺路线');
   for(const route of steps){
    const routeId=route['路线工序编号'],groupId=route['设备组编号'],crewId=route['班组编号'],crew=crews.get(crewId)?.[0];
    const candidates=machines.get(groupId)||[];
    if(!crew||!candidates.length)throw Error(routeId+' 缺少班组或设备组');
    const type=route['所需工装类型'],required=number(route['每批工装套数'],routeId+'工装套数'),people=number(route['需求人数'],routeId+'需求人数');
    const memberIds=[...new Set(input.mapping?.tool_pools?.[type]||[])],members=memberIds.map(t=>tools.get(t));
    if(required&&(!members.length||members.some(r=>!r)))throw Error(routeId+' 缺少有效工装实体映射');
    const toolMax=required?Math.max(...members.map(r=>number(r['单次批量上限千克'],type+'工装批量',true)))*required:Infinity;
    const batch=Math.min(standardBatch,toolMax,Math.max(...candidates.map(m=>Math.min(number(m['单次批量上限千克'],groupId+'批量',true),weightSharedResource(m)?number(m['同时占位上限千克'],groupId+'占位重量',true):Infinity))));
    if(!(batch>0&&Number.isFinite(batch)))throw Error(routeId+' 缺少有效批量上限');
    const fixed=number(route['固定准备分钟'],routeId+'准备分钟'),minimum=number(route['最短工艺分钟'],routeId+'最短分钟'),process=number(route['基准加工分钟'],routeId+'加工分钟',true);
    const rate=route['工时模型']==='按量加工'?process/number(route['基准加工量千克'],routeId+'基准加工量',true):0;
    const fixedProcess=rate===0?process:0,duration=Math.max(minimum,fixed+fixedProcess+batch*rate),shortest=Math.max(1,minimum,fixed+fixedProcess);
    const participation=route['人员参与方式']==='首尾参与'?Math.min(duration,number(route['开始参与分钟'],routeId+'开始参与分钟')+number(route['结束参与分钟'],routeId+'结束参与分钟')):duration;
    const release=number(route['工装后延释放分钟'],routeId+'后延释放分钟');
    const term={productId:product.id,materialId:id,routeId,operation:route['工序名称'],sourceRow:route._row??null,quantityPerKg:factor,mix:product.share/mass,batchKg:batch,durationMinutes:duration,laborMinutes:participation,releaseMinutes:release,people,tools:required};
    const budgets=candidates.map(m=>machineBudget(m,groupId)),equipmentName=candidates[0]['资源组名称']||groupId;
    const equipmentCost=Math.min(...candidates.map(m=>weightSharedResource(m)?shortest/number(m['同时占位上限千克'],groupId+'占位重量',true):duration/batch));
    add('equipment:'+groupId,'equipment',equipmentName+' · 设备时间','设备等效分钟',budgets.reduce((n,b)=>n+b.minutes,0),{table:'设备与工装',key:groupId},term,equipmentCost);
    add('daily:'+groupId,'equipment',equipmentName+' · 日投产量','千克',budgets.reduce((n,b)=>n+b.daily,0),{table:'设备与工装',key:groupId},term,1);
    const crewLimit=crewBudget(crew),crewName=crew['班组名称']||crewId,crewSource={table:'班组资源',key:crewId};
    add('crew:'+crewId,'crew',crewName,'人·分钟',crewLimit.budget,crewSource,term,participation*people/batch);
    if(people>crewLimit.people||people>0&&crewLimit.minutes===0)add('crew-min:'+routeId,'crew',crewName+' · 单批参与条件','可行批量',0,crewSource,term,1);
    if(required){
     const n=members.filter(enabled).length,toolSource={table:'工装资源池',key:type};
     add('tools:'+type,'tools',type+' · 共享工装池','套·分钟',n*dayMinutes,toolSource,term,(duration+release)*required/batch);
     if(n<required)add('tools-min:'+routeId,'tools',type+' · 单批套数不足','可行批量',0,toolSource,term,1);
     if(!pools.has(type))pools.set(type,new Set(memberIds.filter(t=>enabled(tools.get(t)))));
    }
   }
   for(const edge of graph.children.get(id)||[]){
    const child=graph.materials.get(edge['子项编号']);
    if(child?.['物料来源']!=='制造')continue;
    const unit=edge['数量单位'],quantity=number(edge['子项基准用量'],id+'制造子件用量');
    const conversion=unit==='千克'?1:unit==='吨'?1000:number(rows(input,'单位换算').find(r=>r['物料编号']===child['物料编号']&&r['换算前单位']===unit&&r['换算后单位']==='千克')?.['换算系数'],child['物料编号']+'吨或千克换算',true);
    if(quantity>0)visit(child['物料编号'],factor*quantity*conversion/number(edge['父项基准产出千克'],id+'BOM基准数量',true));
   }
  }
  visit(product.id,1);
 }
 const pending=new Set(pools.keys());
 while(pending.size){
  const first=pending.values().next().value,types=[first],entities=new Set(pools.get(first));pending.delete(first);
  for(const type of types)for(const other of pending)if([...pools.get(other)].some(id=>pools.get(type).has(id))){
   types.push(other);pending.delete(other);for(const id of pools.get(other))entities.add(id);
  }
  if(types.length>1){
   const perType=types.map(type=>constraints.get('tools:'+type)),id='shared-tools:'+types.join('|');
   constraints.set(id,{id,kind:'tools',name:types.join(' / ')+' · 共用实体',unit:'套·分钟',budget:entities.size*dayMinutes,source:{table:'工装资源池',key:types[0]},costPerKg:perType.reduce((n,r)=>n+r.costPerKg,0),terms:perType.flatMap(r=>r.terms)});
  }
 }
 const ordered=[...constraints.values()].filter(r=>r.costPerKg>0).map(r=>({...r,limit:r.budget/r.costPerKg})).sort((a,b)=>a.limit-b.limit);
 if(!ordered.length)throw Error('没有可折算为成品产能的制造约束');
 const total=ordered[0].limit;
 if(!detail)return {total:display(total)};
 const byKind=Object.fromEntries(['equipment','tools','crew'].map(kind=>[kind,display(ordered.find(r=>r.kind===kind)?.limit)]));
 const bottlenecks=ordered.filter(r=>r.limit<=total+1e-7);
 return {date,total:display(total),byKind,bottlenecks,constraints:ordered,products:products.map(p=>({...p,sharePct:p.share/mass*100,name:graph.materials.get(p.id)?.['物料名称']})),calendar:{actualShifts,standardShifts}};
}
