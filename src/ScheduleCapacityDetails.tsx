import {CapacityDialog,capacityNumber as num} from './CapacityDialog';
import {CapacityCalculation} from './CapacityCalculation';
import {CapacityEquipmentExplanation} from './CapacityEquipmentExplanation';
import {CapacityToolExplanation} from './CapacityToolExplanation';
import {CapacityCrewExplanation} from './CapacityCrewExplanation';
import {workbookDate} from './lib/workbook-dates';
import {ScheduleMinuteCapacityCalculation} from './ScheduleMinuteCapacityCalculation';
const kinds:any={equipment:'设备',tools:'工装',crew:'班组'},statuses:any={on_time:'完整准时满足',late:'已排但延期',unplanned:'数量未排全',unknown:'交付信息不完整'};
const percent=(n:any)=>typeof n==='number'&&Number.isFinite(n)?num(n*100)+'%':'-';
export function ScheduleResourceDetails({resources,onTask}:{resources:any[];onTask?:(id:string)=>void}){
 return <div className="schedule-resource-details">{resources.map(r=><details key={r.kind+':'+r.id}><summary><span>{kinds[r.kind]} · {r.id} · {r.name}</span><b>{num(r.used)} / {num(r.available)} {r.unit}</b><em>{r.overload?'超出可用值':r.load===null?'可用值未核定':r.load>=.9?'接近上限':'有余量'} · {percent(r.load)}</em></summary><p>{r.explanation}</p><p>关联工序：{r.operations.join('、')||'-'}；包含WIP占用 {r.wipCount} 项。</p>{r.kind==='equipment'&&<p>开工日投产 {num(r.startedKg)} / {num(r.dailyKg)} 千克 · 已知停机 {num(r.stopped)} 自然分钟。{r.naturalMinutes!==undefined&&<>自然占用 {num(r.naturalMinutes)} 分钟 · 可用时段内占用 {num(r.occupiedMinutes)} / {num(r.availableMinutes)} 分钟。</>}</p>}{r.toolMinutes!==undefined&&<p>所选日占用 {num(r.toolMinutes)} 分钟，包含任务结束后仍保留工装的时段。</p>}<div className="capacity-scroll"><table><thead><tr><th>采用参数</th><th>值</th><th>来源</th></tr></thead><tbody>{Object.entries(r.parameters).map(([key,value])=><tr key={key}><td>{key}</td><td>{num(value)}</td><td>{(r.parameterSources?.[key]||r.sources).map((s:any)=>s.table+' · '+s.object+(s.row?' · 原行'+s.row:'')).join('；')}</td></tr>)}</tbody></table></div><p>相关任务／在制：{r.taskIds.length? r.taskIds.map((id:string)=><button type="button" key={id} disabled={!onTask||!r.navigableTaskIds?.includes(id)} onClick={()=>onTask?.(id)}>{id}</button>):'-'}</p></details>)}</div>;
}
export function ScheduleCapacityDetails({data,dialog,onDialog,onClose,onTask,onSuggestion,disabled=false,patchesSummary=[],changes=[]}:{data:any;dialog:any;onDialog:(v:any)=>void;onClose:()=>void;onTask?:(id:string)=>void;onSuggestion?:(s:any)=>void;disabled?:boolean;patchesSummary?:string[];changes?:any[]}){
 const theoretical=data.theoretical,category=kinds[dialog.category],classified=['category','resource-category'].includes(dialog.kind),resources=classified?data.resources.filter((r:any)=>r.kind===dialog.category):data.resources;
 const pressure=resources.filter((r:any)=>r.overload||r.load!==null&&r.load>=.9).length;
 const title=classified?category+(dialog.kind==='category'?'上限计算与排产明细':'实际排产压力明细'):dialog.kind==='suggestions'?'改善措施与依据':dialog.kind==='changes'?'本次参数与任务调整明细':dialog.kind==='demands'?'需求交付指标与支撑清单':dialog.kind==='resources'?'资源压力计算与来源':'所选组合产能计算说明';
 const suggestions=dialog.id?data.suggestions.filter((s:any)=>s.id===dialog.id):data.suggestions;
 const minute=data.timeUnit==='minute',demandRows=dialog.kind==='demands'?data.demands.filter((r:any)=>!dialog.status||r.status===dialog.status||dialog.status==='exceptions'&&['late','unplanned'].includes(r.status)):[];
 return <CapacityDialog title={title} onClose={onClose}>
 {classified?<>
  <p className="capacity-intro">{data.date}：{category}共 {resources.length} 项，实际排产压力 {pressure} 项{dialog.kind==='category'?'；同一物料组合的理论上限 '+num(theoretical?.selected?.byKind?.[dialog.category])+' 千克/日':''}。</p>
  {dialog.kind==='category'&&(theoretical?(minute?<ScheduleMinuteCapacityCalculation theory={theoretical} category={dialog.category} onConstraint={id=>onDialog({kind:'constraint',id})}/>:<>{dialog.category==='equipment'?<CapacityEquipmentExplanation result={theoretical} onConstraint={id=>onDialog({kind:'constraint',id})}/>:dialog.category==='tools'?<CapacityToolExplanation result={theoretical} onConstraint={id=>onDialog({kind:'constraint',id})}/>:<CapacityCrewExplanation result={theoretical} onConstraint={id=>onDialog({kind:'constraint',id})}/>}</>):<p>{data.theoreticalError||'本日理论模型资料不完整。'}</p>)}
  <h4>{category}实际占用与来源</h4><p>负荷≥90%或超过可用值时计入压力；它是优先核查项，改善须通过真实重排验证。展开单个资源查看任务、参数及来源。</p><ScheduleResourceDetails resources={resources} onTask={onTask}/>
 </>:dialog.kind==='suggestions'?<>
  <p className="capacity-intro">本日共 {data.suggestions.length} 项措施，交付改善以真实重排结果为准。</p>
  {suggestions.map((s:any)=><div className="capacity-measure" key={s.id}><b>{s.label}</b><p>{s.reason}</p><button disabled={disabled||!onSuggestion} onClick={()=>onSuggestion?.(s)}>加入本次调整</button></div>)}{!suggestions.length&&<p>本日暂无建议措施。</p>}
  {dialog.id&&<button onClick={()=>onDialog({kind:'suggestions'})}>查看全部措施与依据</button>}
 </>:dialog.kind==='changes'?<>
  <p className="capacity-intro">本次累计调整 {patchesSummary.length} 项参数。采用前请核对真实重排结果。</p><h4>累计参数</h4>{patchesSummary.map((s,i)=><p key={i}>{s}</p>)}<h4>任务变化</h4>{changes.filter((r:any)=>r.changed).map((r:any)=><p key={r.id}>{r.demandId} / {r.materialId}：原 {r.beforeCount??r.before?.length??0} 项任务，现 {r.afterCount??r.after?.length??0} 项任务。{r.reason}</p>)}
 </>:dialog.kind==='demands'?<>
  <p className="capacity-intro">显示 {demandRows.length} 笔。完整准时满足同时核对排程数量和计划到货。</p>
  {dialog.status==='late'&&data.bottlenecks?.lateness.length>0&&<p>{data.bottlenecks.lateness.map((r:any)=>'逾期 '+num(r.days)+' 天 '+r.count+' 笔').join(' · ')}</p>}
  <div className="capacity-scroll"><table><thead><tr><th>需求 / 产品</th><th>数量（千克）</th><th>最晚到货</th><th>计划到货</th><th>逾期天数</th><th>结果 / 原因</th></tr></thead><tbody>{demandRows.map((r:any)=><tr key={r.id}><td>{r.id}<small>{r.productId}</small></td><td>{num(r.quantity)}</td><td>{workbookDate(r.dueDay,data.identity.dayZero)||'-'}</td><td>{workbookDate(r.arrivalDay,data.identity.dayZero)||'-'}</td><td>{num(r.lateDays)}</td><td>{statuses[r.status]}<small>{r.reason}</small></td></tr>)}</tbody></table></div>
 </>:dialog.kind==='resources'?<><p className="capacity-intro">{data.date} 实际资源压力 {pressure} / {resources.length} 项。负荷达到90%的资源优先核查。</p><ScheduleResourceDetails resources={resources} onTask={onTask}/></>:theoretical?<>{minute?<ScheduleMinuteCapacityCalculation theory={theoretical} onConstraint={id=>onDialog({kind:'constraint',id})}/>:<><p className="capacity-intro">按当前运行需求质量配比，联合理论上限为 {num(theoretical.selected.total)} 千克/日；它不扣当前任务，不能作为剩余可插入量。</p><CapacityCalculation result={theoretical} onConstraint={id=>onDialog({kind:'constraint',id})}/></>}{dialog.kind==='constraint'&&<p>约束 {dialog.id}：{theoretical.selected.constraints.find((r:any)=>r.id===dialog.id)?.name}。点击分类可查看预算、单位占用与工序参数。</p>}<div className="schedule-capacity-toolbar">{Object.entries(kinds).map(([id,label])=><button key={id} onClick={()=>onDialog({kind:'category',category:id})}>{String(label)}分类计算与工序关系</button>)}</div></>:<p>{data.theoreticalError}</p>}
 <h4>数据来源</h4><p>运行 {data.identity.runId} · 数据版本 v{data.identity.version} 的冻结输入与排程结果。需求指标采用“每日需求”和本次需求交付，资源采用任务、在制、已知停机及有效配置。</p>
 </CapacityDialog>;
}
