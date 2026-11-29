import {UrgentResultOverview} from './UrgentResultOverview';
import {SavedRunLink} from './WorkflowRunSummary';
import {workbookView} from './lib/workbook-view.mjs';
import {workbookRunLabel} from './lib/workbook-run-status.mjs';

export function UrgentRunSummary({run,impact,busy,onOpenResult}:{run:any;impact:any;busy:boolean;onOpenResult?:(id:string)=>void}){
 try{workbookView(run);}catch(e){return <p role="alert">{String(e)}</p>;}
 if(!run.result)return <p role="status">{run.failure||workbookRunLabel(run.status)}</p>;
 return <UrgentResultOverview run={run} impact={impact} actions={<SavedRunLink run={run} busy={busy||!onOpenResult} onOpen={()=>onOpenResult?.(run.id)}/>}/>;
}
