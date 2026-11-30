import {useEffect,useRef,useState} from 'react';
import {workbookDate} from './lib/workbook-dates';
import {WorkbookDeliveryTrial} from './WorkbookDeliveryTrial';
import './WorkbookOptimization.css';

const objectives = {delivery: '交期优先', cleaning: '清洗更少', stability: '计划变动更少'};
const goalLabels = {onTime:'按期笔数最多', coverage:'排入笔数最多', delivery:'累计逾期最少', cleaning:'清洗时间最少'};
type Goal = keyof typeof goalLabels;
type ObjectiveDraft = {
 mode: 'single' | 'weighted'; goal: Goal; weights: Record<Goal,string>; minimumScheduled: string;
};
export const defaultObjective: ObjectiveDraft = {
 mode:'single', goal:'onTime', weights:{onTime:'60',coverage:'30',delivery:'10',cleaning:'0'}, minimumScheduled:''
};
type OptimizationObjective = {minimumScheduled:number} & (
 {mode:'single';goal:Goal} | {mode:'weighted';weights:Partial<Record<Goal,number>>}
);
const goalsFor = (minute:boolean) => (Object.keys(goalLabels) as Goal[]).filter(goal=>minute||goal!=='cleaning');
const validWeight = (weight:string) => /^\d+$/.test(weight) && Number(weight)<=100;

export function optimizationRequest(draft:ObjectiveDraft, minute:boolean, demandCount:number):OptimizationObjective|undefined {
 const minimumScheduled=Number(draft.minimumScheduled);
 if (draft.minimumScheduled!=='' && (!/^\d+$/.test(draft.minimumScheduled) || minimumScheduled>demandCount)) return;
 const goals=goalsFor(minute);
 if (draft.mode==='single') return {mode:'single',goal:goals.includes(draft.goal)?draft.goal:'onTime',minimumScheduled};
 if (!goals.every(goal=>validWeight(draft.weights[goal])) ||
     goals.reduce((total,goal)=>total+Number(draft.weights[goal]),0)!==100) return;
 return {mode:'weighted',weights:Object.fromEntries(goals.map(goal=>[goal,Number(draft.weights[goal])])),minimumScheduled};
}

const strategyNames = {baseline: '原顺序', delivery: '紧交期先排', cleaning: '同品集中', annealing: '模拟退火搜索', tabu: '禁忌邻域搜索', backfill:'跨班次补排',mergeDelivery:'紧交期先排（允许合批）'};
type Strategy = keyof typeof strategyNames;
type SearchStats = {
 evaluations:number; accepted:number; evaluatedNeighbors:number; improvements:number; maxEvaluations:number; budgetSeconds:number; reusedSeed?:boolean;
 initialOrderSource?:'frozen-input';
 stop?:'trial_limit'|'time_limit'|'no_neighborhood'|'seed_invalid';
};
type Metrics = {
 scheduled: number; unplanned: number; unplannedKg: number; late: number; lateDays: number;
 cleaningCount: number | null; cleaningMinutes: number | null; changedTasks: number | null;
 mergedBatches?:number; mergedDemands?:number;
};
type Candidate = {
 strategy: Strategy;
 status: 'queued' | 'running' | 'checked' | 'valid' | 'duplicate' | 'timed_out' | 'failed' | 'invalid' | 'interrupted';
 algorithm?: {id:string; name:string; method:string; focus?:string};
 search?: SearchStats;
 backfill?: {seedScheduled:number; added:number; onTime:number; late:number; examined:number; stop:'finished'|'budget'|'base_preserved'; extended?:{examined:number;attempts:number;added:number;withinFiveDays:number}};
 sameAs?: Strategy;
 planStatus?: 'completed' | 'partial';
 durationMs?: number;
 metrics?: Metrics;
 score?: number;
 belowMinimum?: boolean;
 message?: string;
 issues?: string[];
 checkScope?: string[];
 unplannedExamples?: string[];
 lateExamples?: string[];
};
type CandidateReport = {
 strategy: Strategy;
 unplanned: number;
 legacyUnclassified: number;
 notRecorded: number;
 deferred?:number;
 stages: {operation:string; group?:string; count:number; waitMinutes:number[]; examples:string[]}[];
 constraints: {id:string; label:string; count:number; examples?:string[]; example?:{demandId:string; predecessorEnd?:string; latestStart?:string; lateDays?:number; maxLateDays?:number}}[];
 lateness: {days:number; count:number; kg:number; examples:string[]}[];
};
type MergeMetrics={scheduled:number;late:number;tasks:number;minutes:number;cleaningMinutes:number};
type MergeOutcome={status:'scheduled'|'unplanned';arrivalDay:number|null;lateDays:number|null};
type MergeComparison={control:MergeMetrics;merged:MergeMetrics;batches:number;changed:{id:string;before:MergeOutcome;after:MergeOutcome}[]};
export type Optimization = {
 id: string;
 version: number;
 startDay: number;
 endDay: number;
 demandCount: number;
 maxLateDays?: number;
 allowDemandMerge?:boolean;
 mergeComparison?:MergeComparison;
 schedulingPolicy?:{maxLateDays:number|null;allowDemandMerge:boolean;allowShiftBackfill:boolean};
 timeUnit: 'minute' | 'day';
 status: 'running' | 'ready' | 'failed' | 'confirmed';
 priorities: (keyof typeof objectives)[];
 objective?: OptimizationObjective;
 candidates: Candidate[];
 parallelism?: number;
 candidateBudgetSeconds?:number;
 coveragePolicy?: 'shift-backfill';
 baseline?: {kind: 'saved'; runId: string; createdAt: string} | {kind: 'source_order'};
 failure?: string;
 recommended?: Strategy;
 chosen?: Strategy;
 runId?: string;
};

export function OptimizationObjectives({value, disabled, minute, demandCount, onChange}: {
 value: ObjectiveDraft; disabled: boolean; minute: boolean; demandCount: number; onChange: (next: ObjectiveDraft) => void;
}) {
 const goals=goalsFor(minute);
 const weightSum=goals.reduce((total,goal)=>total+Number(value.weights[goal]),0);
 const weightsValid=goals.every(goal=>validWeight(value.weights[goal])) && weightSum===100;
 const minimumInvalid=value.minimumScheduled!==''&&(!/^\d+$/.test(value.minimumScheduled)||Number(value.minimumScheduled)>demandCount);
 return <fieldset className="optimization-objectives" disabled={disabled}>
  <legend>优化目标</legend>
  <div className="optimization-objective-fields">
   <label>优化模式<select value={value.mode} onChange={event=>onChange({...value,mode:event.target.value as ObjectiveDraft['mode']})}>
    <option value="single">单目标优化</option>
    <option value="weighted">多目标加权优化</option>
   </select></label>
   {value.mode==='single'&&<label>目标<select value={goals.includes(value.goal)?value.goal:'onTime'} onChange={event=>onChange({...value,goal:event.target.value as Goal})}>
    {goals.map(goal=><option key={goal} value={goal}>{goalLabels[goal]}</option>)}
   </select></label>}
   <label>最少排入笔数<input type="number" min={0} max={demandCount} step={1} placeholder="不限" value={value.minimumScheduled}
    aria-invalid={minimumInvalid} onChange={event=>onChange({...value,minimumScheduled:event.target.value})}/></label>
  </div>
  {value.mode==='weighted'&&<>
   <div className="optimization-objective-fields">
    {goals.map(goal=><label key={goal}>{goalLabels[goal]}权重（%）<input type="number" min={0} max={100} step={1} value={value.weights[goal]}
     aria-invalid={!validWeight(value.weights[goal])} onChange={event=>onChange({...value,weights:{...value.weights,[goal]:event.target.value}})}/></label>)}
   </div>
   <small aria-live="polite">权重合计 {Number.isFinite(weightSum)?weightSum:'—'}%{weightsValid?'。各项按需求笔数换算，逾期以 1 天、清洗以 60 分钟为各自的计分单位。':'。请填入 0 至 100 的整数，合计须为 100%。'}</small>
  </>}
  {minimumInvalid&&<small role="alert">最少排入笔数须为 0 至本轮需求笔数之间的整数。</small>}
  <small>用于「生成对比方案」。累计逾期按已排订单计算，可同时设置最少排入笔数。</small>
 </fieldset>;
}

function optimizationObjectiveLabel(objective:OptimizationObjective) {
 const label=objective.mode==='single'
  ? '单目标 · '+goalLabels[objective.goal]
  : '多目标加权 · '+Object.entries(objective.weights).filter(([,weight])=>weight>0)
    .map(([goal,weight])=>goalLabels[goal as Goal]+' '+weight+'%').join(' / ');
 return objective.minimumScheduled>0?label+' · 最少排入 '+objective.minimumScheduled+' 笔':label;
}

const statusLabels = {
 queued: '待计算', running: '计算中', checked:'校验通过', valid: '校验通过', duplicate: '排程相同',
 timed_out: '已超时', failed: '试算失败', invalid: '校验未通过', interrupted: '已中断'
};
const searchStops = {trial_limit:'达到试算次数', time_limit:'达到时限，保留已校验解', no_neighborhood:'需求不足两笔', seed_invalid:'初始解未通过'};
const fmt = new Intl.NumberFormat('zh-CN', {maximumFractionDigits: 2});
const show = (value: number | null) => value === null ? '—' : fmt.format(value);
const date = new Intl.DateTimeFormat('zh-CN', {dateStyle: 'short', timeStyle: 'short'});

export function OptimizationComparison({group, canConfirm, onConfirm, onOpen, loadDetails, trialApi, onTrialActive}: {
 group: Optimization; canConfirm: boolean; onConfirm: (strategy: Strategy, acceptPartial: boolean) => void; onOpen: (id: string) => void;
 loadDetails?: (strategy: Strategy) => Promise<CandidateReport>;
 trialApi?: (path:string,body?:object)=>Promise<any>;
 onTrialActive?: (active:boolean)=>void;
}) {
 const [selection, setSelection] = useState<Strategy>(), [acceptPartial, setAcceptPartial] = useState(false);
 const [detailStrategy,setDetailStrategy]=useState<Strategy>();
 const chosen = group.candidates.find(c => c.strategy === selection && c.status === 'valid' && !c.belowMinimum);
 const detail=group.candidates.find(c=>c.strategy===(detailStrategy??group.chosen??group.recommended))??group.candidates[0];
 const partial = chosen?.planStatus === 'partial';
 const count = group.candidates.filter(c => c.status === 'valid' && !c.belowMinimum).length;
 const comparable = group.status === 'ready';
 const weighted=group.objective?.mode==='weighted';
 const policy=group.schedulingPolicy,backfillLabel=group.timeUnit==='minute'?'跨班次补排':'按生产日补排';
 const label=(candidate:Candidate)=>policy&&candidate.algorithm?.name||strategyNames[candidate.strategy];
 return <section className="optimization-comparison" aria-label="排程方案对比">
  <header className="optimization-heading"><h3>排程方案对比</h3>
   <span>v{group.version} · {workbookDate(group.startDay)} 至 {workbookDate(group.endDay - 1)} · {group.demandCount} 笔需求{!policy&&group.maxLateDays!==undefined&&' · 最大允许逾期 '+group.maxLateDays+' 天'}</span>
  </header>
  {policy&&<p>结果所用策略 · 最大允许逾期 {policy.maxLateDays===null?'不限':policy.maxLateDays+' 天'} · 需求合批 {policy.allowDemandMerge?'开启':'关闭'} · {backfillLabel} {policy.allowShiftBackfill?'开启':'关闭'}</p>}
  <p>{group.objective?optimizationObjectiveLabel(group.objective):'目标顺序 · '+group.priorities.map(id=>objectives[id]).join(' → ')}
   {group.parallelism!==undefined&&` · ${group.parallelism>1?`最多 ${group.parallelism} 路同时计算`:'单路执行'}`}
   {group.candidateBudgetSeconds!==undefined&&` · 同一冻结输入独立求解，每种算法最多 ${group.candidateBudgetSeconds} 秒`}</p>
  {group.coveragePolicy==='shift-backfill'&&<p>各方案在自己的初排上补排未排需求。预计逾期订单计入已排，可在方案详情查看逾期天数分布。</p>}
  {group.baseline?.kind === 'source_order' && <p>计划变动以本轮原顺序方案为基准。</p>}
  {group.baseline?.kind === 'saved' && <p>计划变动以 {date.format(new Date(group.baseline.createdAt))} 保存的同范围排程为基准。</p>}
  {!group.objective&&!group.baseline && (comparable || group.status === 'confirmed') && <p>本轮缺少可比较的基准，推荐时跳过计划变动指标。</p>}
  {!group.objective&&group.timeUnit === 'day' && <p>按日版缺少清洗分钟，推荐时跳过清洗指标。</p>}
  {group.failure && <p role="alert">{group.failure}</p>}
  {group.status === 'running' && <p role="status">正在试算及校验 · {group.candidates.filter(c => !['queued', 'running'].includes(c.status)).length} / {group.candidates.length} 种算法完成</p>}
  {comparable && <p role="status">{count} 个不同方案通过校验，可选择其中一个保存。</p>}
  <div className="optimization-table-scroll">
   <table aria-label="候选方案指标">
    <thead><tr>
     <th scope="col">采用</th>{!policy&&<th scope="col">方案</th>}<th scope="col">算法</th><th scope="col">状态</th><th scope="col">计算（秒）</th><th scope="col">已排（笔）</th>
     <th scope="col">按期（笔）</th><th scope="col">未排（笔 / 千克）</th><th scope="col">逾期（笔 / 订单·天）</th>
     <th scope="col">清洗（次 / 分钟）</th><th scope="col">变动工序任务（项）</th>
     {weighted&&<th scope="col">加权分（越低越好）</th>}
     {policy?.allowDemandMerge&&<th scope="col">合批（批 / 笔）</th>}
     {policy?.allowShiftBackfill&&<th scope="col">补排（笔）</th>}
    </tr></thead>
    <tbody>{group.candidates.map(candidate => {
     const m = candidate.metrics, name = label(candidate);
     const same=group.candidates.find(c=>c.strategy===candidate.sameAs);
     const searchStat=candidate.search&&<small className="optimization-search-stat">{candidate.search.evaluatedNeighbors} 个邻域已试算</small>;
     const incompleteBackfill=policy?.allowShiftBackfill&&m&&!candidate.backfill;
     return <tr key={candidate.strategy} className={group.recommended === candidate.strategy ? 'optimization-recommended' : undefined}>
      <td>{comparable && candidate.status === 'valid' && !candidate.belowMinimum ? <input type="radio" name={'optimization-'+group.id} aria-label={'选择'+name} checked={selection === candidate.strategy}
       disabled={!canConfirm} onChange={() => {setSelection(candidate.strategy);setAcceptPartial(false);}}/> : group.chosen === candidate.strategy ? '已确认' : '—'}</td>
      <th scope="row"><button className="optimization-algorithm-link" aria-controls="optimization-detail"
       aria-pressed={candidate.strategy===detail?.strategy} onClick={()=>setDetailStrategy(candidate.strategy)}>{name}</button>{group.recommended === candidate.strategy && <small> · 推荐</small>}{policy&&searchStat}</th>
      {!policy&&<td>{candidate.algorithm?.name || '—'}{searchStat}</td>}
      <td>{statusLabels[candidate.status]}{candidate.belowMinimum&&<small> · 未达到最少排入笔数</small>}{incompleteBackfill&&<small> · 仅初排</small>}{same&&<small> · 同「{label(same)}」</small>}</td>
      <td>{candidate.durationMs === undefined ? '—' : show(candidate.durationMs / 1000)}</td>
      <td>{m ? show(m.scheduled) : '—'}</td><td>{m ? show(m.scheduled-m.late) : '—'}</td><td>{m ? show(m.unplanned)+' / '+show(m.unplannedKg) : '—'}</td>
      <td>{m ? show(m.late)+' / '+show(m.lateDays) : '—'}</td>
      <td>{m?.cleaningCount != null ? show(m.cleaningCount)+' / '+show(m.cleaningMinutes) : '—'}</td>
      <td>{m ? show(m.changedTasks) : '—'}</td>
      {weighted&&<td>{show(candidate.score??null)}</td>}
      {policy?.allowDemandMerge&&<td>{m?.mergedBatches!==undefined?show(m.mergedBatches)+' / '+show(m.mergedDemands??0):'—'}</td>}
      {policy?.allowShiftBackfill&&<td>{candidate.backfill?.stop==='base_preserved'?'保留初排':candidate.backfill?show(candidate.backfill.added):m?'未完成':'—'}</td>}
     </tr>;
    })}</tbody>
   </table>
  </div>
  {group.mergeComparison&&<DemandMergeComparison value={group.mergeComparison}/>}
  {!policy&&group.allowDemandMerge&&!group.mergeComparison&&group.status!=='running'&&<p>合批对比需要两种紧交期方案均通过复核。</p>}
  {detail&&<CandidateExplanation key={group.id+':'+detail.strategy} candidate={detail} name={label(detail)} loadDetails={loadDetails}/>}
  {detail&&trialApi&&onTrialActive&&group.timeUnit==='minute'&&
   (comparable||group.status==='confirmed')&&<WorkbookDeliveryTrial groupId={group.id} demandCount={group.demandCount} selected={detail.strategy} selectedLabel={label(detail)}
    canStart={canConfirm&&detail.status==='valid'} api={trialApi} onActive={onTrialActive}
    unavailableReason={detail.status!=='valid'?'请选择一个通过校验的起始方案。':undefined}
    nameFor={strategy=>{const candidate=group.candidates.find(item=>item.strategy===strategy);return candidate?label(candidate):strategy;}}/>}
  {comparable && <div className="optimization-confirm">
   {!!chosen?.metrics?.late&&<p role="status" className="optimization-late-warning">逾期告警 · 所选方案预计 {show(chosen.metrics.late)} 笔逾期，合计 {show(chosen.metrics.lateDays)} 天。详情可查看天数分布。</p>}
   {partial && <label><input type="checkbox" checked={acceptPartial} disabled={!canConfirm} onChange={event => setAcceptPartial(event.target.checked)}/> 我确认此方案仍有 {chosen.metrics?.unplanned} 笔需求未排入</label>}
   <button className="primary" disabled={!canConfirm || !chosen || (partial && !acceptPartial)}
    onClick={() => {if (chosen) onConfirm(chosen.strategy, acceptPartial);}}>确认并保存所选方案</button>
  </div>}
  {group.status === 'confirmed' && group.runId && <button className="primary" onClick={() => onOpen(group.runId!)}>查看已确认排程</button>}
 </section>;
}

function CandidateExplanation({candidate:c,name,loadDetails}:{candidate:Candidate;name:string;loadDetails?:(strategy:Strategy)=>Promise<CandidateReport>}){
 const m=c.metrics,backfill=c.backfill,search=c.search;
 const [showReport,setShowReport]=useState(false);
 return <section id="optimization-detail" className="optimization-detail" aria-label={name+'方案详情'}>
  <header><h4>{name} · 方案详情</h4><span>{statusLabels[c.status]}{c.durationMs!==undefined&&' · '+show(c.durationMs/1000)+' 秒'}</span></header>
  {c.algorithm&&<dl className="optimization-detail-logic">
   <div><dt>算法逻辑</dt><dd>{c.algorithm.method}</dd></div>
   {c.algorithm.focus&&<div><dt>侧重点</dt><dd>{c.algorithm.focus}</dd></div>}
  </dl>}
  <div className="optimization-detail-outcome">
   <h5>本次排程</h5>
   {m&&<p><strong>已排 {show(m.scheduled)} 笔</strong>（按期 {show(m.scheduled-m.late)}，逾期 {show(m.late)}） · 未排 {show(m.unplanned)} 笔 / {show(m.unplannedKg)} 千克
    {m.cleaningCount!==null&&` · 清洗 ${show(m.cleaningCount)} 次 / ${show(m.cleaningMinutes)} 分钟`}
    {m.mergedBatches!==undefined&&` · 合批 ${show(m.mergedBatches)} 批 / ${show(m.mergedDemands??0)} 笔`}</p>}
   {backfill&&<p>初排 {show(backfill.seedScheduled)} 笔 · 补排新增 {show(backfill.added)} 笔（按期 {show(backfill.onTime)}，逾期 {show(backfill.late)}）
    {backfill.stop==='budget'&&' · 达到计算时限'}{backfill.stop==='base_preserved'&&' · 保留初排结果'}</p>}
   {!!backfill?.extended?.added&&<p>其中延期续排新增 {show(backfill.extended.added)} 笔，延期 5 天内 {show(backfill.extended.withinFiveDays)} 笔。</p>}
   {search&&<p>已试算 {show(search.evaluatedNeighbors)} 个邻域 · 刷新最好结果 {show(search.improvements)} 次
    {search.stop&&' · '+searchStops[search.stop]}{search.reusedSeed&&' · 复用本轮贪心初始解'}{search.initialOrderSource==='frozen-input'&&' · 独立生成初始解'}</p>}
   {search&&<details className="optimization-evidence"><summary>搜索记录</summary><p>候选评估 {search.evaluations}/{search.maxEvaluations} 次 · 接受移动 {search.accepted} 次 · 搜索预算 {search.budgetSeconds} 秒</p></details>}
   {c.message&&<p>{c.message}</p>}
   {!!c.issues?.length&&<ul>{c.issues.map(issue=><li key={issue}>{issue}</li>)}</ul>}
   {!m&&!c.message&&<p>{c.status==='queued'||c.status==='running'?'结果将在校验后显示。':statusLabels[c.status]}</p>}
  </div>
  {loadDetails&&(c.status==='valid'||c.status==='duplicate')&&<details className="optimization-evidence"
   onToggle={event=>{if(event.currentTarget.open)setShowReport(true);}}>
   <summary>未排原因和逾期分布</summary>
   {showReport&&<CandidateDetails strategy={c.strategy} load={loadDetails}/>}
  </details>}
  {!!c.checkScope?.length&&<details className="optimization-evidence"><summary>校验范围</summary><p>{c.checkScope.join('、')}</p></details>}
 </section>;
}

function DemandMergeComparison({value}:{value:MergeComparison}){
 const [page,setPage]=useState(0),size=20,pages=Math.ceil(value.changed.length/size);
 const outcome=(r:MergeOutcome)=>r.status==='unplanned'?'未排':`${workbookDate(r.arrivalDay)} · ${r.lateDays?`逾期 ${r.lateDays} 天`:'按期'}`;
 return <section aria-label="需求合批效果">
  <h4>需求合批效果</h4>
  <p>使用相同的需求、交期上限和紧交期算法试算。合批方案实际合并 {value.batches} 个生产批。</p>
  <div className="optimization-table-scroll"><table>
   <thead><tr><th>方案</th><th>已排（笔）</th><th>逾期（笔）</th><th>工序任务（项）</th><th>加工（分钟）</th><th>清洗（分钟）</th></tr></thead>
   <tbody>{([['逐笔生产',value.control],['允许合批',value.merged]] as const).map(([label,m])=><tr key={label}><th scope="row">{label}</th><td>{show(m.scheduled)}</td><td>{show(m.late)}</td><td>{show(m.tasks)}</td><td>{show(m.minutes)}</td><td>{show(m.cleaningMinutes)}</td></tr>)}</tbody>
  </table></div>
  {value.changed.length>0&&<details><summary>查看到货或排入状态变化（{value.changed.length} 笔）</summary>
   <div className="optimization-table-scroll"><table><thead><tr><th>需求</th><th>逐笔生产</th><th>允许合批</th></tr></thead>
   <tbody>{value.changed.slice(page*size,(page+1)*size).map(r=><tr key={r.id}><th scope="row">{r.id}</th><td>{outcome(r.before)}</td><td>{outcome(r.after)}</td></tr>)}</tbody></table></div>
   {pages>1&&<p><button disabled={page===0} onClick={()=>setPage(page-1)}>上一页</button> {page+1} / {pages} <button disabled={page===pages-1} onClick={()=>setPage(page+1)}>下一页</button></p>}
  </details>}
 </section>;
}

function CandidateDetails({strategy,load}:{strategy:Strategy;load:(strategy:Strategy)=>Promise<CandidateReport>}) {
 const [report,setReport]=useState<CandidateReport>(),[error,setError]=useState(''),[attempt,setAttempt]=useState(0);
 const loadRef=useRef(load);loadRef.current=load;
 useEffect(()=>{
  let live=true;
  loadRef.current(strategy).then(result=>{if(live)setReport(result);}).catch(err=>{if(live)setError(err instanceof Error?err.message:'读取方案明细失败');});
  return()=>{live=false;};
 },[strategy,attempt]);
 if(report)return <CandidateReportDetails report={report} strategy={strategy}/>;
 if(error)return <div role="alert">{error} <button onClick={()=>{setError('');setAttempt(n=>n+1);}}>重试读取明细</button></div>;
 return <p role="status">正在读取未排原因和逾期分布…</p>;
}

export function CandidateReportDetails({report,strategy}:{report:CandidateReport;strategy:Strategy}) {
 const reasonRow=(item:CandidateReport['constraints'][number])=>{
  const e=item.example;
  return <li key={item.id}><strong>{item.label}</strong> · {show(item.count)} 笔
   {item.examples?.length?<span> · 如 {item.examples.join('、')}</span>:null}
   {e?.latestStart&&<small>{e.demandId} {e.predecessorEnd?'前序完成 '+e.predecessorEnd+'，':''}最晚开工 {e.latestStart}</small>}
   {e?.lateDays!==undefined&&<small>{e.demandId} 的候选预计逾期 {e.lateDays} 天，上限 {e.maxLateDays} 天。</small>}</li>;
 };
 return <div className="optimization-report">
  {report.strategy!==strategy&&<p>本方案的排程与「{strategyNames[report.strategy]}」相同，以下取自该方案的保存结果。</p>}
  <h5>未排主要原因</h5>
  {report.unplanned===0?<p>本方案全部需求已排入。</p>:<>
   {report.constraints.length>0&&<><ol className="optimization-main-causes">{report.constraints.slice(0,3).map(reasonRow)}</ol>
    <small>按本轮候选触及的约束统计。同一需求可能涉及多项，笔数会重叠。</small></>}
   {report.constraints.length>3&&<details className="optimization-evidence"><summary>其他约束</summary><ul>{report.constraints.slice(3).map(reasonRow)}</ul></details>}
   {!!report.deferred&&<p>{show(report.deferred)} 笔在补排时限内未完成试排。</p>}
   {!!report.legacyUnclassified&&<p>{show(report.legacyUnclassified)} 笔有通用有限资源记录，可结合卡点工序查看。</p>}
   {!!report.notRecorded&&<p>{show(report.notRecorded)} 笔缺少具体卡点记录。</p>}
   {!report.constraints.length&&!report.deferred&&!report.legacyUnclassified&&!report.notRecorded&&<p>本轮缺少具体原因记录。</p>}
   {!!report.stages.length&&<details className="optimization-evidence"><summary>卡点工序与设备组</summary><div className="optimization-table-scroll"><table aria-label="主要卡点工序">
    <thead><tr><th>卡点工序</th><th>设备组</th><th>受影响需求（笔）</th><th>该工序配置的最大等待（分钟）</th><th>需求示例</th></tr></thead>
    <tbody>{report.stages.map(s=><tr key={s.operation+'|'+s.group}>
     <th scope="row">{s.operation}</th><td>{s.group||'—'}</td><td>{show(s.count)}</td>
     <td>{s.waitMinutes.join('、')||'—'}</td><td>{s.examples.join('、')}</td>
    </tr>)}</tbody>
   </table></div></details>}
  </>}
  {report.lateness.length>0&&<details className="optimization-evidence"><summary>预计逾期分布 · {show(report.lateness.reduce((n,r)=>n+r.count,0))} 笔</summary><div className="optimization-table-scroll"><table aria-label="预计逾期分布">
   <thead><tr><th>预计逾期</th><th>需求（笔）</th><th>数量（千克）</th><th>需求示例</th></tr></thead>
   <tbody>{report.lateness.map(row=><tr key={row.days}><th scope="row">{show(row.days)} 天</th><td>{show(row.count)}</td><td>{show(row.kg)}</td><td>{row.examples.join('、')}</td></tr>)}</tbody>
  </table></div></details>}
 </div>;
}
