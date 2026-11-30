import {SolverRunSource} from './SolverChoice';

// Read only the saved run. Current settings must not rewrite historical context.
export function SolverResultContext({run}:{run:any}){
 const frozen=run.solverConditions,request=frozen?.request,budget=frozen?.budget??run.solver?.budget;
 const objective=frozen?.objective??run.solver?.objective,workspace=run.workspaceSnapshot?.workspace;
 const strategy=workspace?.strategy??run.workspaceIdentity?.strategy;
 const scope=workspace?.scope??run.workspaceIdentity?.scope;
 const recordedOrder=run.result?.urgentOrder?.strategy;
 const strategyLabels:Record<string,string>={delay:'允许顺延：插单优先，重排剩余工作',gap:'空隙插入：保留原任务，使用空余产能',overtime:'采用已登记加班资源'};
 const scopeLabels:Record<string,string>={full:'全部剩余工作',local:'实际依赖范围'};
 const seconds=(value:unknown)=>typeof value==='number'&&Number.isFinite(value)?`${value} 秒`:'未记录';
 return <details className="result-basis result-solver-context"><summary>求解前提与策略</summary>
  <p>以下为本次运行保存的条件；历史未保存的信息显示为“未记录”。这些说明不计入错误或提醒数量。</p>
  <SolverRunSource solver={run.solver} status={run.status} inline/>
  <dl>
   <dt>求解目标</dt><dd>{objective?.kind==='feasibility'?'可行性求解；未声明最短工期或全局最优目标。':objective?.source||objective?.kind||'未记录'}</dd>
   <dt>求解时长预算</dt><dd>{budget?<>求解 {seconds(budget.solveSeconds)}；总预算 {seconds(budget.totalSeconds)}；交付预留 {seconds(budget.deliverySeconds)}；检查预留 {seconds(budget.checkSeconds)}。来源：{budget.source||'未记录'} · {budget.version||'未记录'}</>:'未记录'}{request?.maxSeconds!==undefined&&<>；本次请求上限 {seconds(request.maxSeconds)}</>}</dd>
   <dt>插单策略</dt><dd>{strategyLabels[strategy]||strategy||'未记录'}{scope&&<>；重排范围：{scopeLabels[scope]||scope}</>}{workspace?.priorityDirection&&<>；客户服务优先级：{workspace.priorityDirection}</>}</dd>
   {workspace&&<><dt>冻结边界</dt><dd>{['freezeDay','semiFreezeDay','freezeMinute','semiFreezeMinute'].filter(key=>typeof workspace[key]==='number').map(key=><span key={key}>{({freezeDay:'冻结截止日偏移',semiFreezeDay:'半冻结截止日偏移',freezeMinute:'冻结截止分钟偏移',semiFreezeMinute:'半冻结截止分钟偏移'} as Record<string,string>)[key]}：{workspace[key]}；</span>)}时间原点：{run.result?.minuteOrigin||run.provenance?.minuteOrigin||run.result?.dayZero||run.provenance?.dayZero||'未记录'}</dd></>}
   {recordedOrder&&<><dt>需求排序策略</dt><dd>{recordedOrder==='urgent > customer priority > delivery deadline > effective sequence > demand ID'?'插单优先 → 客户优先级 → 交付截止 → 生效顺序 → 需求编号':recordedOrder}</dd></>}
   <dt>条件指纹</dt><dd>{frozen?.conditionsHash||run.solver?.conditionsHash||'未记录'}</dd>
  </dl>
 </details>;
}
