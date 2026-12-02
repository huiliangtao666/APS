import {useState} from 'react';

type Task={operation:string|null;machine:string|null;crew:string|null;start:string|null;end:string|null;quantity:number|null;people:number|null;tools:string[];cleaning?:{start:string|null;end:string|null}|null};
type Result={status:string;lateDays:number|null;arrival:string|null}|null;
type Demand={id:string;productId:string|null;before:Result;after:Result;coverageChanged:boolean;affected:boolean;lostSchedule:boolean;arrivalChanged:boolean;assignmentsChanged:boolean;beforeTasks:Task[];afterTasks:Task[]};
export type HistoryBreakdown={available:boolean;message?:string;before?:{scheduled:number;late:number};after?:{scheduled:number;late:number};demands?:Demand[]};
export type HistoryDetailKind='coverage'|'impact';
const status=(result:Result)=>!result?'未记录':result.status==='scheduled'?'已排入'+(result.lateDays&&result.lateDays>0?'，迟交 '+result.lateDays+' 天':'，预计准时'):result.status==='unplanned'?'未排入':'部分排入或状态未明确';
function Tasks({title,tasks}:{title:string;tasks:Task[]}){
 return <section><h4>{title}</h4>{!tasks.length?<p>无已排工序。</p>:<div className="workbook-history-scroll"><table><thead><tr>{['工序','设备','开始时间','结束时间','生产数量','班组 / 人数','工装','清洗时段'].map(label=><th key={label}>{label}</th>)}</tr></thead>
  <tbody>{tasks.map((task,index)=><tr key={index}><td>{task.operation||'未记录'}</td><td>{task.machine||'未记录'}</td><td>{task.start||'未记录'}</td><td>{task.end||'未记录'}</td><td>{task.quantity??'未记录'}</td><td>{task.crew||'未记录'} / {task.people??'未记录'}</td><td>{task.tools.length?task.tools.join('、'):'无'}</td><td>{task.cleaning?[task.cleaning.start||'未记录',task.cleaning.end||'未记录'].join(' — '):'未记录清洗安排'}</td></tr>)}</tbody></table></div>}</section>;
}
export function WorkbookHistoryBreakdown({data,kind}:{data:HistoryBreakdown;kind:HistoryDetailKind}){
 const [filter,setFilter]=useState(kind==='coverage'?'coverage':'affected'),[page,setPage]=useState(1);
 if(!data.available)return <p role="status">{data.message||'该历史记录暂不能还原逐项明细。'}</p>;
 const options=kind==='coverage'?[['coverage','排入状态或迟交情况变化'],['new','新增排入'],['lost','原已排变为未排'],['all','全部需求']]:[['affected','全部受影响需求'],['lost','原已排变为未排'],['arrival','到货时间变化'],['tasks','工序安排变化']];
 const base=(data.demands||[]).filter(row=>kind==='coverage'||row.affected);
 const rows=base.filter(row=>filter==='coverage'?row.coverageChanged:filter==='new'?row.before?.status!=='scheduled'&&row.after?.status==='scheduled':filter==='lost'?row.before?.status==='scheduled'&&row.after?.status==='unplanned':filter==='arrival'?row.arrivalChanged:filter==='tasks'?row.assignmentsChanged:true);
 const pages=Math.max(1,Math.ceil(rows.length/25)),current=Math.min(page,pages);
 return <div className="workbook-history-breakdown">
  {kind==='coverage'&&data.before&&data.after&&<table aria-label="采用前后汇总对照"><thead><tr><th>指标</th><th>采用前</th><th>采用后</th></tr></thead><tbody><tr><td>完整排入需求</td><td>{data.before.scheduled} 条</td><td>{data.after.scheduled} 条</td></tr><tr><td>预计迟交需求</td><td>{data.before.late} 条</td><td>{data.after.late} 条</td></tr></tbody></table>}
  <label>筛选变化 <select value={filter} onChange={event=>{setFilter(event.target.value);setPage(1);}}>{options.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
  <p>{kind==='impact'?'以下对照本次记录中原已排且受到影响的需求。':'以下对照这次采用前后的冻结排程。'}共 {rows.length} 条，每页最多显示 25 条。</p>
  {!rows.length?<p>此筛选条件下没有需求。</p>:<div className="workbook-history-scroll"><table aria-label="逐笔需求修改对照"><thead><tr><th>需求 / 产品</th><th>采用前</th><th>采用后</th><th>预计到货时间</th><th>工序安排</th></tr></thead><tbody>{rows.slice((current-1)*25,current*25).map(row=><tr key={row.id}>
   <td>{row.id}{row.productId&&<small>{row.productId}</small>}</td><td>{status(row.before)}</td><td>{status(row.after)}</td><td><div>前：{row.before?.arrival||'无到货安排'}</div><div>后：{row.after?.arrival||'无到货安排'}</div></td>
   <td>{row.assignmentsChanged?<details><summary>查看工序对照</summary><Tasks title="采用前的工序" tasks={row.beforeTasks}/><Tasks title="采用后的工序" tasks={row.afterTasks}/></details>:'未变化'}</td>
  </tr>)}</tbody></table></div>}
  {pages>1&&<div className="workbook-history-pages"><button type="button" disabled={current<=1} onClick={()=>setPage(current-1)}>上一页</button><span>{current} / {pages}</span><button type="button" disabled={current>=pages} onClick={()=>setPage(current+1)}>下一页</button></div>}
 </div>;
}
