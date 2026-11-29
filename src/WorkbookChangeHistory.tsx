import {useId,useRef,useState} from 'react';
import type {QueryApi} from './QueryReportsTypes';

function workbookLibraryTime(value:string){
 const date=new Date(value);if(!Number.isFinite(date.getTime()))return value||'时间未记录';
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Singapore',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',second:'2-digit'}).formatToParts(date).map(p=>[p.type,p.value]));
 return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`+':'+parts.second;
}

const modifier={manual:'用户手工',assistant:'AI助手',capacity:'瓶颈分析'};
type Entry={id:string;at:string;source:keyof typeof modifier};
type Detail=Entry&{targets:string[];findings:string[];
 affectedDemands:{id:string;status:string;beforeArrival:string|null;afterArrival:string|null;arrivalChanged:boolean;assignmentsChanged:boolean}[]};

export function WorkbookChangeHistory({runId,label,api}:{runId:string;label:string;api:QueryApi}){
 const dialog=useRef<HTMLDialogElement>(null),request=useRef(0),title=useId();
 const [changes,setChanges]=useState<Entry[]>([]),[detail,setDetail]=useState<Detail>();
 const [selected,setSelected]=useState(''),[loading,setLoading]=useState(false),[error,setError]=useState('');
 const url='/workbooks/runs/'+encodeURIComponent(runId)+'/assistant-changes';
 async function load(changeId?:string){
  const number=++request.current;
  setLoading(true);setError('');setDetail(undefined);setSelected(changeId||'');
  try{
   const result=await api(url+(changeId?'?changeId='+encodeURIComponent(changeId):''));
   if(number!==request.current||!dialog.current?.open)return;
   if(changeId)setDetail(result);else setChanges(result.changes);
  }catch(e){if(number===request.current&&dialog.current?.open)setError((e as Error).message);}
  finally{if(number===request.current)setLoading(false);}
 }
 function open(){
  if(!dialog.current||dialog.current.open)return;
  setChanges([]);dialog.current.showModal();void load();
 }
 return <>
  <button type="button" className="workbook-history-button" onClick={open}>历史修改查询</button>
  <dialog ref={dialog} aria-labelledby={title} className="workbook-history-dialog" onClose={()=>{request.current++;}}>
   <header><h2 id={title}>{label} · 历史修改查询</h2><button type="button" autoFocus onClick={()=>dialog.current?.close()}>关闭</button></header>
   {loading&&<p role="status">正在读取修改记录…</p>}
   {!!error&&<p role="alert">{error} <button type="button" onClick={()=>void load(selected||undefined)}>重试</button></p>}
   {!loading&&!error&&!changes.length&&<p>此版本暂无已生效的修改。</p>}
   {!!changes.length&&<table className="workbook-history-list" aria-label="排程修改记录">
    <thead><tr><th scope="col">修改时间</th><th scope="col">修改人</th><th scope="col">操作</th></tr></thead>
    <tbody>{changes.map(change=><tr key={change.id}>
     <td><time dateTime={change.at}>{workbookLibraryTime(change.at)}</time></td>
     <td>{modifier[change.source]||'未记录'}</td>
     <td><button type="button" aria-pressed={selected===change.id} onClick={()=>void load(change.id)}>查看明细</button></td>
    </tr>)}</tbody>
   </table>}
   {detail&&<section aria-label="修改明细">
    {!!detail.targets.length&&<p>指定需求 {detail.targets.join('、')}</p>}
    {!!detail.findings.length&&<ul>{detail.findings.map((line,i)=><li key={i}>{line}</li>)}</ul>}
    {!!detail.affectedDemands.length&&<table>
     <caption>其他受影响的需求（{detail.affectedDemands.length} 笔）</caption>
     <thead><tr><th scope="col">需求编号</th><th scope="col">原预计到货</th><th scope="col">调整后预计到货</th><th scope="col">影响</th></tr></thead>
     <tbody>{detail.affectedDemands.map(d=><tr key={d.id}><th scope="row">{d.id}</th><td>{d.beforeArrival||'—'}</td>
      <td>{d.afterArrival||'—'}</td><td>{[d.status==='unplanned'?'改为未排':d.arrivalChanged?'到货时间变动':'',d.assignmentsChanged?'工序安排变动':''].filter(Boolean).join('、')}</td></tr>)}</tbody>
    </table>}
    {!detail.findings.length&&!detail.affectedDemands.length&&<p>本次修改暂无逐笔明细。</p>}
   </section>}
  </dialog>
 </>;
}
