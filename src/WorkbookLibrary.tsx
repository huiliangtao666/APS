import {useEffect,useRef,useState} from 'react';
import {workbookPlanLabel,workbookRunLabel} from './lib/workbook-run-status.mjs';

type Version={version:number;createdAt?:string;parameterRevision:number;originVersion?:number};
type Group={key:string;name:string;fileHash:string;defaultVersion?:number;versions:Version[];runs:any[]};
type Props={library?:{groups:Group[];latestVersion:number};selectedVersion?:number;selectedRunId?:string;canWrite:boolean;canExport:boolean;busy:boolean;onSelect:(v:number)=>void;onRun:(run:any)=>void;onMaintain:(v:number)=>void;onDelete?:(run:any)=>Promise<void>;sourceUrl:(v:number)=>string};
export function workbookLibraryTime(value:string,showSeconds=false){
 const date=new Date(value);if(!Number.isFinite(date.getTime()))return value||'时间未记录';
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Singapore',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',...(showSeconds?{second:'2-digit'}:{})}).formatToParts(date).map(p=>[p.type,p.value]));
 return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`+(showSeconds?':'+parts.second:'');
}
export function WorkbookLibrary({library,selectedVersion,selectedRunId,canWrite,canExport,busy,onSelect,onRun,onMaintain,onDelete,sourceUrl}:Props){
 const [pending,setPending]=useState<any>(),[deleting,setDeleting]=useState(false),[error,setError]=useState('');
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{if(pending&&!dialog.current?.open)dialog.current?.showModal();},[pending]);
 function cancel(){if(!deleting){setPending(undefined);setError('');}}
 async function confirm(){if(!pending||!onDelete||deleting)return;setDeleting(true);setError('');try{await onDelete(pending);setPending(undefined);}catch(e){setError(e instanceof Error?e.message:String(e));}finally{setDeleting(false);}}
 return <section className="panel workbook-library" aria-label="已导入数据集与排程结果">
  <div className="workbook-library-heading"><h3>已导入数据集与排程结果</h3><p>选择数据集后进入排程流程，或打开已有排程查看、维护。旧版数据维护及重新排程会建立新工作版本。</p></div>
  {!library?.groups.length?<p>尚无已导入的数据集，请先上传并确认业务数据。</p>:<div className="workbook-library-scroll"><table>
   <thead><tr><th scope="col">数据集</th><th scope="col">排程结果</th></tr></thead>
   <tbody>{library.groups.map(g=>{
    const selected=g.versions.some(v=>v.version===selectedVersion),version=selected?selectedVersion!:(g.defaultVersion??[...g.versions].reverse().find(v=>!v.originVersion)?.version??g.versions[0].version);
    return <tr key={g.key} className={selected?'workbook-library-selected':''}>
     <td><div className="workbook-library-dataset-line">
      <input type="radio" name="workbook-dataset-source" aria-label={'选择数据集 '+g.name} checked={selected} disabled={busy||deleting} onChange={()=>onSelect(version)}/>
      <select aria-label={'数据版本 '+g.name} title="选择数据版本" value={version} disabled={busy||deleting} onChange={e=>onSelect(Number(e.target.value))}>{g.versions.map(v=><option key={v.version} value={v.version}>v{v.version}{v.originVersion?' · 工作副本，源自 v'+v.originVersion:''}</option>)}</select>
      <strong title={g.name}>{g.name}</strong>
      <button disabled={!canWrite||busy||deleting} aria-label={'维护数据 v'+version} onClick={()=>onMaintain(version)}>维护数据</button>{canExport&&<a href={sourceUrl(version)}>下载原件</a>}
      <span className="workbook-library-count" title={'数据版本：'+g.versions.map(v=>'v'+v.version).join('、')}>{g.runs.length} 个排程</span>
     </div></td>
     <td>{g.runs.length?<ul>{g.runs.map(r=><li key={r.id}>
      <div className="workbook-library-run-info"><strong>{workbookPlanLabel(r)}</strong><span title={workbookRunLabel(r.status)}>{workbookRunLabel(r.status)}</span><time dateTime={r.createdAt} title={(r.createdAt||'时间未记录')+' · 显示为新加坡时间'}>{workbookLibraryTime(r.createdAt)}</time></div>
      <div className="workbook-library-run-actions"><button disabled={busy||deleting} aria-pressed={r.id===selectedRunId} aria-label={'查看或维护 '+workbookPlanLabel(r)+' '+r.id} onClick={()=>onRun(r)}>查看 / 维护</button>{onDelete&&<button className="workbook-delete" disabled={!canWrite||busy||deleting||['queued','running','cancelling'].includes(r.status)} aria-label={'删除排程 '+workbookPlanLabel(r)+' '+r.id} onClick={()=>{setPending(r);setError('');}}>删除</button>}</div>
     </li>)}</ul>:<span className="workbook-library-empty">尚无排程结果，可选择此数据集开始排程。</span>}</td>
    </tr>;
   })}</tbody>
  </table></div>}
  {pending&&<dialog ref={dialog} className="workbook-delete-dialog" aria-label={'删除排程 '+workbookPlanLabel(pending)} onCancel={e=>{e.preventDefault();cancel();}}>
   <h3>删除排程 {workbookPlanLabel(pending)}？</h3><p>生成时间：{workbookLibraryTime(pending.createdAt)}</p><p>排程编号：{pending.id}</p><p>确认后，该排程将从结果列表移除。<strong>数据集及其所有版本、其他排程不会删除。</strong></p>
   {error&&<p role="alert">{error}</p>}<div className="workbook-delete-dialog-actions"><button type="button" autoFocus disabled={deleting} onClick={cancel}>取消</button><button type="button" className="workbook-delete" disabled={deleting||busy||!canWrite} onClick={()=>void confirm()}>{deleting?'正在删除…':'确认删除排程'}</button></div>
  </dialog>}
 </section>;
}
