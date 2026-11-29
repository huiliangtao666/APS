import {useState} from 'react';
import {buildDemandIssues,resultCategories} from './WorkbookResultSummaryModel';
import {WorkbookFindingExplanation} from './WorkbookFindingExplanation';
import {workbookDate} from './lib/workbook-dates';
import {deliveryQuantities} from './lib/workbook-delivery.mjs';

type DemandIssueRow=ReturnType<typeof buildDemandIssues>['rows'][number];

export function WorkbookDemandIssues({rows,origin,onLocate}:{rows:DemandIssueRow[];origin:string;onLocate:(source:any)=>void}){
 const [category,setCategory]=useState('all'),[query,setQuery]=useState(''),[page,setPage]=useState(0);
 const categories=[['all','全部受影响需求'],...Object.entries(resultCategories)] as const;
 const forCategory=(id:string)=>rows.filter(row=>id==='all'||row.categories.some(value=>value===id));
 const q=query.trim().toLowerCase();
 const matched=forCategory(category).filter(({demand,issues})=>!q||
  [demand.id,demand.productId,...issues.flatMap(({group,entry})=>[group.title,entry.productId,entry.detail,...(entry.explanation?.facts||[])])].join(' ').toLowerCase().includes(q));
 const size=20,pages=Math.max(1,Math.ceil(matched.length/size)),safePage=Math.min(page,pages-1);
 if(!rows.length)return <p className="result-empty">当前范围没有关联到需求的问题。</p>;
 return <>
  <div className="result-demand-categories" role="group" aria-label="按需求筛选问题分类">
   {categories.map(([id,label])=>{
    const items=forCategory(id),errors=items.filter(row=>row.level==='error').length;
    return items.length>0&&<button key={id} aria-pressed={category===id} onClick={()=>{setCategory(id);setPage(0);}}>
     <strong>{label}</strong><span className="result-demand-counts"><span className="result-demand-error">错误 {errors} 笔</span><span className="result-demand-warning">提醒 {items.length-errors} 笔</span></span>
    </button>;
   })}
  </div>
  <div className="result-summary-filters">
   <label>查找 <input value={query} placeholder="需求、成品、物料或原因" onChange={e=>{setQuery(e.target.value);setPage(0);}}/></label>
   <span aria-live="polite">{matched.length} / {rows.length} 笔需求</span>
   <span className="result-demand-count-basis">同一需求在各分类内只计一次，可涉及多个分类</span>
   {pages>1&&<div className="result-pager"><button disabled={!safePage} onClick={()=>setPage(safePage-1)}>上一页</button><span>{safePage+1} / {pages}</span><button disabled={safePage+1>=pages} onClick={()=>setPage(safePage+1)}>下一页</button></div>}
  </div>
  {matched.length?<div className="result-groups result-demand-table"><table aria-label="需求问题汇总">
   <thead><tr><th scope="col">需求 / 成品</th><th scope="col">需求 / 已排 / 未排数量</th><th scope="col">最晚 / 预计到货</th><th scope="col">本次问题与原因</th><th scope="col">建议处理</th></tr></thead>
   <tbody>{matched.slice(safePage*size,(safePage+1)*size).map(row=><DemandRow key={row.demand.id} row={row} origin={origin} onLocate={onLocate}/>)}</tbody>
  </table></div>:<p className="result-empty">当前筛选没有匹配需求。</p>}
 </>;
}

function DemandRow({row,origin,onLocate}:{row:DemandIssueRow;origin:string;onLocate:(source:any)=>void}){
 const {demand,issues}=row;
 const q=deliveryQuantities(demand);
 // Historical whole-demand results omit the coverage split for entirely unplanned demands.
 const noCoverage=demand.status==='unplanned'&&demand.completedQuantity===undefined&&demand.scheduledQuantity===undefined&&demand.unplannedQuantity===undefined;
 const scheduled=noCoverage?0:q.scheduled,remaining=noCoverage?q.total:q.remaining;
 const quantity=(value:number|null)=>value===null?'未记录':value.toLocaleString('zh-CN',{maximumFractionDigits:3});
 const partial=demand.status==='unplanned'&&remaining!==null&&remaining>0&&q.completed+(scheduled??0)>0;
 const late=typeof demand.lateDays==='number'&&demand.lateDays>0?demand.lateDays:0;
 const status=demand.status==='unplanned'?(partial?'部分未排':'未排'):demand.status==='scheduled'?(late?`已排 · 预计迟交 ${late} 天`:'已排'):'状态待核对';
 const primaryIssues=issues.filter(({group,entry})=>entry.explanation?.code!=='URGENT_REMAINING'&&group.id!=='SHORTAGE:UNPLANNED'&&group.id!=='SHORTAGE:REPLENISHMENT');
 const candidates=primaryIssues.length?primaryIssues:issues;
 const byTitle=new Map<string,DemandIssueRow['issues'][number]>();
 for(const issue of candidates){
  const previous=byTitle.get(issue.group.title);
  if(!previous||issue.entry.level==='error'&&previous.entry.level!=='error')byTitle.set(issue.group.title,issue);
 }
 const mainIssues=[...byTitle.values()].sort((a,b)=>Number(b.entry.level==='error')-Number(a.entry.level==='error')).slice(0,2);
 const constraints=[...new Set(issues.flatMap(({entry})=>entry.explanation?.constraints||[]))];
 const first=mainIssues[0];
 const action=first?.entry.explanation?.action||first?.group.action||
  (late?'核对需求交付窗口、运输天数和上游工序的完成时间。':null);
 const source=demand.source?.sheet==='每日需求'?{...demand.source,row:undefined,record:demand.id}:demand.source;
 return <tr>
  <td><b>{demand.id}</b><span>{demand.productId||'成品未记录'}</span><span className={demand.status==='unplanned'?'result-demand-error':late?'result-demand-warning':''}>{status}</span></td>
  <td><b className="result-demand-quantity">{quantity(q.total)} / {quantity(scheduled)} / <strong className={remaining&&remaining>0?'result-demand-error':undefined}>{quantity(remaining)}</strong></b>
   <span>{demand.unit||'单位未记录'}{q.completed>0&&` · 已完成 ${quantity(q.completed)}`}</span></td>
  <td><span>最晚 {workbookDate(demand.latestArrivalDay,origin)||'未记录'}</span><span className={late?'result-demand-warning':undefined}>预计 {workbookDate(demand.arrivalDay,origin)||'未记录'}</span></td>
  <td>
   {mainIssues.length?<ul className="result-demand-reasons">{mainIssues.map(({group,entry})=><li key={group.id}><strong>{group.title}</strong>{entry.detail!==group.title&&<p>{entry.detail}</p>}</li>)}</ul>
    :<p>{late?`预计到货晚于最晚到货日 ${late} 天。`:demand.status==='unplanned'?'本次运行未保存这笔需求的具体未排原因。':'本次运行未保存具体原因。'}</p>}
   {constraints.length>0&&<p className="result-demand-constraints">候选触及约束 · {constraints.slice(0,3).join('、')}{constraints.length>3&&`等 ${constraints.length} 项`}</p>}
   {issues.length>0&&<details><summary>查看全部约束与来源（{issues.length}）</summary><ul className="result-demand-evidence">{issues.map(({group,entry},i)=><li key={i}><b>{group.title}</b><p>{entry.detail}</p>{entry.explanation&&<WorkbookFindingExplanation explanation={entry.explanation}/>}<ResultSourceLink source={entry.source} detail={entry.detail} onLocate={onLocate}/></li>)}</ul></details>}
  </td>
  <td>{action&&<p className="result-demand-action">{action}</p>}<ResultSourceLink source={source} detail={demand.id} onLocate={onLocate}/></td>
 </tr>;
}

export function ResultSourceLink({source,detail,onLocate}:{source:any;detail:string;onLocate:(source:any)=>void}){
 if(!source?.sheet)return null;
 return <button className="result-source-link" onClick={()=>onLocate(source.message?source:{...source,message:detail})} title="打开来源维护入口；冻结结果保持不变">定位来源：{source.sheet}{source.row?` · 第${source.row}行`:''}{source.field?` · ${source.field}`:''}</button>;
}
