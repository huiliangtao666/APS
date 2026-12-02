import {DailyWorkspace} from './DailyWorkspace';
import {AiCollaboration} from './AiCollaboration';
import {clearWorkspaceReturn,readWorkspaceReturn} from './WorkspaceBridge';
import {readIssueWorkspaceLaunch,type IssueWorkspaceLaunch} from './issue-workspace-launch';
import {WorkflowTaskList} from './WorkflowTaskList';
import {UrgentFlowStep} from './UrgentFlowStep';
import {workflowSourceKey,workflowContextKey} from './lib/workflow-task-selection.mjs';
import {SolverChoice,type SolverSelection} from './SolverChoice';
import {UrgentOrders} from './UrgentOrders';
import {UrgentParameterEntry,type UrgentDraftGuard} from './UrgentWorkspaceControls';
import {MpsReport} from './MpsReport';
import {appPath} from './app-path';
import type {PreviewMemory} from './WorkbookPreview';
import {WorkbookImportCards} from './WorkbookImportCards';
import {WorkbookLibrary} from './WorkbookLibrary';
import {WorkbookChangeHistory} from './WorkbookChangeHistory';
import {ScheduleAnalysis} from './ScheduleAnalysis';
import {IssueReport} from './IssueReport';
import {IssueTracker} from './IssueTracker';
import {WorkbookRunView} from './WorkbookRunView';
import {WorkbookResultSummary} from './WorkbookResultSummary';
import {WorkflowRunSummary} from './WorkflowRunSummary';
import {defaultObjective, OptimizationComparison, OptimizationObjectives, optimizationRequest, type Optimization} from './WorkbookOptimization';
import {PlanExport} from './PlanExport';
import {QueryReports} from './QueryReports';
import {readWorkbenchContext,workbookView} from './lib/workbook-view.mjs';
import {ParameterPanel} from './ParameterPanel';
import {WorkbookDataMaintenance,type MaintenanceTarget} from './WorkbookDataMaintenance';
import {WorkbookDrafts} from './WorkbookDrafts';
import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import './InputData.css';
import './ResultLayout.css';
import './Issues.css';
import {workbookRunLabel,workbookPlanId,workbookPlanLabel} from './lib/workbook-run-status.mjs';
import {workbookDate,workbookDay} from './lib/workbook-dates';
type Api=(path:string,body?:object)=>Promise<any>;
type Props={api:Api;canWrite:boolean;canExport:boolean;reason:string;navigationHost?:HTMLElement|null};
const pageLabels={import:'数据导入',workflow:'排程流程',urgent:'插单',business:'业务数据查询与维护',parameters:'配置参数查询与维护',mps:'生产主计划',result:'排程结果',issues:'问题跟踪',collaboration:'AI 协作工作台'};
type Page=keyof typeof pageLabels;
const issueText=(i:any)=>i.code==='G01'?'缺少产线归属映射，请在“数据导入”中补充完整业务资料。':i.message;
const workbenchRunPath=(id:string)=>'/workbooks/runs/'+encodeURIComponent(id)+'?view=workbench';
const DEFAULT_DATASET_ID='APS-UAT04-HAM-MINUTE-202611-R1';
export function InputData({api,canWrite,canExport,reason,navigationHost,startupResult,previewWorkflow}:Props&{startupResult?:{datasetId:string;runId:string;contextKey?:string};previewWorkflow?:boolean}){
 const contextKey=startupResult?.contextKey;
 const [assistantOpenSignal,setAssistantOpenSignal]=useState(0);
 const [assistantSelection,setAssistantSelection]=useState<{datasetId:string;runId:string}>();
 const [workspaceReturn,setWorkspaceReturn]=useState(readWorkspaceReturn);
 const [issueLaunch]=useState(readIssueWorkspaceLaunch);
 useEffect(()=>{if(workspaceReturn)clearWorkspaceReturn();},[workspaceReturn]);
 const [datasetId,setDatasetId]=useState(()=>startupResult?.datasetId||readWorkbenchContext(contextKey).datasetId||DEFAULT_DATASET_ID);
 const [entryPage,setEntryPage]=useState<Page>(issueLaunch?'issues':workspaceReturn?.page||(startupResult&&!previewWorkflow?'result':'workflow'));
 const startupRunId=assistantSelection&&assistantSelection.datasetId===datasetId?assistantSelection.runId:entryPage==='result'&&startupResult?.datasetId===datasetId?startupResult?.runId:undefined;
 return <DatasetWorkbench key={datasetId} {...{api,canWrite,canExport,reason,navigationHost,datasetId,entryPage,contextKey,startupRunId,workspaceReturn,issueLaunch,assistantOpenSignal,setAssistantOpenSignal}} onSelectDataset={(id,page='import',runId)=>{if(runId)setAssistantSelection({datasetId:id,runId});else setAssistantSelection(undefined);if(page!==workspaceReturn?.page)setWorkspaceReturn(undefined);setEntryPage(page);setDatasetId(id);}}/>;
}
function DatasetWorkbench({api,canWrite,canExport,reason,navigationHost,datasetId,entryPage,contextKey,startupRunId,workspaceReturn,issueLaunch,assistantOpenSignal,setAssistantOpenSignal,onSelectDataset}:Props&{datasetId:string;entryPage:Page;contextKey?:string;startupRunId?:string;workspaceReturn:ReturnType<typeof readWorkspaceReturn>;issueLaunch?:IssueWorkspaceLaunch;assistantOpenSignal:number;setAssistantOpenSignal:(next:number|((value:number)=>number))=>void;onSelectDataset:(id:string,page?:Page,runId?:string)=>void}){
 const savedContext=useRef(readWorkbenchContext(contextKey)).current;
 const initial=savedContext.datasetId===datasetId?savedContext:{};
 const [solverSelection,setSolverSelection]=useState<SolverSelection>({solver:'basic'}),[solverDetails,setSolverDetails]=useState<any>(),[copiedDemandIds,setCopiedDemandIds]=useState<string[]|undefined>(Array.isArray(initial.selectedDemandIds)?initial.selectedDemandIds:undefined),[copiedCurrentMinute,setCopiedCurrentMinute]=useState<number|undefined>(Number.isSafeInteger(initial.currentMinute)?initial.currentMinute:undefined);
 const [sets,setSets]=useState<any[]>([]),[schema,setSchema]=useState<any>(),[detail,setDetail]=useState<any>(),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[issues,setIssues]=useState<any[]>([]),[runs,setRuns]=useState<any[]>([]),[run,setRun]=useState<any>(),[start,setStart]=useState<number>(initial.start??1),[windowDays,setWindowDays]=useState<number>(initial.windowDays??14),[current,setCurrent]=useState<number>(initial.current??1),[demandId,setDemandId]=useState<string>(initial.demandId||''),[drafts,setDrafts]=useState<any[]>([]),[draftEdit,setDraftEdit]=useState<any>(),[stage,setStage]=useState(initial.stage||'A1'),[parameterScope,setParameterScope]=useState(initial.parameterScope||'dataset'),[parameterDay,setParameterDay]=useState(initial.start??1);
 const [lateLimit,setLateLimit]=useState(()=>Number.isSafeInteger(initial.maxLateDays)&&initial.maxLateDays>=0?String(initial.maxLateDays):'');
 const [allowDemandMerge,setAllowDemandMerge]=useState(()=>initial.allowDemandMerge===true);
 const [allowShiftBackfill,setAllowShiftBackfill]=useState(()=>initial.allowShiftBackfill!==false);
 const [page,setPage]=useState<Page>(entryPage),[checkedScope,setReady]=useState<any>(),[importBusy,setImportBusy]=useState(false),[parameterBusy,setParameterBusy]=useState(false),[library,setLibrary]=useState<any>(),[selectedVersion,setSelectedVersion]=useState<number>(),[parameterLocator,setParameterLocator]=useState<{record:string;sequence:number}>(),[maintenance,setMaintenance]=useState<MaintenanceTarget>(),[businessOpened,setBusinessOpened]=useState(false),[parametersOpened,setParametersOpened]=useState(false);
 const [urgentGuard,setUrgentGuard]=useState<UrgentDraftGuard>(),[parameterUrgentGuard,setParameterUrgentGuard]=useState<UrgentDraftGuard>(),[pendingPage,setPendingPage]=useState<Page>();
 const [selectedIssue,setSelectedIssue]=useState(issueLaunch?.id??(workspaceReturn?.page==='issues'?workspaceReturn.id:undefined));
 const navigationDirty=!!urgentGuard?.dirty||!!parameterUrgentGuard?.dirty;
 function navigate(next:Page){if(next!==page&&navigationDirty){setPendingPage(next);return;}setPage(next);}
 useEffect(()=>{if(!navigationDirty)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[navigationDirty]);
 async function finishNavigation(save:boolean){try{for(const g of [urgentGuard,parameterUrgentGuard])if(g?.dirty){if(save)await g.save();else g.discard();}if(pendingPage)setPage(pendingPage);setPendingPage(undefined);}catch(e:any){setMessage(e.message);}}
 useEffect(()=>{if(page==='business')setBusinessOpened(true);if(page==='parameters')setParametersOpened(true);},[page,stage]);
 const loadGeneration=useRef(0),restoredRun=useRef(false),manualRun=useRef(false),returnPage=useRef<Page>('business');
 const cardMemory=useRef<Record<string,any>>({}),previewMemory=useRef<Record<string,PreviewMemory>>({}),parameterMemory=useRef(new Map<string,any>()),maintenanceMemory=useRef(new Map<string,any>());
 const maxLateDays=lateLimit===''?undefined:Number(lateLimit),lateLimitInvalid=maxLateDays!==undefined&&(!/^\d+$/.test(lateLimit)||!Number.isSafeInteger(maxLateDays));
 const taskSelection={currentDay:current,startDay:start,endDay:start+windowDays,...(copiedCurrentMinute!==undefined?{currentMinute:copiedCurrentMinute}:{}),...(copiedDemandIds?{demandIds:copiedDemandIds}:demandId?{demandIds:[demandId]}:{})};
 const minuteSchedule=detail?.productionContract==='workbook-minute-v2';
 const mergeAvailable=solverSelection.solver==='basic'&&minuteSchedule;
 const selection={...taskSelection,...(maxLateDays!==undefined?{maxLateDays}:{}),...(mergeAvailable&&allowDemandMerge?{allowDemandMerge:true}:{}),
  ...(solverSelection.solver==='basic'?{allowShiftBackfill}:{})};
 const checkKey=JSON.stringify({datasetId,version:detail?.version,parameterRevision:detail?.parameterRevision||0,parameterScope,selection,solverSelection}),writable=canWrite&&!busy&&!parameterBusy&&!importBusy;
 const ready=checkedScope?.key===checkKey?checkedScope:undefined;
 const [taskSource,setTaskSource]=useState<{key:string;fingerprint:string}>(),[confirmedTasks,setConfirmedTasks]=useState(()=>typeof initial.confirmedTasks==='string'?initial.confirmedTasks:''),[steps,setSteps]=useState<Record<number,boolean>>({1:true,2:true,3:true});
 const taskSourceKey=workflowSourceKey({datasetId,version:detail?.version,parameterRevision:detail?.parameterRevision||0,parameterScope,startDay:start});
 const taskContext=workflowContextKey({datasetId,version:detail?.version,parameterRevision:detail?.parameterRevision||0,parameterScope,selection:taskSelection});
 const tasksConfirmed=taskSource?.key===taskSourceKey&&confirmedTasks===taskContext+':'+taskSource.fingerprint;
 const [objectiveDraft,setObjectiveDraft]=useState(defaultObjective),[optimization,setOptimization]=useState<Optimization>();
 const demandCount=taskSelection.demandIds?.length??0;
 const objective=optimizationRequest(objectiveDraft,minuteSchedule,demandCount);
 const executionKey=JSON.stringify([checkKey,objective,taskSource?.fingerprint,confirmedTasks]);
 const currentExecution=useRef({taskContext,executionKey});currentExecution.current={taskContext,executionKey};
 const [deliveryTrialActive,setDeliveryTrialActive]=useState(false);
 const runActive=deliveryTrialActive||optimization?.status==='running'||!!run&&['queued','running','cancelling'].includes(run.status);
 const beforeAssistantResult=useRef<(run:any)=>void>();
 function clearTaskConfirmation(){setConfirmedTasks('');setMessage('');}
 function selectTasks(ids:string[]){setCopiedDemandIds(ids);setDemandId('');clearTaskConfirmation();setReady(undefined);}
 function confirmTasks(ids:string[],fingerprint:string){setCopiedDemandIds(ids);setDemandId('');setConfirmedTasks(workflowContextKey({datasetId,version:detail.version,parameterRevision:detail.parameterRevision||0,parameterScope,selection:{...taskSelection,demandIds:ids}})+':'+fingerprint);setMessage('已确认 '+ids.length+' 笔本次需求，可选择策略并执行排程。');}
 function resetSchedulingPolicy(){setSolverSelection({solver:'basic'});setObjectiveDraft(defaultObjective);setSolverDetails(undefined);setLateLimit('');setAllowDemandMerge(false);setAllowShiftBackfill(true);setReady(undefined);setIssues([]);setMessage('已恢复默认排产策略。');}
 function newTrial(){resetSchedulingPolicy();setCopiedDemandIds(undefined);setCopiedCurrentMinute(undefined);setDemandId('');clearTaskConfirmation();setRun(undefined);setSteps({1:true,2:true,3:true});}
 async function executeSchedule(compare=false){
  if(!tasksConfirmed)throw Error('请先确认第一步的本次任务清单。');
  if(compare&&!objective)throw Error('请先检查优化目标设置。');
  const solver:SolverSelection=compare?{solver:'basic'}:solverSelection;
  const checked=await recheck(solver);
  if(currentExecution.current.taskContext!==taskContext)throw Error('本次任务或日期已变化，请重新确认后排程。');
  if(currentExecution.current.executionKey!==executionKey)throw Error('本轮确认或排产设置已变化，请重新执行。');
  if(!checked.ready){setIssues(checked.issues||[]);setMessage('本次排程暂不能开始，请按下方原因处理后重新执行。');return;}
  const body={version:detail.version,expectedParameterRevision:detail.parameterRevision||0,currentVersion:true,readinessToken:checked.token,parameterScope,selection,...solver};
  if(compare){
   const created=await api('/workbooks/datasets/'+datasetId+'/optimizations',{...body,objective});
   setOptimization(created);setRun(undefined);setMessage('已开始生成对比方案，可在第三步查看试算及校验进度。');
  }else{
   setRun(await api('/workbooks/datasets/'+datasetId+'/run',body));setMessage('已开始排程，第三步将显示计算进度和结果。');await load();
  }
  setStage('A4');setSteps(v=>({...v,3:true}));
 }
 useEffect(()=>{
  let live=true;
  api('/workbooks/datasets/'+encodeURIComponent(datasetId)+'/optimizations/latest').then(value=>{
   if(live&&value)setOptimization(current=>current??value);
  }).catch(error=>{if(live)setMessage(error.message);});
  return()=>{live=false;};
 },[api,datasetId]);
 const activeOptimizationId=optimization?.status==='running'?optimization.id:undefined;
 useEffect(()=>{
  if(!activeOptimizationId)return;
  let live=true,timer:number;
  function schedulePoll(){
   timer=window.setTimeout(async()=>{
    try{
     const value=await api('/workbooks/optimizations/'+activeOptimizationId);
     if(live){setOptimization(value);if(value.status==='running')schedulePoll();}
    }catch(error:any){if(live){setMessage(error.message);schedulePoll();}}
   },3500);
  }
  schedulePoll();
  return()=>{live=false;window.clearTimeout(timer);};
 },[api,activeOptimizationId]);
 async function confirmOptimization(strategy:string,acceptPartial:boolean){
  if(!optimization)return;
  const saved=await api('/workbooks/optimizations/'+optimization.id+'/confirm',{strategy,acceptPartial});
  setOptimization(saved);
  setRun(await api(workbenchRunPath(saved.runId)));
  setMessage('已保存所选方案，可打开排程任务明细。');
  await load();
 }
 useEffect(()=>{setReady(undefined);setIssues([]);},[checkKey]);
 const planId=workbookPlanId(run);
 useEffect(()=>{try{sessionStorage.setItem(contextKey??'aps-workbench-context:r2',JSON.stringify({datasetId,stage,start,windowDays,current,currentMinute:copiedCurrentMinute,demandId,selectedDemandIds:copiedDemandIds,confirmedTasks,parameterScope,maxLateDays:lateLimitInvalid?undefined:maxLateDays,allowDemandMerge,allowShiftBackfill,runId:planId||undefined}));}catch{}},[contextKey,datasetId,stage,start,windowDays,current,copiedCurrentMinute,demandId,copiedDemandIds,confirmedTasks,parameterScope,lateLimitInvalid,maxLateDays,allowDemandMerge,allowShiftBackfill,planId]);
 function receiveResultRun(r:any){setRun(r);if(r.assistantAppliedAt){setStage('A5');setReady(undefined);clearTaskConfirmation();setRuns(rs=>[r,...rs.filter(old=>workbookPlanId(old)!==workbookPlanId(r))]);setMessage(workbookPlanLabel(r)+' 排程已更新，可查看历史修改。');}else if(r.planRevision){setStage('A4');setReady(undefined);clearTaskConfirmation();setRuns(rs=>[r,...rs.filter(old=>old.id!==r.id)]);setMessage('已生效计划 '+workbookPlanLabel(r)+'；七视图已统一更新，原运行保留查询。');}void load().catch(e=>setMessage(e.message));}
 function startupResultUnavailable(){
  setPage(current=>current==='result'?'workflow':current);
  setMessage('调试默认排程结果无法打开，请在顶部手动选择已保存的运行。');
 }
 async function load(){const generation=++loadGeneration.current;
  const preferred=startupRunId&&!restoredRun.current?'?preferredRunId='+encodeURIComponent(startupRunId):'';
  const {datasets:list,detail:next,library:history,activeResultRunId}=await api('/workbooks/datasets/'+encodeURIComponent(datasetId)+'/workbench'+preferred);
  if(generation!==loadGeneration.current)return;setSets(list);if(!next){
   setDetail(undefined);setRuns([]);setLibrary(undefined);
   const fallback=list.find((d:any)=>d.id===DEFAULT_DATASET_ID)??list[0];
   if(startupRunId)startupResultUnavailable();
   if(fallback)onSelectDataset(fallback.id,startupRunId?'workflow':entryPage);
   return;
  }
  setDetail(next);setLibrary(history);setSelectedVersion(v=>v??history?.defaultVersion??history?.latestVersion);
  setDrafts(next.drafts||[]);
  const runList=api('/workbooks/runs?summary=1&datasetId='+encodeURIComponent(datasetId)).then(rs=>{if(generation===loadGeneration.current)setRuns(rs);});
  const runId=startupRunId?(activeResultRunId??startupRunId):initial.runId;
  if(runId&&!restoredRun.current){
   restoredRun.current=true;
   const restore=api(workbenchRunPath(runId)+'&current=1').then(r=>{
    if(generation!==loadGeneration.current||(startupRunId&&manualRun.current))return;
    if(startupRunId){
     if(workbookPlanId(r)!==startupRunId||r.datasetId!==datasetId||r.deletedAt||!r.result)throw Error('默认排程结果不可用');
     workbookView(r);
     setRun((current:any)=>current??r);
     setStage('A5');
    }else if(r.datasetId===datasetId)setRun(r);
   }).catch(()=>{
    if(generation!==loadGeneration.current||(startupRunId&&manualRun.current))return;
    if(startupRunId)startupResultUnavailable();
    else setMessage('冻结运行无法恢复，请在排程结果中重新选择。');
   });
   await Promise.all([runList,restore]);
  }else await runList;
 }
 useEffect(()=>{api('/workbooks/schema').then(setSchema).catch(e=>setMessage(e.message));load().catch(e=>{
  if(startupRunId&&!restoredRun.current)startupResultUnavailable();
  else setMessage(e.message);
 });},[]);
 const previousPage=useRef(page);
 useEffect(()=>{if(page==='import'&&previousPage.current!==page)load().catch(e=>setMessage(e.message));previousPage.current=page;},[page]);
 useEffect(()=>{if(!run||!['queued','running','cancelling'].includes(run.status))return;let live=true;const timer=window.setTimeout(()=>api(workbenchRunPath(run.id)).then(r=>{if(live)setRun(r);}).catch(e=>{if(live)setMessage(e.message);}),1000);return()=>{live=false;window.clearTimeout(timer);};},[run]);
 async function perform(fn:()=>Promise<void>){setBusy(true);setMessage('');try{await fn();}catch(e:any){setIssues(e.detail?.issues||[]);setMessage(e.message);}finally{setBusy(false);}}
 async function recheck(solver=solverSelection){setReady(undefined);setIssues([]);const r=await api('/workbooks/datasets/'+datasetId+'/readiness',{version:detail.version,expectedParameterRevision:detail.parameterRevision||0,parameterScope,selection,...solver});setSolverDetails(r.solver);setReady({...r,key:checkKey});return r;}
 async function parameterSaved(saved?:any){clearTaskConfirmation();setReady(undefined);await load();setMessage(saved?.version?'配置已保存并记录修改日志；业务数据版本保持 v'+saved.version+'，请重新检查本次排程范围。':'配置作用范围已更新，请重新检查本次排程范围。');const p=saved?.parameter;if(p&&!p.candidate&&Number(p.from)<=parameterDay&&parameterDay<Number(p.to)){if(p.field==='计划起始日'){setStart(Number(p.value));setParameterDay(Number(p.value));}if(p.field==='窗口天数')setWindowDays(Number(p.value));}}
 function manage(target:Omit<MaintenanceTarget,'sequence'>,back:Page=page){returnPage.current=back;setPage('business');setMaintenance({...target,sequence:Date.now()});}
 function locate(i:any){i={...i,message:issueText(i)};if(['G01','G03'].includes(i.code)){navigate('import');setMessage(i.message);return;}if(i.sheet==='配置参数'){setPage('parameters');setParameterLocator({record:i.record||'',sequence:Date.now()});setMessage(i.message);return;}if(!schema?.tables[i.sheet]){setMessage(i.message+'；请更正原Excel后重传。');return;}manage({table:i.sheet,key:i.record||undefined,row:i.row||undefined,field:i.field});setMessage(i.message);}
 function previewMaintenance(target:any){if(target.entryId!=='existing-workbook-process-route'||target.table!=='工艺路线'||target.datasetId!==datasetId){setMessage('维护入口或数据集未核实，请更正原Excel后重传。');return;}manage({table:target.table,exactField:target.exactKeyFilter?.field,exactValue:target.exactKeyFilter?.value},'import');}
 async function download(url:string,filename:string){const a=document.createElement('a');a.href=appPath('/api'+url);a.download=filename;document.body.appendChild(a);a.click();a.remove();}
 async function openRun(id:string,current=false){if(navigationDirty)throw Error('请先保存或放弃当前编辑，再切换排程。');manualRun.current=true;setRun(await api(workbenchRunPath(id)+(current?'&current=1':'')));setPage('result');setStage('A5');}
 async function deleteSavedRun(target:any){
  if(navigationDirty)throw Error('请先保存或放弃当前编辑，再删除排程。');
  if(target.datasetId!==datasetId)throw Error('排程的数据集不一致，请刷新后重试。');
  setBusy(true);
  try{await api('/workbooks/runs/'+encodeURIComponent(target.id)+'/delete',{datasetId:target.datasetId,version:target.version,expectedInputHash:target.inputHash,expectedResultHash:target.resultHash??null});if(run?.id===target.id)setRun(undefined);setBusinessOpened(false);setParametersOpened(false);await load();setMessage('已删除排程 '+workbookPlanLabel(target)+'；数据集及其他排程保留。');}finally{setBusy(false);}
 }
 async function useDataset(version:number,next:'workflow'|'business'){
  if(navigationDirty)throw Error('请先保存或放弃当前编辑，再切换数据集。');
  if(runActive)throw Error('请等待当前排程结束后再切换数据集。');
  const source=library?.groups.flatMap((g:any)=>g.versions).find((v:any)=>v.version===version);
  if(!source)throw Error('所选版本已变化，请刷新后重新选择。');
  let working=version;
  if(version!==detail.version){const d=await api('/workbooks/datasets/'+datasetId+'/working-copy',{sourceVersion:version,sourceParameterRevision:source.parameterRevision||0,expectedVersion:detail.version,expectedParameterRevision:detail.parameterRevision||0});working=d.version;}
  newTrial();setTaskSource(undefined);setMaintenance(undefined);setBusinessOpened(false);setParametersOpened(false);parameterMemory.current.clear();maintenanceMemory.current.clear();setParameterScope('dataset');await load();setSelectedVersion(version);setPage(next);setMessage(working===version?'已选择数据集 v'+version+'。':'已从 v'+version+' 建立工作版本 v'+working+'；可继续维护或重新排程。');
 }
 const runPicker=<label className="workbook-run-picker"><select aria-label="重开冻结运行" title="选择已保存的排程版本" value={planId} onChange={e=>{const id=e.target.value;if(id)void perform(()=>openRun(id,true));}}><option value="">选择运行</option>{runs.map(r=><option key={workbookPlanId(r)} value={workbookPlanId(r)}>{workbookPlanLabel(r)} · {r.assistantPlanCreatedAt??r.createdAt} · {workbookRunLabel(r.status)}</option>)}</select></label>;
 const navigation=<div className="workbook-page-toolbar"><nav className="workbook-feature-nav" aria-label="工作台功能页面">{(Object.keys(pageLabels) as Page[]).map(id=><button key={id} disabled={id==='result'?!run:['business','parameters','mps'].includes(id)&&!detail} aria-current={page===id?'page':undefined} onClick={()=>{if(id==='issues'&&page==='issues')setSelectedIssue(undefined);navigate(id);}}>{pageLabels[id]}</button>)}</nav>{(page==='workflow'||page==='urgent'||page==='result')&&detail&&runPicker}{page==='result'&&run?.result&&<WorkbookChangeHistory key={planId} runId={run.id} label={workbookPlanLabel(run)} api={api}/>}</div>;
 return <section className="input-workspace" aria-label="排程工作台" data-page={page}>
  {navigationHost?createPortal(navigation,navigationHost):navigation}
  {page==='collaboration'&&<AiCollaboration api={api} run={run} runs={runs} initialBuilder={workspaceReturn?.page==='collaboration'?workspaceReturn:undefined} onOpenAssistant={()=>setAssistantOpenSignal(n=>n+1)} onOpenRun={id=>void perform(async()=>{if(navigationDirty)throw Error('请先保存或放弃当前编辑。');manualRun.current=true;setRun(await api(workbenchRunPath(id)));})}/>}
  {pendingPage&&<div className="urgent-backdrop"><section className="urgent-dialog" role="dialog" aria-modal="true" aria-label="未提交编辑"><h3>当前编辑尚未保存</h3><p>保存或明确放弃后再切换；已接纳批次、保存的情景与历史结果保留。</p><button disabled={busy} onClick={()=>perform(()=>finishNavigation(true))}>保存编辑后切换</button><button disabled={busy} onClick={()=>perform(()=>finishNavigation(false))}>放弃本次编辑后切换</button><button onClick={()=>setPendingPage(undefined)}>继续编辑</button></section></div>}
  {page==='mps'&&detail&&<MpsReport key={detail.version+':'+(run?.id||'input')} api={api} context={{datasetId,version:run?.version??detail.version,...(run?{runId:run.id}:{})}} canExport={canExport} onClose={()=>setPage('workflow')}/>}
  {datasetId!==DEFAULT_DATASET_ID&&<div hidden={page==='issues'}><DailyWorkspace api={api} datasetId={datasetId} canWrite={writable} run={run} onRun={setRun} onRefresh={async()=>{setReady(undefined);await load();}} onModule={navigate} onDate={day=>{setCurrent(day);setStart(day);setCopiedDemandIds(undefined);setCopiedCurrentMinute(undefined);setDemandId('');setReady(undefined);clearTaskConfirmation();}}/></div>}
  {page==='issues'&&<IssueTracker api={api} selected={selectedIssue} onSelect={setSelectedIssue} launch={issueLaunch}/>}
  {(busy||message)&&<p role="status" aria-live="polite">{busy?'正在处理…':message}</p>}
  {page==='result'&&!run&&!message&&<p role="status">正在打开排程结果…</p>}
  {issues.length>0&&<details className="input-errors"><summary>问题定位（{issues.length}）</summary>{issues.slice(0,60).map((i,n)=><button key={n} onClick={()=>locate(i)}>{i.sheet} {i.cell||i.field} · {issueText(i)}</button>)}</details>}
  {detail&&(businessOpened||page==='business')&&<div hidden={page!=='business'}><QueryReports key={datasetId+':'+detail.version} renderCapacityParameters={identity=><ParameterPanel key={identity.fingerprint} collection="capacity" readIdentity={identity.runId?identity:undefined} api={api} datasetId={identity.datasetId} version={identity.version} parameterRevision={detail.parameterRevision||0} canWrite={writable&&!identity.runId} canExport={canExport&&!identity.runId} memory={parameterMemory.current} scope={identity.runId?(identity as any).scope||'dataset':parameterScope} day={parameterDay} onDay={identity.runId?undefined:day=>{setParameterDay(day);setReady(undefined);}} onScope={scope=>{setParameterScope(scope);clearTaskConfirmation();setReady(undefined);}} onBusy={setParameterBusy} onRefresh={async()=>{setReady(undefined);await load();}} onSaved={parameterSaved} onImport={identity.runId?undefined:()=>navigate('import')}/>} api={api} refreshKey={detail.parameterRevision||0} context={{datasetId,version:detail.version}} canExport={canExport} onRefresh={()=>perform(load)} onClose={()=>setPage('workflow')} onManageData={report=>manage({table:({bom:'物料主数据',demand:'每日需求',inventory:'期初库存',capacity:'设备与工装',replenishment:'既有采购在途'} as Record<string,string>)[report]||'每日需求'},'business')} maintenanceTables={Object.entries<any>(schema?.tables||{}).filter(([name,s])=>s.kind==='输入'&&name!=='配置参数').map(([name])=>name)} onMaintenance={canWrite?t=>t.table==='配置参数'?locate({sheet:t.table,record:t.key,message:'已定位同源配置参数。'}):manage(t,'business'):undefined}/></div>}
  {maintenance&&detail&&schema&&<WorkbookDataMaintenance api={api} datasetId={datasetId} version={detail.version} schema={schema} canWrite={writable} target={maintenance} memory={maintenanceMemory.current} onRefresh={async()=>{setReady(undefined);await load();}} onClose={()=>{setMaintenance(undefined);setPage(returnPage.current);}} onSaved={async r=>{setReady(undefined);await load();setMessage('已保存数据集 v'+r.version+'；业务查询已更新，请重新检查本次排程范围。');}}/>}
  {page==='import'&&<>
   {sets.length>0&&<label>已导入数据集 <select aria-label="选择已导入数据集" value={datasetId} disabled={busy||importBusy||parameterBusy||runActive||navigationDirty} onChange={e=>onSelectDataset(e.target.value)}>
    {!sets.some(d=>d.id===datasetId)&&<option value={datasetId} disabled>请选择数据集</option>}
    {sets.map(d=><option key={d.id} value={d.id}>{d.name} · v{d.version}</option>)}
   </select></label>}
   <WorkbookImportCards cardMemory={cardMemory} previewMemory={previewMemory} download={download} onMaintenance={previewMaintenance} api={api} sets={sets} datasetId={datasetId} version={detail?.version} productionContract={detail?.productionContract} canWrite={writable} canExport={canExport} reason={reason} onBusy={setImportBusy} onCommitted={async r=>{clearTaskConfirmation();setReady(undefined);newTrial();setSelectedVersion(r.version);await load();}}/>
   <WorkbookLibrary library={library} selectedVersion={selectedVersion} selectedRunId={run?.id} canWrite={writable&&!runActive} canExport={canExport} busy={busy||importBusy||parameterBusy} onSelect={setSelectedVersion} onDelete={deleteSavedRun} onRun={r=>perform(()=>openRun(r.id))} onMaintain={v=>perform(()=>useDataset(v,'business'))} sourceUrl={v=>appPath('/api/workbooks/datasets/'+datasetId+'/source?version='+v)}/>
   <button className="primary" disabled={!detail||!writable||runActive||!selectedVersion} onClick={()=>perform(()=>useDataset(selectedVersion!,'workflow'))}>进入排程流程</button>
  </>}
  {page==='workflow'&&detail&&<div className="panel workbook-source-panel"><div className="input-actions"><div className="workbook-dataset"><span>本次业务数据</span><strong>{detail.name} · v{detail.version}</strong></div><button onClick={()=>navigate('import')}>选择数据集或排程结果</button></div></div>}
  {page==='result'&&run&&<WorkbookResult run={run} runs={runs} canWrite={writable} canExport={canExport} api={api} perform={perform} beforeAssistantResult={beforeAssistantResult} onRun={receiveResultRun} onLocate={locate} onCopy={()=>perform(async()=>{const saved=run;await useDataset(saved.version,'workflow');setCopiedDemandIds(saved.selection.demandIds);setCopiedCurrentMinute(saved.selection.currentMinute);setStart(saved.selection.startDay);setCurrent(saved.selection.currentDay);setWindowDays(saved.selection.endDay-saved.selection.startDay);setLateLimit(saved.selection.maxLateDays?.toString()??'');setAllowDemandMerge(!!saved.result?.demandMerge);setAllowShiftBackfill(saved.selection.allowShiftBackfill!==false);const c=saved.solverConditions?.request;setSolverSelection(c?{solver:c.requested,...(c.maxSeconds!==undefined?{solverMaxSeconds:c.maxSeconds}:{})}:{solver:'basic'});})} onExport={()=>download('/workbooks/runs/'+run.id+'/export','冻结排程结果.csv')}/>}
  {detail?<div hidden={page!=='urgent'}><UrgentOrders onOpenResult={id=>perform(()=>openRun(id))} api={api} datasetId={datasetId} run={run} version={detail.version} parameterRevision={detail.parameterRevision||0} active={page==='urgent'} onGuard={setUrgentGuard} onParameters={()=>navigate('parameters')} onWorkflow={()=>navigate('workflow')} canWrite={writable} canExport={canExport} onRun={receiveResultRun} onRefresh={load}/></div>:page==='urgent'&&<section className="panel"><h2>插单</h2><p>请选择已保存的生产计划。当前数据尚未就绪，提交、生效、排程及采用均不可用。</p></section>}
  {detail&&(parametersOpened||page==='parameters')&&<div hidden={page!=='parameters'}><UrgentParameterEntry api={api} datasetId={datasetId} canWrite={writable} active={page==='parameters'} onGuard={setParameterUrgentGuard}/></div>}
  {detail&&(parametersOpened||page==='parameters')&&<div hidden={page!=='parameters'} className="workbook-parameter-page"><ParameterPanel onImport={()=>navigate('import')} key={datasetId+':'+detail.version} memory={parameterMemory.current} onBusy={setParameterBusy} locator={parameterLocator} api={api} datasetId={datasetId} version={detail.version} parameterRevision={detail.parameterRevision||0} canWrite={writable} canExport={canExport} scope={parameterScope} day={parameterDay} onRefresh={async()=>{setReady(undefined);await load();}} onDay={day=>{setParameterDay(day);setReady(undefined);}} onScope={scope=>{setParameterScope(scope);clearTaskConfirmation();setReady(undefined);}} onSaved={parameterSaved}/></div>}
  {page==='workflow'&&<div className="workbook-workflow urgent-flow" aria-label="三步排程流程">
   <UrgentFlowStep number={1} title="确认本次任务清单" open={steps[1]} onToggle={()=>setSteps(v=>({...v,1:!v[1]}))}>
    {detail?<WorkflowTaskList api={api} datasetId={datasetId} version={detail.version} parameterRevision={detail.parameterRevision||0} scope={parameterScope} selection={taskSelection} disabled={!writable||runActive} confirmed={!!tasksConfirmed} onSelection={selectTasks} onSource={setTaskSource} onConfirm={confirmTasks} onRefresh={()=>perform(load)} onImport={()=>navigate('import')} onMaintain={()=>manage({table:'每日需求'},'workflow')}/>:<><p>尚无导入数据，请先在“数据导入”页签确认需求文件。</p><button onClick={()=>navigate('import')}>前往数据导入</button></>}
   </UrgentFlowStep>
   <UrgentFlowStep number={2} title="设置排产策略并执行" open={steps[2]} onToggle={()=>setSteps(v=>({...v,2:!v[2]}))}>
    {detail?<div className="panel workbook-range-panel">
   <p className="workbook-range-summary">{workbookDate(start)} 至 {workbookDate(start+windowDays-1)}（含） · {tasksConfirmed?`已确认 ${taskSelection.demandIds?.length??0} 笔需求`:'待确认需求清单'}</p>
   {(ready?.issues||detail.readiness.issues).map((i:any,n:number)=><button className="input-problem" key={n} onClick={()=>locate(i)}>{i.code} · {issueText(i)} · {i.record}</button>)}
   <div className="workbook-scope-options">
   <div className="workbook-range-fields"><label>当前业务日期<input type="date" disabled={!writable||runActive} min={workbookDate(0)} max={workbookDate(start)} value={workbookDate(current)} onChange={e=>{const day=workbookDay(e.target.value);if(day!==null){setCopiedCurrentMinute(undefined);setCurrent(day);clearTaskConfirmation();}}}/></label><label>排程开始日期<input type="date" disabled={!writable||runActive} min={workbookDate(current)} max={workbookDate(44-Math.max(1,windowDays))} value={workbookDate(start)} onChange={e=>{const day=workbookDay(e.target.value);if(day!==null){setStart(day);setParameterDay(day);clearTaskConfirmation();}}}/></label><label>本次窗口天数<input aria-label="本次窗口天数" disabled={!writable||runActive} type="number" min={1} max={44} value={windowDays} onChange={e=>{setWindowDays(Number(e.target.value));clearTaskConfirmation();}}/></label></div>
   <SolverChoice value={solverSelection} onChange={setSolverSelection} budget={solverDetails?.budget} availability={solverDetails?.availability} disabled={!writable||runActive}/>
   </div>
   {copiedCurrentMinute!==undefined&&<p className="workbook-range-summary">复制的观察时点 · 第 {Math.floor(copiedCurrentMinute/1440)} 天 {String(Math.floor(copiedCurrentMinute%1440/60)).padStart(2,'0')}:{String(copiedCurrentMinute%60).padStart(2,'0')}</p>}
   <fieldset className="workbook-scheduling-policy"><legend>本轮排产策略</legend>
   <div className="workbook-policy-grid">
    <div><label>允许最大逾期天数（天）<input inputMode="numeric" value={lateLimit} placeholder="不限" disabled={!writable||runActive} aria-invalid={lateLimitInvalid} aria-describedby="workbook-late-limit-hint" onChange={e=>setLateLimit(e.target.value)}/></label>
     <small id="workbook-late-limit-hint">{lateLimitInvalid?'请输入 0 或正整数。':'按到货日计算。0 仅排按期，留空不限。'}</small></div>
    <div><label><input type="checkbox" checked={mergeAvailable&&allowDemandMerge} disabled={!writable||runActive||!mergeAvailable} aria-describedby="workbook-demand-merge-hint" onChange={e=>setAllowDemandMerge(e.target.checked)}/> 允许兼容需求合批生产</label>
     <small id="workbook-demand-merge-hint">{mergeAvailable?'同成品、同最晚到货日，整笔数量装得下一批。':'适用于基础求解器的分钟版排程。'}</small></div>
    <div><label><input type="checkbox" checked={solverSelection.solver==='basic'&&allowShiftBackfill} disabled={!writable||runActive||solverSelection.solver!=='basic'}
     aria-describedby="workbook-shift-backfill-hint" onChange={e=>setAllowShiftBackfill(e.target.checked)}/> {minuteSchedule?'允许跨班次补排':'允许补排未排需求'}</label>
     <small id="workbook-shift-backfill-hint">{solverSelection.solver==='basic'?'为初排未排需求寻找其他'+(minuteSchedule?'班次。':'生产日。'):'适用于基础求解器。'}</small></div>
   </div>
   {solverSelection.solver==='basic'&&<OptimizationObjectives value={objectiveDraft} onChange={setObjectiveDraft} disabled={!writable||runActive}
    minute={minuteSchedule} demandCount={demandCount}/>}
   </fieldset>
   <div className="workbook-run-action">
    {solverSelection.solver==='basic'&&<button className="primary" disabled={!writable||runActive||!tasksConfirmed||lateLimitInvalid||!objective} onClick={()=>perform(()=>executeSchedule(true))}>生成对比方案</button>}
    <button className={solverSelection.solver==='cp-sat'?'primary':undefined} disabled={!writable||runActive||!tasksConfirmed||lateLimitInvalid} onClick={()=>perform(()=>executeSchedule())}>{solverSelection.solver==='basic'?'执行单方案':'执行排程'}</button>
    <button disabled={!writable||runActive||!tasksConfirmed||lateLimitInvalid} onClick={()=>perform(async()=>{const result=await recheck();setMessage(result.ready?'本轮检查通过。':'本轮检查发现待处理问题。');})}>检查本次任务数据</button>
    <button disabled={!writable||runActive} onClick={resetSchedulingPolicy}>恢复默认策略</button>
    <p role="status">{runActive?'正在计算，第 3 步显示进度。':!canWrite?'当前角色只读':!tasksConfirmed?'请先确认第 1 步的需求清单。':lateLimitInvalid?'请修正允许最大逾期天数。':ready?.ready===false?'本轮检查有待处理问题。':'执行时自动检查本轮数据和策略。'}</p>
   </div>
   {ready&&<details className="workbook-check-details"><summary>本次检查摘要 · {ready.ready?'已就绪':'有待处理问题'}</summary>
    <p>数据 v{detail.version} · 配置修订 {detail.parameterRevision||0} · {selection.demandIds?.length||0} 笔需求</p>
    {!!ready.completenessIssues?.length&&<><p>全库完整性提示</p>{ready.completenessIssues.map((i:any,n:number)=><button className="input-problem" key={n} onClick={()=>locate(i)}>{i.code} · {issueText(i)} · {i.record}</button>)}</>}
   </details>}
  </div>:<p>导入需求后，在这里选择日期范围和排程策略。</p>}
   </UrgentFlowStep>
   <UrgentFlowStep number={3} title="排程结果" open={steps[3]} onToggle={()=>setSteps(v=>({...v,3:!v[3]}))}>
    {optimization&&<OptimizationComparison key={optimization.id} group={optimization} canConfirm={writable&&!runActive}
     trialApi={api} onTrialActive={setDeliveryTrialActive}
     loadDetails={strategy=>api('/workbooks/optimizations/'+encodeURIComponent(optimization.id)+'/candidates/'+encodeURIComponent(strategy)+'/details')}
     onConfirm={(strategy,acceptPartial)=>perform(()=>confirmOptimization(strategy,acceptPartial))} onOpen={id=>perform(()=>openRun(id))}/>}
    {run&&run.id!==optimization?.runId&&<WorkflowRunSummary run={run} busy={busy} canCancel={writable} onOpen={()=>perform(()=>openRun(run.id))} onCancel={()=>perform(async()=>{await api('/workbooks/runs/'+run.id+'/cancel',{});setRun(await api(workbenchRunPath(run.id)));})} onLocate={locate}/>}
    {!run&&!optimization&&<p>尚无排程结果。完成前两步后，进度和结果会显示在这里。</p>}
   </UrgentFlowStep>
  </div>}
  {detail&&page==='business'&&drafts.length>0&&<details><summary>模拟补单草稿（{drafts.length}）</summary><WorkbookDrafts drafts={drafts} draftEdit={draftEdit} canWrite={writable} datasetId={datasetId} version={detail.version} currentDay={current} api={api} perform={perform} onEdit={setDraftEdit} onSaved={load}/></details>}
  <ScheduleAnalysis key={planId} openSignal={assistantOpenSignal} api={api} run={run?.result?run:undefined} planId={planId} pageLabel={pageLabels[page]}
   datasets={sets} selectionDisabled={busy||importBusy||parameterBusy||navigationDirty||runActive}
   onSelectContext={next=>{
    if(navigationDirty||busy||importBusy||parameterBusy||runActive)return;
    setAssistantOpenSignal(n=>n+1);
    if(next.datasetId!==datasetId)onSelectDataset(next.datasetId,'result',workbookPlanId(next));
    else{manualRun.current=true;setRun(next);setStage('A5');}
   }}
   planLabel={run?.result?workbookPlanLabel(run):undefined} onSelectPlan={()=>navigate(detail?'workflow':'import')}
   onRun={next=>{beforeAssistantResult.current?.(next);receiveResultRun(next);}}/>
  <IssueReport api={api} context={{page:pageLabels[page],datasetId:detail?.id,...(run?.result?{runId:run.id,planLabel:workbookPlanLabel(run)}:{}),
   businessDate:workbookDate(current,run?.result?.dayZero)}} onView={id=>{setSelectedIssue(id);navigate('issues');}}/>
 </section>;
}
export function WorkbookResult({run,canWrite,canExport,api,perform,onRun,onLocate,onDraft,beforeAssistantResult}:any){const p=run.result;try{workbookView(run);}catch(e){return <p role="alert">{String(e)}</p>;}return <div className="panel workbook-result-panel">{['queued','running','cancelling'].includes(run.status)&&<button disabled={!canWrite||run.status==='cancelling'} onClick={()=>perform(async()=>{await api('/workbooks/runs/'+run.id+'/cancel',{});onRun(await api(workbenchRunPath(run.id)));})}>{run.status==='cancelling'?'正在取消，等待实际释放':'取消本次运行'}</button>}{!p&&<><h2>冻结运行 · v{run.version} · {workbookRunLabel(run.status)}</h2><p>运行 {run.id} · {run.failure||'尚无结果'}</p></>}{p&&<><WorkbookResultSummary key={run.id} run={run} onLocate={onLocate} actions={<PlanExport run={run} api={api} canExport={canExport}/>} sourceLink={canExport&&<a href={appPath('/api/workbooks/datasets/'+encodeURIComponent(run.datasetId)+'/source?version='+run.version)}>下载冻结版本导入原件</a>}/><WorkbookRunView run={run} api={api} canExport={canExport} canWrite={canWrite} onDraft={onDraft} onRun={onRun} beforeAssistantResult={beforeAssistantResult}/></>}</div>;}
