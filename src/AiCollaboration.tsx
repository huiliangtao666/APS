import {useEffect,useState,type ReactNode} from 'react';
import {WorkbookChangeHistory} from './WorkbookChangeHistory';
import {IssueTracker} from './IssueTracker';
import {GitHubIssueLink} from './CollaborationWorkflows';
import {AgentDesk,ConversationDesk,ProjectKnowledge,type AgentRole} from './CollaborationPanels';
import {workbookPlanId,workbookPlanLabel} from './lib/workbook-run-status.mjs';
import {praetor} from './praetor-bridge';
import type {QueryApi,QueryIdentity} from './QueryReportsTypes';
import './AiCollaboration.css';

type Catalog={roles:AgentRole[]};
type Props={api:QueryApi;run:any;runs:any[];initialBuilder?:{id?:string};onOpenAssistant:()=>void;onOpenRun:(id:string)=>void;
 renderAssistant?:(identity:QueryIdentity,run:any)=>ReactNode};

function ScheduleControls({api,run,runs,onOpenAssistant,onOpenRun,renderAssistant}:Props){
 const [identity,setIdentity]=useState<QueryIdentity>(),[error,setError]=useState('');
 useEffect(()=>{
  let active=true;
  setIdentity(undefined);setError('');
  if(!run?.result||!renderAssistant)return;
  const request={datasetId:run.datasetId,version:run.version,runId:run.id};
  api('/workbooks/equipment/context?request='+encodeURIComponent(JSON.stringify(request))).then(({identity})=>{
   if(!active)return;
   if(identity.runId!==run.id||identity.datasetId!==run.datasetId||identity.version!==run.version||identity.inputHash!==run.inputHash||identity.resultHash!==run.resultHash)
    throw Error('排程版本已变化，请重新选择原计划。');
   setIdentity(identity);
  }).catch(reason=>{if(active)setError(reason.message);});
  return()=>{active=false;};
 },[api,run?.id,run?.datasetId,run?.version,run?.inputHash,run?.resultHash,Boolean(renderAssistant)]);
 return <>
  <label>选择排程 <select value={run?workbookPlanId(run):''} onChange={event=>{if(event.target.value)onOpenRun(event.target.value);}}>
   <option value="">请选择已保存的计划</option>
   {runs.map(item=><option key={workbookPlanId(item)} value={workbookPlanId(item)}>{workbookPlanLabel(item)}</option>)}
  </select></label>
  {error&&<p role="alert">{error}</p>}
  {identity&&renderAssistant?renderAssistant(identity,run):<button type="button" onClick={onOpenAssistant}>打开原排程助手</button>}
  {run?.result&&<WorkbookChangeHistory api={api} runId={run.id} label={workbookPlanLabel(run)}/>}
 </>;
}

const tabs=[['knowledge','项目知识库'],['schedule','AI 排程助手'],['problem','AI 问题处理'],['builder','多 Agent 构建']] as const;

export function AiCollaboration(props:Props){
 const {api,run,initialBuilder}=props;
 const [tab,setTab]=useState<(typeof tabs)[number][0]>(initialBuilder?'builder':'knowledge');
 const [catalog,setCatalog]=useState<Catalog>(),[error,setError]=useState(''),[attempt,retry]=useState(0);
 const [selectedIssue,setSelectedIssue]=useState<string>();
 useEffect(()=>{
  let active=true;
  setError('');
  api('/collaboration/catalog').then(result=>{if(active)setCatalog(result);}).catch(reason=>{if(active)setError(reason.message);});
  return()=>{active=false;};
 },[api,attempt]);
 useEffect(()=>praetor.onCommand('aps.collaboration.snapshot',()=>({page:'ai-collaboration',tab,runId:run?.id||null,knowledgeReadOnly:true})),[tab,run?.id]);
 return <section className="ai-collaboration" aria-label="AI 协作工作台">
  <h1>AI 协作工作台</h1>
  <nav className="ai-main-tabs" aria-label="AI 工作台功能">{tabs.map(([id,label])=><button key={id} type="button" aria-current={tab===id?'page':undefined} onClick={()=>setTab(id)}>{label}</button>)}</nav>
  {error&&<p role="alert">{error} <button type="button" onClick={()=>retry(value=>value+1)}>重试</button></p>}
  {!catalog&&!error&&<p role="status">读取工作台…</p>}
  {catalog&&<>
   {tab==='knowledge'&&<ProjectKnowledge api={api}/>}
   {tab==='schedule'&&<ConversationDesk api={api} controls={<ScheduleControls {...props}/>}/>}
   {tab==='problem'&&<section className="ai-wide-pane" aria-label="AI 问题处理">
    <IssueTracker api={api} selected={selectedIssue} onSelect={setSelectedIssue}/>
    {selectedIssue&&<GitHubIssueLink key={selectedIssue} api={api} id={selectedIssue}/>}
   </section>}
   {tab==='builder'&&<AgentDesk api={api} roles={catalog.roles||[]} initialTask={initialBuilder}/>}
  </>}
 </section>;
}
