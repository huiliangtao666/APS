import {WorkbookResultSummary} from './WorkbookResultSummary';
import {workbookView} from './lib/workbook-view.mjs';
import {workbookPlanLabel,workbookRunLabel} from './lib/workbook-run-status.mjs';

type Props={run:any;busy:boolean;canCancel:boolean;onOpen:()=>void;onCancel:()=>void;onLocate:(source:any)=>void};
export function SavedRunLink({run,busy,onOpen}:{run:any;busy:boolean;onOpen:()=>void}){
 const label=workbookPlanLabel(run);
 const created=new Date(run.createdAt),time=Number.isFinite(created.getTime())?created.toLocaleString('zh-CN',{timeZone:'Asia/Singapore',hour12:false,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'';
 return <button className="workflow-result-version" disabled={busy} title={'打开排程结果：'+run.id} aria-label={'查看排程结果 '+label+' '+run.id} onClick={onOpen}>{label}{time?' · '+time:''} <span aria-hidden="true">↗</span></button>;
}
export function WorkflowRunSummary({run,busy,canCancel,onOpen,onCancel,onLocate}:Props){
 try{workbookView(run);}catch(e){return <p role="alert">{String(e)}</p>;}
 const active=['queued','running','cancelling'].includes(run.status),link=<SavedRunLink run={run} busy={busy} onOpen={onOpen}/>;
 if(run.result)return <WorkbookResultSummary run={run} onLocate={onLocate} actions={link}/>;
 return <section className="workflow-run-progress" aria-label="本次排程进度"><p role="status">{workbookRunLabel(run.status)}</p>{run.failure&&<p role="alert">{run.failure}</p>}{link}{active&&<button disabled={!canCancel||busy||run.status==='cancelling'} onClick={onCancel}>{run.status==='cancelling'?'正在取消，等待实际释放':'取消本次运行'}</button>}</section>;
}
