import {capacityNumber as num} from './CapacityDialog';
const categories=[{id:'equipment',name:'设备',color:'#3972a2'},{id:'tools',name:'工装',color:'#c08627'},{id:'crew',name:'班组',color:'#087f8c'}];
export function ScheduleCapacitySummary({data,onDialog,onSuggestion,disabled}:{data:any;onDialog:(d:any)=>void;onSuggestion:(s:any)=>void;disabled:boolean}){
 const minute=data.timeUnit==='minute',bottlenecks=data.bottlenecks;
 const selected=data.theoretical?.selected,limits=selected?.byKind||{},max=Math.max(1,...Object.values(limits).filter((n):n is number=>typeof n==='number'&&Number.isFinite(n)));
 return <div className="capacity-bottom schedule-capacity-summary" aria-label="产能与实际排产汇总">
  <section className="capacity-panel"><header><h4>共享资源共同约束</h4><small>{data.date} · 同一物料组合的理论上限</small></header>
   <div className="capacity-constraint-bars">{categories.map(c=><button key={c.id} aria-label={c.name+'上限计算与明细'} onClick={()=>onDialog({kind:'category',category:c.id})}><span>{c.name}上限</span><i style={{width:(typeof limits[c.id]==='number'&&Number.isFinite(limits[c.id])?Math.min(100,limits[c.id]/max*100):0)+'%',background:c.color}}/><b>{num(limits[c.id])} 千克/日</b></button>)}</div>
   <p className="schedule-capacity-conclusion">{selected?<>联合上限 <strong>{num(selected.total)} 千克/日</strong>，主要受 <strong>{selected.bottlenecks?.map((r:any)=>r.name).join('、')||'-'}</strong> 约束。</>:data.theoreticalError||'本日理论上限资料不完整，点击类别查看实际排产信息。'}</p>
   <p>理论上限不扣当前任务占用；点击横条查看该类计算、数据来源与实际任务。</p><button onClick={()=>onDialog({kind:'calculation'})} disabled={!selected}>查看完整计算过程</button>
  </section>
  <section className="capacity-panel"><header><h4>实际排产压力与优先措施</h4><small>点击分类查看实际占用</small></header>
   <div className="schedule-pressure-categories">{categories.map(c=>{const rs=data.resources.filter((r:any)=>r.kind===c.id),pressure=rs.filter((r:any)=>r.overload||r.load!==null&&r.load>=.9),unknown=rs.filter((r:any)=>r.load===null&&!r.overload);return <button key={c.id} aria-label={c.name+'实际排产压力明细'} onClick={()=>onDialog({kind:'resource-category',category:c.id})}><span>{c.name}压力 / 资源数</span><b>{pressure.length} / {rs.length}</b><small>{unknown.length?'资料未完整 '+unknown.length+' 项':pressure.length?'优先核查负荷与配套约束':'本日无已知高负荷项'}</small></button>;})}</div>
   <div className="schedule-priority-measures">{data.suggestions.slice(0,3).map((s:any)=><div key={s.id}><button className="schedule-measure-name" onClick={()=>onDialog({kind:'suggestions',id:s.id})}>{s.label} ↗</button><button disabled={disabled} onClick={()=>onSuggestion(s)}>加入本次调整</button></div>)}</div>
   <p>{data.suggestions.length?'优先改善当前产能瓶颈，再核查实际高负荷资源。措施可累计加入草稿，改善效果以真实重排为准。':'本日暂无可直接加入草稿的建议，可在下方选择模拟参数。'}</p><button onClick={()=>onDialog({kind:'suggestions'})}>查看全部措施与依据（{data.suggestions.length}）</button>
  </section>
  {minute&&bottlenecks&&<section className="capacity-panel schedule-capacity-run-evidence"><header><h4>本次排程的未排约束与逾期</h4><button onClick={()=>onDialog({kind:'demands',status:'late'})}>查看逾期分布（{data.summary.late} 笔）</button></header>
   {bottlenecks.constraints.length>0?<p>{bottlenecks.constraints.map((r:any)=>r.label+' '+r.count+' 笔').join(' · ')}</p>:<p>本次结果没有可归类的未排约束记录。</p>}
   {bottlenecks.stages.length>0&&<p>涉及最多的工序为 {bottlenecks.stages.map((r:any)=>r.operation+'（'+r.count+' 笔）').join('、')}。</p>}
   <p>同一笔需求可涉及多项约束。{bottlenecks.notRecorded>0&&'有 '+bottlenecks.notRecorded+' 笔缺少可归类的约束记录。'}</p>
  </section>}
 </div>;
}
