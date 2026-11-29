import {useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {EquipmentSchedule} from './EquipmentSchedule';
import {WorkbookResultSummary} from './WorkbookResultSummary';
import {planViews} from './lib/plan-views.mjs';
import type {QueryApi} from './QueryReportsTypes';
import './PlanExport.css';

export function PlanExport({run,api,canExport}:{run:any;api:QueryApi;canExport:boolean}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),lock=useRef(false);
 async function download(){
  if(lock.current)return;lock.current=true;setBusy(true);setMessage('正在读取完整排程计划…');
  try{const {exportPlan}=await import('./plan-export-client');await exportPlan(run,api,setMessage,async(view,window,packet,capture)=>{
   const host=document.createElement('div');host.className='plan-export-stage';document.body.appendChild(host);const root=createRoot(host);
   let pending=0,error:Error|undefined;
   const readApi:QueryApi=async(path,body)=>{
    if(body&&!path.endsWith('/schedule-capacity'))throw Error('导出仅允许读取排程信息');
    pending++;try{if(path.endsWith('/schedule-capacity')&&packet.capacity)return {...packet.capacity,canSimulate:false,execution:{hasPlan:false}};return await api(path,body);}catch(e){error=e instanceof Error?e:Error(String(e));throw e;}finally{pending--;}
   };
   try{
    root.render(<div className="input-workspace plan-export-content"><h1>{packet.planLabel} · {view.label}</h1><p>{window.fromDate} 至 {window.toDateInclusive} · {window.offset?`第 ${Math.floor(window.offset/500)+1} 页`: '全部匹配记录，按页展示'}</p><WorkbookResultSummary run={run} onLocate={()=>{}}/>{view.unavailable?<section data-export-ready="true"><h2>{view.label}</h2><p>{view.unavailable}</p></section>:<EquipmentSchedule run={run} api={readApi} canExport={false} initialView={view.id} exportOptions={window}/>}</div>);
    const deadline=Date.now()+120000;
    while(true){await new Promise(resolve=>setTimeout(resolve,120));if(error)throw error;const alert=host.querySelector('[role="alert"]');if(alert)throw Error(alert.textContent||'视图加载失败');if(host.querySelector('[data-export-ready="true"]')&&pending===0){await new Promise(resolve=>setTimeout(resolve,200));if(pending===0&&!error)break;}if(Date.now()>deadline)throw Error(view.label+'截图准备超时，请重试。');}
    await document.fonts.ready;await capture(host);
   }finally{root.unmount();host.remove();}
  });setMessage('排程计划已生成。');}catch(e){setMessage('导出失败：'+(e instanceof Error?e.message:String(e))+'；请重试，未生成不完整文件。');}finally{lock.current=false;setBusy(false);}
 }
 return <span className="plan-export-action"><button disabled={!canExport||busy||!run.result} onClick={()=>void download()}>{busy?'正在导出排程计划…':'导出排程计划'}</button>{message&&<span role="status">{message}</span>}</span>;
}
export {planViews};
