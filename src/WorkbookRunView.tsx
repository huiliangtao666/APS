import {EquipmentSchedule} from './EquipmentSchedule';
import {workbookView} from './lib/workbook-view.mjs';
import {useState,type MutableRefObject} from 'react';
export function WorkbookRunView({run,api,canExport=false,canWrite=false,onDraft,onRun,initialView='E2',initialTaskId,beforeAssistantResult}:{run:any;api:(p:string,b?:object)=>Promise<any>;canExport?:boolean;canWrite?:boolean;onDraft?:(suggestion:any)=>void;onRun?:(run:any)=>void;initialView?:string;initialTaskId?:string;beforeAssistantResult?:MutableRefObject<((run:any)=>void)|undefined>}){
 const [adopted,setAdopted]=useState<{sourceId:string;run:any}>();
 const shown=adopted&&adopted.sourceId===run.id?adopted.run:run;
 try{workbookView(shown);}catch(e){return <p role="alert">{String(e)}</p>;}
 if(!shown.result)return <p>尚无计算结果；{shown.failure||shown.status}</p>;
 function selectRun(next:any){setAdopted({sourceId:run.id,run:next});onRun?.(next);}
 return <EquipmentSchedule key={shown.assistantSourceRunId||shown.id} initialTaskId={initialTaskId} initialView={initialView} run={shown} api={api} canExport={canExport} canWrite={canWrite} onDraft={onDraft} onRun={selectRun} beforeAssistantResult={beforeAssistantResult}/>;
}
