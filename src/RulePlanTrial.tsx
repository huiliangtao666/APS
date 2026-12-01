type GradeMetrics={grade:string;total:number;scheduled:number;onTime:number;unplanned:number;late:number};
export type PlanTrial={status:string;summary:string;comparison?:{before:GradeMetrics[];after:GradeMetrics[];improvement:number};changedTasks?:number;bottlenecks?:{reason:string;count:number}[];findings?:string[]};
const countChange=(before:number,after:number)=>after>before?'增加'+(after-before)+'条':after<before?'减少'+(before-after)+'条':'保持'+after+'条';
export function trialBusinessSummary(trial:PlanTrial){
 const comparison=trial.comparison;if(!comparison)return [];
 const sum=(rows:GradeMetrics[],field:'scheduled'|'onTime'|'late')=>rows.reduce((n,r)=>n+r[field],0);
 const after=sum(comparison.after,'scheduled'),before=sum(comparison.before,'scheduled');
 const total='本次试排完整安排了'+after+'条需求，'+(after===before?'与原计划相同':'比原计划'+countChange(before,after))+'，其中'+sum(comparison.after,'onTime')+'条预计准时到货，'+sum(comparison.after,'late')+'条预计迟交。';
 const changes=comparison.after.map((row,i)=>row.scheduled===comparison.before[i].scheduled?null:row.grade+'需求的排入数量'+countChange(comparison.before[i].scheduled,row.scheduled)).filter(Boolean);
 return [total,...(changes.length?[changes.join('，')+'。']:[])];
}
function bottleneckSentence(reason:string,count:number){
 const clean=reason.split(' / ')[0],match=clean.match(/^([^：]+)：(.+)$/);
 if(match)return match[1]+'需求中，有'+count+'条在“'+match[2]+'”环节未找到可用安排。';
 return '仍有'+count+'条需求未完整排入，记录的限制是“'+clean+'”。';
}
export function RulePlanTrial({trial,onApply,disabled,applied,applying,canPlan=true}:{trial:PlanTrial;onApply:()=>void;disabled?:boolean;applied?:boolean;applying?:boolean;canPlan?:boolean}){
 const focus=trial.bottlenecks?.filter(item=>item.reason.includes('：'));
 const reasons=focus?.length?focus:trial.bottlenecks?.slice(0,2);
 return <section className="aps-ai-plan-trial" aria-label="实际试排结果">
  <h3>排程结果</h3>
  {trial.comparison&&<table><caption>各项数量均按“原计划 → 本次试排”显示。</caption><thead><tr><th>客户等级</th><th>完整排入</th><th>准时</th><th>未排</th><th>迟交</th></tr></thead>
   <tbody>{trial.comparison.after.map((row,i)=>{const before=trial.comparison!.before[i];return <tr key={row.grade}><th>{row.grade}</th>
    <td>{before.scheduled} → {row.scheduled}</td><td>{before.onTime} → {row.onTime}</td><td>{before.unplanned} → {row.unplanned}</td><td>{before.late} → {row.late}</td></tr>;})}</tbody></table>}
  {trialBusinessSummary(trial).map((line,i)=><p key={i}>{line}</p>)}
  {!!reasons?.length&&<p>{reasons.map(item=>bottleneckSentence(item.reason,item.count)).join('')}</p>}
  <p>{applied?'这份试排结果已用于更新计划。':applying?'正在用这份试排结果更新当前计划。':trial.status==='passed'?'这份试排结果已经通过独立校验，确认采用后将更新当前计划。':trial.summary}</p>
  {trial.status==='passed'&&(applied?<span className="aps-ai-confirmed">已采用试排结果</span>:applying?<span className="aps-ai-confirmed">正在更新当前计划…</span>:canPlan?
   <button type="button" className="aps-ai-confirm" disabled={disabled} onClick={onApply}>采用试排结果，更新当前计划</button>:<span>采用试排结果需要排程维护权限。</span>)}
  <details className="aps-ai-trial-details"><summary>查看试排依据与限制</summary>
   {trial.changedTasks!==undefined&&<p>与原计划相比，本次有{trial.changedTasks}项工序安排发生变化，采用后相应的任务及到货安排也会更新。</p>}
   {trial.findings?.map((line,i)=><p key={i}>{line}</p>)}
   {!!trial.bottlenecks?.length&&<p>{trial.bottlenecks.map(item=>bottleneckSentence(item.reason,item.count)).join('')}</p>}
  </details>
 </section>;
}
