import {useEffect,useState} from 'react';
import {workbookDate} from './lib/workbook-dates';

type DeliveryMetrics = {
 scheduled:number; onTime:number; unplanned:number; unplannedKg:number; lateDays:number; cleaningMinutes:number|null;
};
type DeliveryTrial = {
 id:string; strategy:string; status:'running'|'improved'|'unchanged'|'failed'|'interrupted';
 before:DeliveryMetrics; after?:DeliveryMetrics; improvements:number[]; budgetSeconds:number;
 trace:{algorithm:string; demands:number; accepted:boolean; lateDays:number}[];
 changes?:{id:string; latestArrivalDay:number; before:number; after:number; beforeLate:number; afterLate:number}[];
 stop?:'budget'|'zero'|'no_neighborhood'|'interrupted'; checkScope?:string[]; message?:string;
};
type DeliveryTrialHistory = {
 version:number; demandCount:number; startDay:number; endDay:number;
 stages:{label:string; metrics:DeliveryMetrics}[];
 onTimeCoverage?:{groupId:string; before:DeliveryMetrics; after:DeliveryMetrics};
};
type Props = {
 groupId:string; demandCount:number; selected:string; selectedLabel:string; canStart:boolean; api:(path:string,body?:object)=>Promise<any>;
 nameFor:(strategy:string)=>string; onActive:(active:boolean)=>void;
 unavailableReason?:string;
};
const statuses={running:'计算中',improved:'校验通过',unchanged:'保留起始方案',failed:'试算失败',interrupted:'已中断'};
const number=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2});
const metrics=[
 ['累计逾期（订单·天）','lateDays'],['按期（笔）','onTime'],['已排（笔）','scheduled'],
 ['未排（笔）','unplanned'],['未排重量（千克）','unplannedKg'],['清洗（分钟）','cleaningMinutes']
] as const;

export function WorkbookDeliveryTrial({groupId,demandCount,selected,selectedLabel,canStart,api,nameFor,onActive,unavailableReason}:Props) {
 const [trial,setTrial]=useState<DeliveryTrial|null>(),[error,setError]=useState(''),[starting,setStarting]=useState(false);
 const [history,setHistory]=useState<DeliveryTrialHistory|null>(null),[historyError,setHistoryError]=useState(false);
 const url='/workbooks/optimizations/'+encodeURIComponent(groupId)+'/delivery-trial';
 const running=trial?.status==='running';
 useEffect(()=>{
  let live=true;
  api(url).then(value=>{if(live)setTrial(value);}).catch(error=>{if(live){setTrial(null);setError(error.message);}});
  api(url+'/history').then(value=>{if(live)setHistory(value);}).catch(()=>{if(live)setHistoryError(true);});
  return()=>{live=false;};
 },[url,api]);
 useEffect(()=>{
  onActive(Boolean(running||starting));
  return()=>onActive(false);
 },[running,starting,onActive]);
 useEffect(()=>{
  if(!running)return;
  let live=true,timer:number;
  function poll(){
   timer=window.setTimeout(async()=>{
    try{
     const value=await api(url);
     if(live){setTrial(value);setError('');if(value?.status==='running')poll();}
    }catch(error){if(live){setError(error instanceof Error?error.message:'未能读取试算进度');poll();}}
   },3000);
  }
  poll();
  return()=>{live=false;window.clearTimeout(timer);};
 },[api,url,running]);

 async function start(){
  setStarting(true);setError('');
  try{setTrial(await api(url,{strategy:selected}));}
  catch(error){setError(error instanceof Error?error.message:'未能启动试算');}
  finally{setStarting(false);}
 }
 const changes=trial?.changes??[];
 const onTimeCoverage=history?.onTimeCoverage?.groupId===groupId?history.onTimeCoverage:undefined;
 return <section className="optimization-detail delivery-trial" aria-label="累计逾期优化试算">
  <header><h4>累计逾期优化试算</h4><span>{demandCount} 笔需求</span>{trial&&<span role="status">{statuses[trial.status]}</span>}</header>
  <p>起始方案：{selectedLabel}。保住原有排入和到货承诺，再尝试提前逾期订单。</p>
  {unavailableReason&&<p>{unavailableReason}</p>}
  <button className="primary" disabled={!canStart||trial===undefined||running||starting} onClick={()=>void start()}>试算减少累计逾期</button>
  {error&&<p role="alert">{error}</p>}
  {running&&<p role="status">已试算 {trial.trace.length} 次，计算时限 {trial.budgetSeconds} 秒。</p>}
  {trial?.message&&<p>{trial.message}</p>}
  {trial?.after&&<div className="optimization-table-scroll">
   <table aria-label="优化前后指标">
    <thead><tr><th scope="col">指标</th><th scope="col">优化前 · {nameFor(trial.strategy)}</th><th scope="col">优化后</th></tr></thead>
    <tbody>{metrics.map(([label,key])=><tr key={key}><th scope="row">{label}</th>
     <td>{trial.before[key]===null?'—':number.format(trial.before[key])}</td>
     <td>{trial.after?.[key]==null?'—':number.format(trial.after[key])}</td>
    </tr>)}</tbody>
   </table>
  </div>}
  {trial&&trial.improvements.length>1&&<p>累计逾期 · {trial.improvements.join(' → ')} 订单·天</p>}
  {trial?.stop==='budget'&&<p>达到计算时限，已保留通过校验的结果。</p>}
  {trial?.stop==='interrupted'&&trial.status==='improved'&&<p>计算中断，已保留并复核当时的最佳结果。</p>}
  {changes.length>0&&<details className="optimization-evidence">
   <summary>预计到货提前 · {changes.length} 笔</summary>
   <div className="optimization-table-scroll"><table aria-label="提前交付的需求">
    <thead><tr><th scope="col">需求</th><th scope="col">最晚到货日</th><th scope="col">原预计到货</th><th scope="col">新预计到货</th><th scope="col">逾期变化（天）</th></tr></thead>
    <tbody>{changes.map(change=><tr key={change.id}><th scope="row">{change.id}</th><td>{workbookDate(change.latestArrivalDay)}</td>
     <td>{workbookDate(change.before)}</td><td>{workbookDate(change.after)}</td><td>{change.beforeLate} → {change.afterLate}</td></tr>)}</tbody>
   </table></div>
  </details>}
  {!!trial?.trace.length&&<details className="optimization-evidence"><summary>重排记录 · {trial.trace.length} 次</summary>
   <ol>{trial.trace.map((step,index)=><li key={index}>{step.algorithm} · {step.demands} 笔 · {step.accepted?'通过并改善':'保留当时方案'} · {step.lateDays} 订单·天</li>)}</ol>
  </details>}
  {!!trial?.checkScope?.length&&<details className="optimization-evidence"><summary>校验范围</summary><p>{trial.checkScope.join('、')}</p></details>}
  {historyError&&<p role="status">历史试算记录暂未读取，可刷新页面重试。</p>}
  {onTimeCoverage&&<section className="optimization-report" aria-label="零逾期排入试算">
   <header><h4>零逾期排入试算</h4><span>本轮 {demandCount} 笔需求 · 最多逾期 0 天 · 校验通过</span></header>
   <div className="optimization-table-scroll"><table aria-label="零逾期排入前后对比">
    <thead><tr><th scope="col">指标</th><th scope="col">原 EDD</th><th scope="col">按期排入优化后</th></tr></thead>
    <tbody>{metrics.map(([label,key])=><tr key={key}><th scope="row">{label}</th>
     <td>{onTimeCoverage.before[key]===null?'—':number.format(onTimeCoverage.before[key])}</td>
     <td>{onTimeCoverage.after[key]===null?'—':number.format(onTimeCoverage.after[key])}</td>
    </tr>)}</tbody>
   </table></div>
  </section>}
  {history&&<section className="optimization-report" aria-label="已校验的独立试算">
   <header><h4>已校验的独立试算</h4><span>v{history.version} · {history.demandCount} 笔需求 · {workbookDate(history.startDay)} 至 {workbookDate(history.endDay-1)}</span></header>
   <div className="optimization-table-scroll"><table aria-label="独立试算阶段对比">
    <thead><tr><th scope="col">阶段</th><th scope="col">已排（笔）</th><th scope="col">按期（笔）</th><th scope="col">累计逾期（订单·天）</th></tr></thead>
    <tbody>{history.stages.map(({label,metrics})=><tr key={label}><th scope="row">{label}</th>
     <td>{number.format(metrics.scheduled)}</td><td>{number.format(metrics.onTime)}</td><td>{number.format(metrics.lateDays)}</td>
    </tr>)}</tbody>
   </table></div>
  </section>}
 </section>;
}
