import {AiCollaboration} from './AiCollaboration';
import {ScheduleAnalysis} from './ScheduleAnalysis';
import {DailyWorkspace} from './DailyWorkspace';
import {WorkflowTaskList} from './WorkflowTaskList';
import {UrgentFlowStep} from './UrgentFlowStep';
import {workflowSourceKey,workflowContextKey} from './lib/workflow-task-selection.mjs';
import {SolverChoice,SolverRunSource,type SolverSelection} from './SolverChoice';
import {SolverComparison} from './solver-choice/SolverComparison';
import {UrgentOrders} from './UrgentOrders';
import {ScenarioCompare} from './ScenarioCompare';
import {UrgentParameterEntry,type UrgentDraftGuard} from './UrgentWorkspaceControls';
import {MpsReport} from './MpsReport';
import {SimulatorView} from './simulator/SimulatorView';
import {appPath} from './app-path';
import type {PreviewMemory} from './WorkbookPreview';
import {WorkbookImportCards} from './WorkbookImportCards';
import {WorkbookRunView} from './WorkbookRunView';
import {WorkbookResultSummary} from './WorkbookResultSummary';
import {WorkbookChangeHistory} from './WorkbookChangeHistory';
import {IssueReport} from './IssueReport';
import {IssueTracker} from './IssueTracker';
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
import {workbookPlanId,workbookPlanLabel,workbookRunLabel} from './lib/workbook-run-status.mjs';
import {workbookDate,workbookDay} from './lib/workbook-dates';
type Api=(path:string,body?:object)=>Promise<any>;
type Props={api:Api;canWrite:boolean;canExport:boolean;reason:string;navigationHost?:HTMLElement|null};
const pages=[['import','数据导入'],['workflow','排程流程'],['urgent','插单'],['scenario','多方案试算比较'],['business','业务数据查询与维护'],['parameters','配置参数查询与维护'],['mps','生产主计划'],['result','排程结果'],['issues','问题跟踪'],['simulator','每日数据模拟器'],['collaboration','AI 协作工作台']] as const;
type Page=typeof pages[number][0];
const issueText=(i:any)=>i.code==='G01'?'缺少产线归属映射，请在“数据导入”中补充完整业务资料；仿真场景可采用演示产线与补充路线。':i.code==='G03'?'缺少投料、工装资源池或在制剩余映射，请在“数据导入”中补充对应业务资料。':i.message;
const WORKSPACE_DATASET_ID='18477fde-464f-4c26-a343-c107c8ba9202';
const STARTUP_DATASET_ID='APS-UAT04-HAM-MINUTE-202611-R1';
const STARTUP_RUN_ID='84cb5bd9-a1fd-47e6-82bf-964d29012a24';
const workbenchRunPath=(id:string)=>'/workbooks/runs/'+encodeURIComponent(id)+'?view=workbench&current=1';
export function InputData({api,canWrite,canExport,reason,navigationHost}:Props){
 const initial=useRef(readWorkbenchContext()).current;
 const [datasetId,setDatasetId]=useState(initial.datasetId||STARTUP_DATASET_ID);
 const manualRun=useRef(false);
 const [solverSelection,setSolverSelection]=useState<SolverSelection>({solver:'basic'}),[solverDetails,setSolverDetails]=useState<any>(),[copiedDemandIds,setCopiedDemandIds]=useState<string[]|undefined>(Array.isArray(initial.selectedDemandIds)?initial.selectedDemandIds:undefined),[copiedCurrentMinute,setCopiedCurrentMinute]=useState<number|undefined>();
 const [sets,setSets]=useState<any[]>([]),[schema,setSchema]=useState<any>(),[detail,setDetail]=useState<any>(),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[issues,setIssues]=useState<any[]>([]),[runs,setRuns]=useState<any[]>([]),[run,setRun]=useState<any>(),[start,setStart]=useState<number>(initial.start??1),[windowDays,setWindowDays]=useState<number>(initial.windowDays??14),[current,setCurrent]=useState<number>(initial.current??1),[demandId,setDemandId]=useState<string>(initial.demandId||''),[drafts,setDrafts]=useState<any[]>([]),[draftEdit,setDraftEdit]=useState<any>(),[stage,setStage]=useState(initial.stage||'A1'),[parameterScope,setParameterScope]=useState(initial.parameterScope||'dataset'),[parameterDay,setParameterDay]=useState(initial.start??1);
 const [page,setPage]=useState<Page>('workflow'),[ready,setReady]=useState<any>(),[importBusy,setImportBusy]=useState(false),[parameterBusy,setParameterBusy]=useState(false),[historyDetail,setHistoryDetail]=useState<any>(),[parameterLocator,setParameterLocator]=useState<{record:string;sequence:number}>(),[maintenance,setMaintenance]=useState<MaintenanceTarget>(),[businessOpened,setBusinessOpened]=useState(false),[parametersOpened,setParametersOpened]=useState(false);
 const [urgentGuard,setUrgentGuard]=useState<UrgentDraftGuard>(),[parameterUrgentGuard,setParameterUrgentGuard]=useState<UrgentDraftGuard>(),[pendingPage,setPendingPage]=useState<Page>();
 const [scenarioGuard,setScenarioGuard]=useState<UrgentDraftGuard>();
 const [selectedIssue,setSelectedIssue]=useState<string>();
 const [assistantOpenSignal,setAssistantOpenSignal]=useState(0);
 const beforeAssistantResult=useRef<((run:any)=>void)>();
 const navigationDirty=!!urgentGuard?.dirty||!!parameterUrgentGuard?.dirty||!!scenarioGuard?.dirty;
 function navigate(next:Page){if(next!==page&&navigationDirty){setPendingPage(next);return;}setPage(next);}
 useEffect(()=>{if(!navigationDirty)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[navigationDirty]);
 async function finishNavigation(save:boolean){try{for(const g of [urgentGuard,parameterUrgentGuard,scenarioGuard])if(g?.dirty){if(save)await g.save();else g.discard();}if(pendingPage)setPage(pendingPage);setPendingPage(undefined);}catch(e:any){setMessage(e.message);}}
 const [simulatorRunId,setSimulatorRunId]=useState(''),[simulatorSource,setSimulatorSource]=useState<any>();
 useEffect(()=>{if(page==='business')setBusinessOpened(true);if(page==='parameters')setParametersOpened(true);},[page,stage]);
 const loadGeneration=useRef(0),restoredRun=useRef(false),returnPage=useRef<Page>('business');
 const cardMemory=useRef<Record<string,any>>({}),previewMemory=useRef<Record<string,PreviewMemory>>({}),parameterMemory=useRef(new Map<string,any>()),maintenanceMemory=useRef(new Map<string,any>());
 const selection={currentDay:current,startDay:start,endDay:start+windowDays,...(copiedCurrentMinute!==undefined?{currentMinute:copiedCurrentMinute}:{}),...(copiedDemandIds?{demandIds:copiedDemandIds}:demandId?{demandIds:[demandId]}:{})};
 const checkKey=JSON.stringify({datasetId,version:detail?.version,parameterRevision:detail?.parameterRevision||0,parameterScope,selection,solverSelection}),writable=canWrite&&!busy&&!parameterBusy&&!importBusy;
 const [taskSource,setTaskSource]=useState<{key:string;fingerprint:string}>(),[confirmedTasks,setConfirmedTasks]=useState(''),[steps,setSteps]=useState<Record<number,boolean>>({1:true,2:true,3:true});
 const taskSourceKey=workflowSourceKey({datasetId,version:detail?.version,parameterRevision:detail?.parameterRevision||0,parameterScope,startDay:start});
 const taskContext=workflowContextKey({datasetId,version:detail?.version,parameterRevision:detail?.parameterRevision||0,parameterScope,selection});
 const contextRef=useRef(taskContext);contextRef.current=taskContext;
 const tasksConfirmed=taskSource?.key===taskSourceKey&&confirmedTasks===taskContext+':'+taskSource.fingerprint;
 const runActive=!!run&&['queued','running','cancelling'].includes(run.status);
 function clearTaskConfirmation(){setConfirmedTasks('');setMessage('');}
 function selectTasks(ids:string[]){setCopiedDemandIds(ids);setDemandId('');clearTaskConfirmation();setReady(undefined);}
 function confirmTasks(ids:string[],fingerprint:string){setCopiedDemandIds(ids);setDemandId('');setConfirmedTasks(workflowContextKey({datasetId,version:detail.version,parameterRevision:detail.parameterRevision||0,parameterScope,selection:{...selection,demandIds:ids}})+':'+fingerprint);setMessage('已确认 '+ids.length+' 笔本次需求，可选择策略并执行排程。');}
 function newTrial(){setSolverSelection({solver:'basic'});setSolverDetails(undefined);setCopiedDemandIds(undefined);setCopiedCurrentMinute(undefined);setDemandId('');clearTaskConfirmation();setReady(undefined);setIssues([]);setRun(undefined);setSteps({1:true,2:true,3:true});}
 async function executeSchedule(){
  if(!tasksConfirmed)throw Error('请先确认第一步的本次任务清单。');
  const key=taskContext,checked=await recheck();
  if(contextRef.current!==key)throw Error('本次任务或日期已变化，请重新确认后排程。');
  if(!checked.ready){setIssues(checked.issues||[]);setMessage('本次排程暂不能开始，请按下方原因处理后重新执行。');return;}
  const created=await api('/workbooks/datasets/'+datasetId+'/run',{version:detail.version,expectedParameterRevision:detail.parameterRevision||0,currentVersion:true,readinessToken:checked.token,parameterScope,selection,...solverSelection});
  setRun(created);setStage('A4');setSteps(v=>({...v,3:true}));setMessage('已开始排程，第三步将显示计算进度和结果。');await load();
 }
 useEffect(()=>{setReady(undefined);},[checkKey]);
 useEffect(()=>{try{sessionStorage.setItem('aps-workbench-context:r2',JSON.stringify({datasetId,stage,start,windowDays,current,demandId,selectedDemandIds:copiedDemandIds,parameterScope,runId:workbookPlanId(run)||undefined}));}catch{}},[datasetId,stage,start,windowDays,current,demandId,copiedDemandIds,parameterScope,run?.id]);
 async function load(){
  const generation=++loadGeneration.current;
  const available=await api('/workbooks/datasets');
  if(generation!==loadGeneration.current)return;
  const list=available.filter((d:any)=>d.id===datasetId);
  setSets(list);
  if(!list.length){
   setDetail(undefined);setRuns([]);
   const fallback=available.find((d:any)=>d.id===WORKSPACE_DATASET_ID)||available[0];
   if(fallback&&fallback.id!==datasetId)setDatasetId(fallback.id);
   return;
  }
  await Promise.all([api('/workbooks/datasets/'+datasetId).then(d=>{if(generation===loadGeneration.current)setDetail(d);}),
   api('/workbooks/datasets/'+datasetId+'/drafts').then(ds=>{if(generation===loadGeneration.current)setDrafts(ds);}),
   api('/workbooks/runs?summary=1&datasetId='+datasetId).then(rs=>{if(generation===loadGeneration.current)setRuns(rs);})]);
  if(generation!==loadGeneration.current||restoredRun.current||manualRun.current)return;
  const runId=initial.datasetId===datasetId&&initial.runId|| (datasetId===STARTUP_DATASET_ID?STARTUP_RUN_ID:undefined);
  if(!runId)return;
  restoredRun.current=true;
  try{
   const saved=await api(workbenchRunPath(runId));
   if(generation===loadGeneration.current&&!manualRun.current&&saved.datasetId===datasetId&&saved.result){
    workbookView(saved);setRun(saved);setPage(page=>page==='issues'||page==='collaboration'?page:'result');setStage('A5');
   }
  }catch{if(generation===loadGeneration.current)setMessage('冻结运行无法恢复，请在排程结果中重新选择。');}
 }
 useEffect(()=>{api('/workbooks/schema').then(setSchema).catch(e=>setMessage(e.message));},[]);
 useEffect(()=>{load().catch(e=>setMessage(e.message));},[datasetId]);
 useEffect(()=>{if(!run||!['queued','running','cancelling'].includes(run.status))return;let live=true;const timer=window.setTimeout(()=>api('/workbooks/runs/'+run.id).then(r=>{if(live)setRun(r);}).catch(e=>{if(live)setMessage(e.message);}),1000);return()=>{live=false;window.clearTimeout(timer);};},[run]);
 async function perform(fn:()=>Promise<void>){setBusy(true);setMessage('');try{await fn();}catch(e:any){setIssues(e.detail?.issues||[]);setMessage(e.message);}finally{setBusy(false);}}
 async function recheck(){setReady(undefined);setIssues([]);const r=await api('/workbooks/datasets/'+datasetId+'/readiness',{version:detail.version,expectedParameterRevision:detail.parameterRevision||0,parameterScope,selection,...solverSelection});setSolverDetails(r.solver);setReady({...r,key:checkKey});return r;}
 async function parameterSaved(saved?:any){clearTaskConfirmation();setReady(undefined);await load();setMessage(saved?.version?'配置已保存并记录修改日志；业务数据版本保持 v'+saved.version+'，请重新检查本次排程范围。':'配置作用范围已更新，请重新检查本次排程范围。');const p=saved?.parameter;if(p&&!p.candidate&&Number(p.from)<=parameterDay&&parameterDay<Number(p.to)){if(p.field==='计划起始日'){setStart(Number(p.value));setParameterDay(Number(p.value));}if(p.field==='窗口天数')setWindowDays(Number(p.value));}}
 function manage(target:Omit<MaintenanceTarget,'sequence'>,back:Page=page){returnPage.current=back;setPage('business');setMaintenance({...target,sequence:Date.now()});}
 function locate(i:any){i={...i,message:issueText(i)};if(['G01','G03'].includes(i.code)){navigate('import');setMessage(i.message);return;}if(i.sheet==='配置参数'){setPage('parameters');setParameterLocator({record:i.record||'',sequence:Date.now()});setMessage(i.message);return;}if(!schema?.tables[i.sheet]){setMessage(i.message+'；请更正原Excel后重传。');return;}manage({table:i.sheet,key:i.record||undefined,row:i.row||undefined,field:i.field});setMessage(i.message);}
 function previewMaintenance(target:any){if(target.entryId!=='existing-workbook-process-route'||target.table!=='工艺路线'||target.datasetId!==datasetId){setMessage('维护入口或数据集未核实，请更正原Excel后重传。');return;}manage({table:target.table,exactField:target.exactKeyFilter?.field,exactValue:target.exactKeyFilter?.value},'import');}
 async function download(url:string,filename:string){const a=document.createElement('a');a.href=appPath('/api'+url);a.download=filename;document.body.appendChild(a);a.click();a.remove();}
 const planId=workbookPlanId(run);
 const receiveResultRun=(r:any)=>{
  setRun(r);
  if(r.assistantAppliedAt)setRuns(rs=>[r,...rs.filter(old=>workbookPlanId(old)!==workbookPlanId(r))]);
  void load().catch(error=>setMessage(error.message));
 };
 const runPicker=<label className="workbook-run-picker"><select aria-label="重开冻结运行" title="选择已保存的排程版本" value={planId} onChange={e=>{
  if(navigationDirty){setMessage('请先保存或放弃当前编辑，再切换冻结运行');return;}
  const id=e.target.value;if(!id)return;
  manualRun.current=true;
  void perform(async()=>{setRun(await api(workbenchRunPath(id)));if(page!=='urgent'&&page!=='scenario')setPage('result');setStage('A5');setSteps(v=>({...v,3:true}));});
 }}><option value="">选择运行</option>{runs.map(r=><option key={workbookPlanId(r)} value={workbookPlanId(r)}>{workbookPlanLabel(r)} · {r.assistantPlanCreatedAt??r.createdAt} · {workbookRunLabel(r.status)}</option>)}</select></label>;
 const navigation=<div className="workbook-page-toolbar"><nav className="workbook-feature-nav" aria-label="工作台功能页面">{pages.map(([id,label])=><button key={id} disabled={id!=='import'&&id!=='workflow'&&id!=='urgent'&&id!=='scenario'&&id!=='simulator'&&id!=='issues'&&id!=='collaboration'&&(id==='result'?!run:!detail)} aria-current={page===id?'page':undefined} onClick={()=>{if(id==='issues'&&page==='issues')setSelectedIssue(undefined);navigate(id);}}>{label}</button>)}</nav>{(page==='workflow'||page==='urgent'||page==='scenario'||page==='result')&&detail&&runPicker}{(page==='result'||page==='workflow')&&run?.result&&<WorkbookChangeHistory key={planId} runId={run.id} label={workbookPlanLabel(run)} api={api}/>}</div>;
 const renderResult=()=>run?<WorkbookResult run={run} runs={runs} beforeAssistantResult={beforeAssistantResult} onCopy={()=>{const c=run.solverConditions?.request;setSolverSelection(c?{solver:c.requested,...(c.maxSeconds!==undefined?{solverMaxSeconds:c.maxSeconds}:{})}:{solver:'basic'});setCopiedDemandIds(run.selection.demandIds);setCopiedCurrentMinute(run.selection.currentMinute);setStart(run.selection.startDay);setCurrent(run.selection.currentDay);setWindowDays(run.selection.endDay-run.selection.startDay);setDemandId(run.selection.demandIds?.length===1?run.selection.demandIds[0]:'');setReady(undefined);setRun(undefined);setStage('A3');clearTaskConfirmation();setSteps({1:true,2:true,3:true});setPage('workflow');setMessage('已复制为新试算；采用当前业务版本，须重新检查依赖、参数与求解条件。');}} canWrite={writable} canExport={canExport} api={api} perform={perform} onRun={receiveResultRun} onLocate={locate} onDraft={(s:any)=>perform(async()=>{await api('/workbooks/datasets/'+datasetId+'/draft',{expectedVersion:detail.version,sourceRun:run.id,suggestionId:s.id,currentDay:current});await load();setPage('business');setMessage('已复制为模拟补单草稿，尚未纳入试算。');})} onExport={()=>download('/workbooks/runs/'+run.id+'/export','冻结排程结果.csv')}/>:<p>尚无排程结果。完成前两步后，进度和结果会显示在这里；也可以在抬头选择已保存的运行。</p>;
 return <section className="input-workspace" aria-label="排程工作台" data-page={page}>
  {navigationHost?createPortal(navigation,navigationHost):navigation}
  {page==='collaboration'&&<AiCollaboration api={api} run={run} runs={runs} onOpenAssistant={()=>setAssistantOpenSignal(n=>n+1)} onOpenRun={id=>void perform(async()=>{if(navigationDirty)throw Error('请先保存或放弃当前编辑。');manualRun.current=true;setRun(await api(workbenchRunPath(id)));})}/>}
  {datasetId!==STARTUP_DATASET_ID&&<div hidden={page==='issues'}><DailyWorkspace api={api} datasetId={datasetId} canWrite={writable} run={run} onRun={setRun} onRefresh={async()=>{setReady(undefined);await load();}} onModule={navigate} onDate={day=>{setCurrent(day);setStart(day);setCopiedDemandIds(undefined);setCopiedCurrentMinute(undefined);setDemandId('');setReady(undefined);clearTaskConfirmation();}}/></div>}
  {page==='result'&&renderResult()}
  {page==='issues'&&<IssueTracker api={api} selected={selectedIssue} onSelect={setSelectedIssue}/>}
  {pendingPage&&<div className="urgent-backdrop"><section className="urgent-dialog" role="dialog" aria-modal="true" aria-label="未提交编辑"><h3>当前编辑尚未保存</h3><p>保存或明确放弃后再切换；已接纳批次、保存的情景与历史结果保留。</p><button disabled={busy} onClick={()=>perform(()=>finishNavigation(true))}>保存编辑后切换</button><button disabled={busy} onClick={()=>perform(()=>finishNavigation(false))}>放弃本次编辑后切换</button><button onClick={()=>setPendingPage(undefined)}>继续编辑</button></section></div>}
  {page==='mps'&&detail&&<MpsReport key={detail.version+':'+(run?.id||'input')} api={api} context={{datasetId,version:detail.version,...(run?{runId:run.id}:{})}} canExport={canExport} onClose={()=>setPage('workflow')}/>}
  {(busy||message)&&<p role="status" aria-live="polite">{busy?'正在处理…':message}</p>}
  {issues.length>0&&<details className="input-errors"><summary>问题定位（{issues.length}）</summary>{issues.slice(0,60).map((i,n)=><button key={n} onClick={()=>locate(i)}>{i.sheet} {i.cell||i.field} · {issueText(i)}</button>)}</details>}
  {detail&&(businessOpened||page==='business')&&<div hidden={page!=='business'}><QueryReports renderCapacityParameters={identity=><ParameterPanel key={identity.fingerprint} collection="capacity" readIdentity={identity.runId?identity:undefined} api={api} datasetId={identity.datasetId} version={identity.version} parameterRevision={detail.parameterRevision||0} canWrite={writable&&!identity.runId} canExport={canExport&&!identity.runId} memory={parameterMemory.current} scope={identity.runId?(identity as any).scope||'dataset':parameterScope} day={parameterDay} onDay={identity.runId?undefined:day=>{setParameterDay(day);setReady(undefined);}} onScope={scope=>{setParameterScope(scope);clearTaskConfirmation();setReady(undefined);}} onBusy={setParameterBusy} onRefresh={async()=>{setReady(undefined);await load();}} onSaved={parameterSaved} onImport={identity.runId?undefined:()=>navigate('import')}/>} api={api} refreshKey={detail.parameterRevision||0} context={{datasetId,version:detail.version}} canExport={canExport} onRefresh={()=>perform(load)} onClose={()=>setPage('workflow')} onManageData={report=>manage({table:({bom:'物料主数据',demand:'每日需求',inventory:'期初库存',capacity:'设备与工装',replenishment:'既有采购在途'} as Record<string,string>)[report]||'每日需求'},'business')} maintenanceTables={Object.entries<any>(schema?.tables||{}).filter(([name,s])=>s.kind==='输入'&&name!=='配置参数').map(([name])=>name)} onMaintenance={canWrite?t=>t.table==='配置参数'?locate({sheet:t.table,record:t.key,message:'已定位同源配置参数。'}):manage(t,'business'):undefined}/></div>}
  {page==='simulator'&&<>
   <section className="panel"><h2>冻结来源副本</h2><p>显式选择已保存运行，仅复制该运行冻结的业务数据、参数和计划。当前工作台数据保持独立。真实来源转换尚未完成；此副本不能作为下方的独立场景脚本导入。</p>
    <label>来源运行<select value={simulatorRunId} disabled={busy} onChange={e=>{setSimulatorRunId(e.target.value);setSimulatorSource(undefined);}}><option value="">请选择冻结运行</option>{runs.map(r=><option key={r.id} value={r.id}>v{r.version} · {r.createdAt} · {workbookRunLabel(r.status)}</option>)}</select></label>
    <button disabled={busy||!simulatorRunId} onClick={()=>perform(async()=>{const selected=runs.find(r=>r.id===simulatorRunId);if(!selected?.inputHash)throw Error('所选运行缺少冻结输入身份，不能复制。');setSimulatorSource(undefined);setSimulatorSource(await api('/workbooks/simulator/source-copy/'+encodeURIComponent(selected.id)+'?inputHash='+encodeURIComponent(selected.inputHash)));})}>读取冻结副本</button>
    {simulatorSource&&<><p>冻结运行 {simulatorSource.run.id} · 数据版本 v{simulatorSource.run.version} · 输入指纹 {simulatorSource.run.inputHash} · 尚未转换为模拟场景</p>
     <details><summary>来源身份与待补字段</summary><pre>{JSON.stringify({run:simulatorSource.run,gaps:simulatorSource.gaps,parameterSources:simulatorSource.input.parameterSources,parameterPrecedence:simulatorSource.input.parameterPrecedence},null,2)}</pre></details>
     <button disabled={!canExport||busy} onClick={()=>download('/workbooks/simulator/source-copy/'+encodeURIComponent(simulatorSource.run.id)+'/export?inputHash='+encodeURIComponent(simulatorSource.run.inputHash),'simulator-frozen-source.json')}>导出冻结来源副本</button></>}
   </section>
   <SimulatorView api={api} canWrite={writable} canExport={canExport}/>
  </>}
  {maintenance&&detail&&schema&&<WorkbookDataMaintenance api={api} datasetId={datasetId} version={detail.version} schema={schema} canWrite={writable} target={maintenance} memory={maintenanceMemory.current} onRefresh={async()=>{setReady(undefined);await load();}} onClose={()=>{setMaintenance(undefined);setPage(returnPage.current);}} onSaved={async r=>{setReady(undefined);await load();setMessage('已保存数据集 v'+r.version+'；业务查询已更新，请重新检查本次排程范围。');}}/>}
  {page==='import'&&<><WorkbookImportCards cardMemory={cardMemory} previewMemory={previewMemory} download={download} onMaintenance={previewMaintenance} api={api} sets={sets} datasetId={datasetId} version={detail?.version} canWrite={writable} canExport={canExport} reason={reason} onBusy={setImportBusy} onCommitted={async()=>{clearTaskConfirmation();setReady(undefined);await load();}}/>{detail&&<section className="panel"><details><summary>演示产线与补充路线（可选，仅仿真）</summary><p>采用后保存一个新的数据版本，再检查本次范围。</p><button disabled={!writable} onClick={()=>perform(async()=>{const mapping=await api('/workbooks/simulation');await api('/workbooks/datasets/'+datasetId+'/mapping',{expectedVersion:detail.version,mapping});await load();setMessage('已采用仿真产线和补充映射，请重新检查本次范围。');})}>采用演示产线与补充路线</button><span> {detail.mappingVersion||'尚未选定映射'}</span></details></section>}<button onClick={()=>navigate('workflow')}>进入排程流程</button></>}
  {(page==='workflow'||page==='import')&&<div className="panel workbook-source-panel"><div className="input-actions"><div className="workbook-dataset"><span>当前业务数据集</span><strong>{sets[0]?`${sets[0].name} · v${sets[0].version}`:'肉食品数据集尚未导入'}</strong></div>{detail&&<><b>v{detail.version} · {detail.readiness.ready?'全库检查未见阻断；本次仍须检查':'资料已保存；请按本次范围检查'}</b><button disabled={!canExport} onClick={()=>download('/workbooks/datasets/'+datasetId+'/source','导入原件.xlsx')}>下载导入原件</button></>}</div>
   {detail&&<><details className="workbook-source-details"><summary>文件来源与版本历史</summary><p>业务文件 {detail.fileHash}；参数来源 {(detail.parameterSources||[]).map((p:any)=>p.fileHash+' / '+p.mode).join('；')||'随数据集版本'}；在线修改 {detail.overlay?.length||0} 条。</p><div className="input-actions">{(detail.versions||[]).map((v:number)=><button key={v} onClick={()=>perform(async()=>setHistoryDetail(await api('/workbooks/datasets/'+datasetId+'?version='+v)))}>查看 v{v}</button>)}</div>{historyDetail&&<p>v{historyDetail.version} · {historyDetail.name} · 导入时间 {historyDetail.createdAt||'未记录'}。{canExport&&<a href={appPath('/api/workbooks/datasets/'+datasetId+'/source?version='+historyDetail.version)}>下载此版本原件</a>}</p>}</details></>}
  </div>}
  {detail?<div hidden={page!=='urgent'}><UrgentOrders api={api} datasetId={datasetId} run={run} version={detail.version} parameterRevision={detail.parameterRevision||0} active={page==='urgent'} onGuard={setUrgentGuard} onParameters={()=>navigate('parameters')} onWorkflow={()=>navigate('workflow')} canWrite={writable} canExport={canExport} onRun={r=>{setRun(r);setStage('A4');}} onRefresh={load}/></div>:page==='urgent'&&<section className="panel"><h2>插单</h2><p>请选择已保存的生产计划。当前数据尚未就绪，提交、生效、排程及采用均不可用。</p></section>}
  <div hidden={page!=='scenario'}><ScenarioCompare api={api} datasetId={datasetId} run={run} canWrite={writable} canExport={canExport} active={page==='scenario'} onGuard={setScenarioGuard}/></div>
  {detail&&(parametersOpened||page==='parameters')&&<div hidden={page!=='parameters'}><UrgentParameterEntry api={api} datasetId={datasetId} canWrite={writable} active={page==='parameters'} onGuard={setParameterUrgentGuard}/></div>}
  {detail&&(parametersOpened||page==='parameters')&&<div hidden={page!=='parameters'} className="workbook-parameter-page"><ParameterPanel onImport={()=>navigate('import')} key={datasetId} memory={parameterMemory.current} onBusy={setParameterBusy} locator={parameterLocator} api={api} datasetId={datasetId} version={detail.version} parameterRevision={detail.parameterRevision||0} canWrite={writable} canExport={canExport} scope={parameterScope} day={parameterDay} onRefresh={async()=>{setReady(undefined);await load();}} onDay={day=>{setParameterDay(day);setReady(undefined);}} onScope={scope=>{setParameterScope(scope);clearTaskConfirmation();setReady(undefined);}} onSaved={parameterSaved}/></div>}
  {page==='workflow'&&<div className="workbook-workflow urgent-flow" aria-label="三步排程流程">
   <UrgentFlowStep number={1} title="确认本次任务清单" open={steps[1]} onToggle={()=>setSteps(v=>({...v,1:!v[1]}))}>
    {detail?<WorkflowTaskList api={api} datasetId={datasetId} version={detail.version} parameterRevision={detail.parameterRevision||0} scope={parameterScope} selection={selection} disabled={!writable||runActive} confirmed={!!tasksConfirmed} onSelection={selectTasks} onSource={setTaskSource} onConfirm={confirmTasks} onRefresh={()=>perform(load)} onImport={()=>navigate('import')} onMaintain={()=>manage({table:'每日需求'},'workflow')}/>:<><p>尚无导入数据，请先在“数据导入”页签确认需求文件。</p><button onClick={()=>navigate('import')}>前往数据导入</button></>}
   </UrgentFlowStep>
   <UrgentFlowStep number={2} title="选择策略并执行排程" open={steps[2]} onToggle={()=>setSteps(v=>({...v,2:!v[2]}))}>
    {detail?<div className="panel workbook-range-panel"><p>本次排程：{workbookDate(start)} 至 {workbookDate(start+windowDays-1)}（含）。采用已保存的配置和当前确认需求执行排程。</p>
   {ready&&<details><summary>全库完整性与依赖检查</summary><p>范围外问题仍需补齐；本次排程以所选范围及关联依赖的检查结果为准。</p>{ready.completenessIssues?.map((i:any,n:number)=><button className="input-problem" key={n} onClick={()=>locate(i)}>{i.code} · {issueText(i)} · {i.record}</button>)}<p>关联物料、BOM、库存、采购与有限资源均使用本次范围的依赖检查结果。</p></details>}
   {(ready?.issues||detail.readiness.issues).map((i:any,n:number)=><button className="input-problem" key={n} onClick={()=>locate(i)}>{i.code} · {issueText(i)} · {i.record}</button>)}
   <div className="workbook-range-fields"><label>模拟当前日期<input type="date" disabled={!writable||runActive} min={workbookDate(0)} max={workbookDate(start)} value={workbookDate(current)} onChange={e=>{const day=workbookDay(e.target.value);if(day!==null){setCopiedCurrentMinute(undefined);setCurrent(day);clearTaskConfirmation();}}}/></label><label>排程开始日期<input type="date" disabled={!writable||runActive} min={workbookDate(current)} max={workbookDate(44-Math.max(1,windowDays))} value={workbookDate(start)} onChange={e=>{const day=workbookDay(e.target.value);if(day!==null){setStart(day);setParameterDay(day);clearTaskConfirmation();}}}/></label><label>本次窗口天数<input aria-label="本次窗口天数" disabled={!writable||runActive} type="number" min={1} max={44} value={windowDays} onChange={e=>{setWindowDays(Number(e.target.value));clearTaskConfirmation();}}/></label></div>
   {copiedCurrentMinute!==undefined&&<p>复制的观察时点：第 {Math.floor(copiedCurrentMinute/1440)} 天 {String(Math.floor(copiedCurrentMinute%1440/60)).padStart(2,'0')}:{String(copiedCurrentMinute%60).padStart(2,'0')}；修改模拟当前日期可重新选择观察日。</p>}
   <SolverChoice value={solverSelection} onChange={setSolverSelection} budget={solverDetails?.budget} availability={solverDetails?.availability} disabled={!writable||runActive}/>
   <button disabled={!writable||runActive} onClick={newTrial}>新建本次排程</button>
   <div className="workbook-range-actions"><button disabled={busy||runActive||!tasksConfirmed} onClick={()=>perform(async()=>{await recheck();setMessage('本次范围检查完成；摘要已绑定当前版本和参数有效日。');})}>检查本次任务数据</button><p className="workbook-readiness" role="status">{!ready?'尚未检查或旧检查已过期':ready.ready?'本次范围就绪':'本次范围阻塞，请按问题定位修正'}</p>{ready&&<details><summary>本次检查摘要</summary><p>数据版本 v{detail.version} · 配置修订 {detail.parameterRevision||0} · 需求 {selection.demandIds?.length||0} 笔 · {ready.ready?'本次检查通过':'存在待处理问题'}</p></details>}</div>
   <div className="workbook-run-action"><button className="primary" disabled={!writable||runActive||!tasksConfirmed} onClick={()=>perform(executeSchedule)}>执行排程</button><p role="status">{runActive?'正在计算，请在第三步查看进度。':!canWrite?'当前角色只读':!tasksConfirmed?'请先确认第一步的本次任务清单。':'已确认任务；执行时自动检查数据，通过后开始排程。'}</p></div>
  </div>:<p>导入需求后，在这里选择日期范围和排程策略。</p>}
   </UrgentFlowStep>
   <UrgentFlowStep number={3} title="排程结果" open={steps[3]} onToggle={()=>setSteps(v=>({...v,3:!v[3]}))}>
    {renderResult()}
   </UrgentFlowStep>
  </div>}
  {detail&&page==='business'&&drafts.length>0&&<details><summary>模拟补单草稿（{drafts.length}）</summary><WorkbookDrafts drafts={drafts} draftEdit={draftEdit} canWrite={writable} datasetId={datasetId} version={detail.version} currentDay={current} api={api} perform={perform} onEdit={setDraftEdit} onSaved={load}/></details>}
  <ScheduleAnalysis key={planId} openSignal={assistantOpenSignal} api={api} run={run?.result?run:undefined} planId={planId}
   pageLabel={pages.find(([id])=>id===page)?.[1]||page} planLabel={run?.result?workbookPlanLabel(run):undefined}
   onSelectPlan={()=>navigate(detail?'workflow':'import')} onRun={next=>{beforeAssistantResult.current?.(next);receiveResultRun(next);}}/>
  <IssueReport api={api} context={{page:pages.find(([id])=>id===page)?.[1]||page,datasetId:detail?.id,
   ...(run?.datasetId===datasetId&&run?.result?{runId:run.id,planLabel:workbookPlanLabel(run)}:{}),
   businessDate:workbookDate(current,run?.datasetId===datasetId?run.result?.dayZero||detail?.dayZero:detail?.dayZero)}} onView={id=>{setSelectedIssue(id);navigate('issues');}}/>
 </section>;
}
export function WorkbookResult({run,runs=[],onCopy,canWrite,canExport,api,perform,onRun,onLocate,onDraft,onExport,beforeAssistantResult}:any){const p=run.result;try{workbookView(run);}catch(e){return <p role="alert">{String(e)}</p>;}return <div className="panel workbook-result-panel"><SolverRunSource solver={run.solver}/>{['queued','running','cancelling'].includes(run.status)&&<button disabled={!canWrite||run.status==='cancelling'} onClick={()=>perform(async()=>{await api('/workbooks/runs/'+run.id+'/cancel',{});onRun(await api('/workbooks/runs/'+run.id));})}>{run.status==='cancelling'?'正在取消，等待实际释放':'取消本次运行'}</button>}{onCopy&&<button disabled={!canWrite} onClick={onCopy}>复制为新试算</button>}{canExport&&run.solverConditions&&<a href={appPath('/api/workbooks/runs/'+encodeURIComponent(run.id)+'/solver-export')}>导出本次求解来源</a>}<SolverComparison key={run.id} run={run} runs={runs} api={api}/>{!p&&<><h2>冻结运行 · v{run.version} · {workbookRunLabel(run.status)}</h2><p>运行 {run.id} · {run.failure||'尚无结果'}</p></>}{p&&<><WorkbookResultSummary key={run.id} run={run} onLocate={onLocate} actions={<><button disabled={!canWrite} onClick={()=>perform(async()=>{await api('/workbooks/runs/'+run.id+'/verify',{});onRun(await api('/workbooks/runs/'+run.id));})}>按冻结输入独立检查</button><button disabled={!canExport} onClick={onExport}>导出本冻结运行</button></>} sourceLink={canExport&&<a href={appPath('/api/workbooks/datasets/'+encodeURIComponent(run.datasetId)+'/source?version='+run.version)}>下载冻结版本导入原件</a>}/><WorkbookRunView run={run} beforeAssistantResult={beforeAssistantResult} api={api} canExport={canExport} canWrite={canWrite} onDraft={onDraft} onRun={onRun}/></>}</div>;}
