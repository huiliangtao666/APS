import {useId,useRef,useState} from 'react';
import {WorkbookHistoryBreakdown,type HistoryBreakdown,type HistoryDetailKind} from './WorkbookHistoryBreakdown';
import {workbookLibraryTime} from './WorkbookLibrary';
import type {QueryApi} from './QueryReportsTypes';

const modifier={manual:'用户手工',assistant:'AI助手',capacity:'瓶颈分析'};
type Entry={id:string;at:string;source:keyof typeof modifier;modifierUserId?:string};
export const historyModifierLabel=(entry:Pick<Entry,'source'|'modifierUserId'>)=>(entry.modifierUserId?.trim()||'未记录用户ID')+'（'+(modifier[entry.source]||'来源未记录')+'）';
export type ChangeDetail=Entry&{conversation?:{speaker:string;text:string;detailKind?:HistoryDetailKind}[];breakdown?:HistoryBreakdown;targets:string[];findings:string[];
 affectedDemands:{id:string;status:string;beforeArrival:string|null;afterArrival:string|null;arrivalChanged:boolean;assignmentsChanged:boolean}[]};

export function WorkbookChangeHistory({runId,label,api}:{runId:string;label:string;api:QueryApi}){
 const dialog=useRef<HTMLDialogElement>(null),request=useRef(0),title=useId();
 const [changes,setChanges]=useState<Entry[]>([]),[detail,setDetail]=useState<ChangeDetail>();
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
     <td><time dateTime={change.at}>{workbookLibraryTime(change.at,true)}</time></td>
     <td>{historyModifierLabel(change)}</td>
     <td><button type="button" aria-pressed={selected===change.id} onClick={()=>void load(change.id)}>查看明细</button></td>
    </tr>)}</tbody>
   </table>}
   {detail&&<WorkbookHistoryDetail key={detail.id} detail={detail} loadBreakdown={()=>api(url+'?changeId='+encodeURIComponent(detail.id)+'&expand=1').then(result=>result.breakdown)}/>}
  </dialog>
 </>;
}

export function WorkbookHistoryDetail({detail,loadBreakdown}:{detail:ChangeDetail;loadBreakdown?:()=>Promise<HistoryBreakdown>}){
 const [breakdown,setBreakdown]=useState(detail.breakdown),[loading,setLoading]=useState(false),[error,setError]=useState('');
 const pending=useRef<Promise<void>>();
 function expand(){
  if(breakdown||pending.current)return;
  setLoading(true);setError('');
  pending.current=(loadBreakdown?loadBreakdown():Promise.resolve({available:false,message:'该历史记录暂不能还原逐项明细。'}))
   .then(data=>setBreakdown(data||{available:false,message:'该历史记录暂不能还原逐项明细。'}))
   .catch(error=>setError(error instanceof Error?error.message:'读取明细失败，请重试。'))
   .finally(()=>{setLoading(false);pending.current=undefined;});
 }

 const messages:{speaker:string;text:string;detailKind?:HistoryDetailKind}[]=detail.conversation?.length?detail.conversation:[{speaker:'record',text:detail.source==='assistant'?'已采用 AI 助手建议的排程结果。':detail.source==='capacity'?'已采用瓶颈分析建议的排程结果。':'用户已手工采用这份排程结果。'}];
 const labels:Record<string,string>={user:'用户确认',assistant:'AI 回复',record:'记录'};
 return <section aria-label="修改明细">{messages.map((message,index)=>message.detailKind?
  <details key={index} className="workbook-history-message workbook-history-expandable" onToggle={event=>{if(event.currentTarget.open)expand();}}>
   <summary><strong>{labels[message.speaker]||'记录'}</strong><p>{message.text}</p><span className="history-show">展开明细</span><span className="history-hide">收起明细</span></summary>
   {loading&&<p role="status">正在读取这次修改的逐项对照…</p>}
   {error&&<p role="alert">{error} <button type="button" onClick={expand}>重试明细</button></p>}
   {breakdown&&<WorkbookHistoryBreakdown data={breakdown} kind={message.detailKind}/>}
  </details>:<div key={index} className="workbook-history-message"><strong>{labels[message.speaker]||'记录'}</strong><p>{message.text}</p></div>)}</section>;
}
