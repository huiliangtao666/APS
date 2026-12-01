type GradeMetrics={grade:string;total:number;scheduled:number;onTime:number;unplanned:number;late:number};
export type PlanTrial={status:string;summary:string;comparison?:{before:GradeMetrics[];after:GradeMetrics[];improvement:number};changedTasks?:number;bottlenecks?:{reason:string;count:number}[];findings?:string[]};
export function RulePlanTrial({trial,onApply,disabled,applied,canPlan=true}:{trial:PlanTrial;onApply:()=>void;disabled?:boolean;applied?:boolean;canPlan?:boolean}){
 return <section className="aps-ai-plan-trial" aria-label="实际试排结果">
  <h4>实际试排结果</h4><p>{trial.summary}</p>
  {trial.comparison&&<table><thead><tr><th>客户等级</th><th>完整排入</th><th>准时</th><th>未排</th><th>迟交</th></tr></thead>
   <tbody>{trial.comparison.after.map((row,i)=>{const before=trial.comparison!.before[i];return <tr key={row.grade}><th>{row.grade}</th>
    <td>{before.scheduled} → {row.scheduled}</td><td>{before.onTime} → {row.onTime}</td><td>{before.unplanned} → {row.unplanned}</td><td>{before.late} → {row.late}</td></tr>;})}</tbody></table>}
  {trial.changedTasks!==undefined&&<p>工序安排变动 {trial.changedTasks} 项。采用后可能调整原有任务及到货安排。</p>}
  {!!trial.bottlenecks?.length&&<><p>试排后仍未排入的主要原因：</p><ul>{trial.bottlenecks.map((item,i)=><li key={i}>{item.reason}（{item.count} 笔）</li>)}</ul></>}
  {trial.findings?.map((line,i)=><p key={i}>{line}</p>)}
  <p>这是按客户等级及同等级交期顺序计算的候选，未证明全局最优。规则库提案单独确认。</p>
  {trial.status==='passed'&&(applied?<span className="aps-ai-confirmed">已记录采用试排结果</span>:canPlan?
   <button type="button" className="aps-ai-confirm" disabled={disabled} onClick={onApply}>采用试排结果，更新当前计划</button>:<span>采用试排结果需要排程维护权限。</span>)}
 </section>;
}
