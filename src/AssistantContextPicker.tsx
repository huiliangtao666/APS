import {workbookPlanId,workbookPlanLabel} from './lib/workbook-run-status.mjs';

export type AssistantDataset={id:string;name?:string};
type Run={id:string;datasetId:string;version:number;status?:string;createdAt?:string;resultHash?:string;assistantPlanCreatedAt?:string};
export function AssistantContextPicker({datasets,runs,run,planId,workspaces,workspaceId,disabled,onWorkspace,onRun}:{
 datasets:AssistantDataset[];runs:Run[];run?:Run;planId:string;
 workspaces:{id:string;linked:boolean}[];workspaceId:string;disabled:boolean;
 onWorkspace:(id:string)=>void;onRun?:((id:string)=>void);
}){
 const choices=runs.filter(item=>item.resultHash&&['completed','partial'].includes(item.status||''));
 if(run&&!choices.some(item=>workbookPlanId(item)===planId))choices.unshift(run);
 const groups=[...datasets];
 for(const item of choices)if(!groups.some(group=>group.id===item.datasetId))groups.push({id:item.datasetId});
 const name=(id:string)=>groups.find(group=>group.id===id)?.name||id;
 return <div className="aps-ai-context-pickers">
  <label className="aps-ai-context-picker"><span>工作区</span>
   <select value={workspaceId} disabled={disabled||!workspaces.length} onChange={e=>onWorkspace(e.target.value)}>
    {!workspaceId&&<option value="">{workspaces.length?'选择工作区':'正在读取…'}</option>}
    {workspaces.map(item=><option key={item.id} value={item.id} disabled={!item.linked}>{item.id}{item.linked?'':'（未接通）'}</option>)}
   </select>
  </label>
  <label className="aps-ai-context-picker aps-ai-dataset-picker"><span>数据集</span>
   <select value={planId} title={run?name(run.datasetId)+' · '+workbookPlanLabel(run):'选择数据集中的已保存排程'}
    disabled={disabled||!onRun||!choices.length} onChange={e=>{if(e.target.value)onRun?.(e.target.value);}}>
    {!planId&&<option value="">{choices.length?'选择数据集 / 排程':'暂无已保存排程'}</option>}
    {groups.map(group=><optgroup key={group.id} label={group.name||group.id}>
     {choices.filter(item=>item.datasetId===group.id).sort((a,b)=>(b.assistantPlanCreatedAt||b.createdAt||'').localeCompare(a.assistantPlanCreatedAt||a.createdAt||'')).map(item=>
      <option key={workbookPlanId(item)} value={workbookPlanId(item)}>{name(item.datasetId)} · {workbookPlanLabel(item)}{(item.assistantPlanCreatedAt||item.createdAt)?' · '+(item.assistantPlanCreatedAt||item.createdAt)!.slice(0,16).replace('T',' '):''}</option>)}
     {!choices.some(item=>item.datasetId===group.id)&&<option disabled>尚无已保存排程</option>}
    </optgroup>)}
   </select>
  </label>
 </div>;
}
