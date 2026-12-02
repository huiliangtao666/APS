import {useId,useRef,useState} from 'react';
import {workbookLibraryTime} from './WorkbookLibrary';
import type {QueryApi} from './QueryReportsTypes';

const modifier={manual:'用户手工',assistant:'AI助手',capacity:'瓶颈分析'};
type Entry={id:string;at:string;source:keyof typeof modifier};
export type ChangeDetail=Entry&{conversation?:{speaker:string;text:string}[];targets:string[];findings:string[];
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
     <td>{modifier[change.source]||'未记录'}</td>
     <td><button type="button" aria-pressed={selected===change.id} onClick={()=>void load(change.id)}>查看明细</button></td>
    </tr>)}</tbody>
   </table>}
   {detail&&<WorkbookHistoryDetail detail={detail}/>}
  </dialog>
 </>;
}

export function WorkbookHistoryDetail({detail}:{detail:ChangeDetail}){
 const messages=detail.conversation?.length?detail.conversation:[{speaker:'record',text:detail.source==='assistant'?'已采用 AI 助手建议的排程结果。':detail.source==='capacity'?'已采用瓶颈分析建议的排程结果。':'用户已手工采用这份排程结果。'}];
 const labels:Record<string,string>={user:'用户确认',assistant:'AI 回复',record:'记录'};
 return <section aria-label="修改明细">{messages.map((message,index)=><div key={index} className="workbook-history-message"><strong>{labels[message.speaker]||'记录'}</strong><p>{message.text}</p></div>)}</section>;
}
