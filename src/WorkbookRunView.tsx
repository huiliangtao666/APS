import {EquipmentSchedule} from './EquipmentSchedule';
import {workbookView} from './lib/workbook-view.mjs';
export function WorkbookRunView({run,api,canExport=false,canWrite=false,onDraft,onRun,initialView='E2',beforeAssistantResult}:{run:any;api:(p:string,b?:object)=>Promise<any>;canExport?:boolean;canWrite?:boolean;onDraft?:(suggestion:any)=>void;onRun?:(run:any)=>void;initialView?:string;beforeAssistantResult?:import('react').MutableRefObject<((run:any)=>void)|undefined>}){
 try{workbookView(run);}catch(e){return <p role="alert">{String(e)}</p>;}
 if(!run.result)return <p>尚无计算结果；{run.failure||run.status}</p>;
 return <EquipmentSchedule key={run.assistantSourceRunId||run.id} initialView={run.provenance?.purpose==='capacity-bottleneck'&&initialView==='E1'?'E7':initialView} run={run} api={api} canExport={canExport} canWrite={canWrite} onDraft={onDraft} onRun={onRun} beforeAssistantResult={beforeAssistantResult}/>;
}
