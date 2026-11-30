import {workbookRunLabel,workbookCheckLabel} from './lib/workbook-run-status.mjs';
type Choice='basic'|'cp-sat';
type Budget={solveSeconds:number;source:string;version:string};
export type SolverSelection={solver:Choice;solverMaxSeconds?:number};
type Availability={available:boolean;reason?:string};
// Controlled by the current trial's owner. No local/session storage or global
// preference: callers initialize a new blank trial to {solver:'basic'}.
export function SolverChoice({value,onChange,budget,availability,disabled=false}:{value:SolverSelection;onChange:(next:SolverSelection)=>void;budget?:Budget;availability?:Availability;disabled?:boolean}){
 return <fieldset disabled={disabled}><legend>本次生产计划求解器</legend>
  <label>求解器<select aria-label="生产计划求解器" value={value.solver} onChange={e=>onChange({solver:e.target.value as Choice})}><option value="basic">基础求解器（默认）</option><option value="cp-sat">CP-SAT</option></select></label>
  {value.solver==='cp-sat'&&<><p>可行性求解。按相同冻结输入和必要业务约束计算，结果仍须独立检查。</p>
   {budget?<label>最大求解时长（秒）<input aria-label="最大求解时长（秒）" type="number" min="0" max={budget.solveSeconds} step="any" value={value.solverMaxSeconds??budget.solveSeconds} onChange={e=>onChange({...value,solverMaxSeconds:e.target.value.trim()?Number(e.target.value):NaN})}/><small>有效预算来源：{budget.source} · {budget.version}；交付及检查另有预留</small></label>:<p role="status">尚未核实有效求解预算，请先检查本次范围。</p>}
   {availability?.available===false&&<p role="status">CP-SAT当前不可用：{availability.reason||'请检查本次范围以定位原因'}。可以主动切换基础求解器，创建新的试算。</p>}
  </>}
 </fieldset>;
}
export function SolverRunSource({solver,status,inline=false}:{solver?:any;status?:string;inline?:boolean}){
 if(!solver)return <p>历史原流程，未记录求解器版本</p>;
 const name=(value:string)=>value==='basic'?'基础求解器（basic）':value==='cp-sat'?'CP-SAT':value||'未记录';
 const recordedStop=solver.stopReason,stopIsStatus=['queued','running','cancelling','no_solution','completed','partial','failed','timed_out','cancelled'].includes(recordedStop);
 const heading=<>实际求解器：{solver.actual==='cp-sat'?'CP-SAT':solver.actual==='basic'?'基础求解器':'未执行'} · {solver.version||'未记录'}</>;
 const fields=<dl><dt>请求选择</dt><dd>{name(solver.requested)}</dd>{solver.optimizationAlgorithm&&<><dt>排产算法</dt><dd>{solver.optimizationAlgorithm.name}{solver.optimizationSearch&&' · '+solver.optimizationSearch.evaluatedNeighbors+' 个邻域已试算'}</dd></>}<dt>原始求解状态</dt><dd>{solver.actual==='basic'?'不适用（基础求解器不返回 CP-SAT 原始状态）':solver.rawStatus||solver.rawStatusMeaning||'未取得'}</dd><dt>状态含义</dt><dd>{solver.label||(status?workbookRunLabel(status):solver.rawStatusMeaning||'未记录')}</dd><dt>停止原因</dt><dd>{stopIsStatus?workbookRunLabel(recordedStop):recordedStop||'未单独记录'}</dd><dt>独立检查</dt><dd>{workbookCheckLabel(solver.independentCheck?.status)}</dd></dl>;
 return inline?<div><strong>{heading}</strong>{fields}</div>:<details><summary>{heading}</summary>{fields}</details>;
}
