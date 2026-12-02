import {useCallback,useEffect,useId,useRef,useState,type ClipboardEvent,type KeyboardEvent,type PointerEvent} from 'react';
import {createPortal} from 'react-dom';
import {appPath} from './app-path';
import {apiResponseMetadata,diagnosticError,sanitizeDiagnostic} from './lib/assistant-diagnostics.mjs';
import {assistantImageLimit,assistantImageTotalBytes,isAssistantImageType,encodeImage} from './lib/assistant-images';
import {requestsImmediatePlan} from './lib/assistant-plan-intent';
import {equipmentContextUrl,type QueryApi,type QueryIdentity} from './QueryReportsTypes';
import {AssistantContextPicker,type AssistantDataset} from './AssistantContextPicker';
import {AgentIcon,ScreenshotPreview} from './AssistantVisuals';
import './ScheduleAnalysis.css';
import type {RuleChange,RuleImpact,RuleLibraryReceipt} from './RuleChangeProposal';
import {AssistantReplyContent} from './AssistantReplyContent';
import type {PlanTrial} from './RulePlanTrial';

type Mode='consult'|'plan'|'rule';
type ReplyStats={durationMs?:number;elapsedMs?:number;creditsUsed?:number;executionMs?:number;totalTokens?:number;inputTokens?:number;outputTokens?:number;model?:string};
type Reply={state:string;summary:string;findings:string[];recommendations:string[];runId?:string;applied?:boolean;changedTasks?:number;
 ruleChanges?:RuleChange[];ruleImpacts?:RuleImpact[];ruleLibrary?:RuleLibraryReceipt;planTrial?:PlanTrial;
 executionPlan?:{priorityDemandIds:string[];keepDeliveryDemandIds:string[]};
 affectedDemands?:{id:string;beforeArrival:string|null;afterArrival:string|null;status:string;arrivalChanged:boolean;assignmentsChanged:boolean}[]};
type Turn={id:string;ruleReview?:{status:string;reviewer?:string};workspaceId?:string;mode:Mode|'apply'|'apply-plan'|'direct-plan';status:string;text:string;createdAt:string;updatedAt:string;sourceRunId?:string;proposalId?:string;confirmedAt?:string;allowMove?:boolean;targets?:string[];imageFiles?:string[];reply?:Reply;code?:string;deliveryId?:string;receipt?:string;
 dispatchInfo?:{httpStatus?:number;at:string;traceId?:string;durationMs?:number;failure?:'response'|'timeout'|'transport'};callbackInfo?:{event:string;at:string};recoveredAt?:string;replyStats?:ReplyStats;localExecution?:boolean;executionPhase?:string};
type WorkspaceOption={id:string;linked:boolean};
type Connection={available:boolean;code:string;message:string;runtime?:{mode:'prod'|'dev';deploymentGeneration?:number;appInstanceId?:string;serverTime:string};
 workspace?:{id:string};defaultWorkspace?:string;workspaces?:WorkspaceOption[]};
type RequestPhase='排程上下文'|'通道配置'|'成员与历史'|'结果连接'|'发送消息'|'打开排程';
type PageFailure={phase:RequestPhase;at:string;requestId?:string;httpStatus?:number;code?:string;reason?:string;traceId?:string};
type ApiCheck={phase:RequestPhase;at:string;durationMs:number;serverDurationMs?:number;httpStatus?:number;code?:string;traceId?:string};
type StreamTiming={openedAt?:string;receivedAt?:string;disconnectedAt?:string;reconnects:number};
type BrowserInfo={name:string;os:string;viewport:string;online:boolean;embedded:boolean;timeZone:string};
type WindowBounds={left:number;top:number;width:number;height:number};
type WindowAction='move'|'resize-top-left'|'resize-bottom-right';
type WindowGesture={action:WindowAction;pointerId:number;x:number;y:number;bounds:WindowBounds};
type DraftImage={id:string;file:File};
const windowMargin=8;
const minimumWidth=340;
const minimumHeight=360;
const arrowOffsets:Partial<Record<string,[number,number]>>={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};

function readBrowserInfo():BrowserInfo{
 const ua=navigator.userAgent, browsers=[
  ['Edge',/(?:EdgA?|EdgiOS)\/([\d.]+)/],['Firefox',/(?:Firefox|FxiOS)\/([\d.]+)/],
  ['Opera',/OPR\/([\d.]+)/],['Chrome',/(?:Chrome|CriOS)\/([\d.]+)/],
  ['Chromium',/Chromium\/([\d.]+)/],['Safari',/Version\/([\d.]+).*Safari\//]
 ] as const;
 const browser=browsers.find(([,pattern])=>pattern.test(ua));
 const os=/Android/.test(ua)?'Android':/iPhone|iPad|iPod/.test(ua)?'iOS':/Windows/.test(ua)?'Windows':/Mac OS X/.test(ua)?'macOS':/Linux/.test(ua)?'Linux':'系统未识别';
 return {name:browser?browser[0]+' '+ua.match(browser[1])?.[1]:'浏览器未识别',os,
  viewport:window.innerWidth+' × '+window.innerHeight,online:navigator.onLine,embedded:window.parent!==window,timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone};
}

function fitWindow(bounds:WindowBounds):WindowBounds{
 const {clientWidth,clientHeight}=document.documentElement;
 const width=Math.min(Math.max(minimumWidth,bounds.width),clientWidth-2*windowMargin);
 const height=Math.min(Math.max(minimumHeight,bounds.height),clientHeight-2*windowMargin);
 return {width,height,left:Math.max(windowMargin,Math.min(bounds.left,clientWidth-width-windowMargin)),
  top:Math.max(windowMargin,Math.min(bounds.top,clientHeight-height-windowMargin))};
}

function adjustWindow(bounds:WindowBounds,action:WindowAction,dx:number,dy:number):WindowBounds{
 const {left,top,width,height}=bounds;
 if(action==='move')return fitWindow({left:left+dx,top:top+dy,width,height});
 if(action==='resize-top-left'){
  const nextLeft=Math.max(windowMargin,Math.min(left+dx,left+width-minimumWidth));
  const nextTop=Math.max(windowMargin,Math.min(top+dy,top+height-minimumHeight));
  return fitWindow({left:nextLeft,top:nextTop,width:left+width-nextLeft,height:top+height-nextTop});
 }
 const {clientWidth,clientHeight}=document.documentElement;
 return fitWindow({left,top,width:Math.min(width+dx,clientWidth-left-windowMargin),
  height:Math.min(height+dy,clientHeight-top-windowMargin)});
}

const base='/workbooks/assistant';
const workspacePreference='aps-schedule-assistant-workspace';
function savedWorkspace(){
 try{return sessionStorage.getItem(workspacePreference)||'';}catch{return '';}
}
const modeLabels={consult:'排程咨询',plan:'调整计划',rule:'优化规则',apply:'确认更新规则库','apply-plan':'确认调整排程','direct-plan':'立即调整排程'};
const statusLabels:Record<string,string>={
 submitting:'正在发送给所选工作区',waiting:'等待工作区处理',calculating:'正在按已确认的方案试排并校验',
 unconfirmed:'提交回执暂未收到，仍可等待工作区回传',failed:'本次处理未完成',completed:'处理完成',
};
const errorLabels:Record<string,string>={
 WORKSPACE_HTTP_401:'工作区调用凭据已失效。',WORKSPACE_HTTP_403:'所选工作区拒绝了应用的调用。',WORKSPACE_HTTP_404:'应用未找到所选工作区的任务提交接口。',
 WORKSPACE_HTTP_409:'工作区暂时无法接收任务，请检查收件箱和空闲自动处理。',
 WORKSPACE_HTTP_429:'工作区队列较满或请求过于频繁，请稍后再发送。',
 WORKSPACE_HTTP_413:'图片超出工作区上传限制，请减少图片后重发。',
 WORKSPACE_REPLY_INCOMPLETE:'工作区已处理，完整答复尚未送达。可刷新对话核对原任务。',
 WORKSPACE_REPLY_INVALID:'工作区回信缺少可展示的业务结论。',WORKSPACE_FAILED:'APS-Test2 本次处理失败。',
 WORKSPACE_INTERRUPTED:'工作区任务中断。',WORKSPACE_CANCELLED:'工作区任务已取消。',
 ASSISTANT_APPROVAL_INVALID:'本次调整的确认已失效，请提交新的调整建议。',
 PLAN_EXECUTION_FAILED:'试排或复核失败，未取得可展示的结果。',
 PLAN_INTERRUPTED:'服务重启中断了本次试排。',
};
const examples={consult:'为什么这份计划还有需求未排入？',plan:'尽量多排几个需求，先分析有哪些调整办法，以及对已排任务的影响。',rule:'如何增加一条减少换型清洗的排程规则？'};
const inProgress=new Set(['submitting','waiting','calculating']);
const turnProgress:Record<string,number>={submitting:0,waiting:1,unconfirmed:1,calculating:2,completed:3,failed:3};
function mergeTurns(turns:Turn[],incoming:Turn[]){
 const byId=new Map(turns.map(turn=>[turn.id,turn]));
 for(const turn of incoming){
  const previous=byId.get(turn.id);
  if(!previous||previous.updatedAt<turn.updatedAt||
   previous.updatedAt===turn.updatedAt&&(turnProgress[previous.status]<turnProgress[turn.status]||
    previous.status===turn.status&&(!previous.deliveryId&&turn.deliveryId||previous.ruleReview?.status!==turn.ruleReview?.status||!previous.reply?.ruleLibrary&&turn.reply?.ruleLibrary)))byId.set(turn.id,turn);
 }
 if(byId.size===turns.length&&turns.every(turn=>byId.get(turn.id)===turn))return turns;
 return [...byId.values()].sort((a,b)=>a.createdAt.localeCompare(b.createdAt));
}

export function AssistantReplyStats({stats,localExecution}:{stats?:ReplyStats;localExecution?:boolean}){
 const seconds=(ms:number)=>(ms/1000).toLocaleString('zh-CN',{maximumFractionDigits:1})+' 秒';
 const count=(value:number)=>value.toLocaleString('zh-CN',{maximumSignificantDigits:21});
 const usage=stats?.creditsUsed!==undefined?'消耗 '+count(stats.creditsUsed)+' Credit':
  stats?.totalTokens!==undefined?'消耗 '+count(stats.totalTokens)+' Token':
  [stats?.inputTokens!==undefined?'输入 '+count(stats.inputTokens)+' Token':null,
   stats?.outputTokens!==undefined?'输出 '+count(stats.outputTokens)+' Token':null].filter(Boolean).join(' · ')||'Credit 和 Token 均未上报';
 return <p className="aps-ai-reply-stats" aria-label="本轮统计">
  {!localExecution&&stats?.durationMs!==undefined&&<span>思考时间 {seconds(stats.durationMs)}</span>}
  {!localExecution&&stats?.durationMs===undefined&&stats?.elapsedMs!==undefined&&<span>总用时 {seconds(stats.elapsedMs)}（含等待）</span>}
  {stats?.executionMs!==undefined&&<span>试排耗时 {seconds(stats.executionMs)}</span>}
  <span>{usage}</span>
 </p>;
}
const toolbarIcons={
 refresh:<path d="M20 7v5h-5M4 17v-5h5m-4.2-2A7.5 7.5 0 0 1 18 7.5l2 4.5M4 12l2 4.5A7.5 7.5 0 0 0 19.2 14"/>,
 diagnostics:<><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M6 12h3l2-4 2.5 8 2-4H18"/></>,
 minimize:<path d="M5 16h14"/>,
};
function ToolbarIcon({name}:{name:keyof typeof toolbarIcons}){
 return <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{toolbarIcons[name]}</svg>;
}
export function ScheduleAssistantDiagnostics({identity,pageLabel,planLabel,currentRunId,connection,historyCheck,stream,streamTiming,apiChecks=[],sessionId,turn,failure,onRefresh}: {
 identity:Partial<Pick<QueryIdentity,'version'|'runId'|'datasetId'|'inputHash'|'resultHash'>>;
 pageLabel?:string;planLabel?:string;currentRunId?:string;connection?:Connection;historyCheck:'pending'|'passed'|'failed';stream:string;streamTiming?:StreamTiming;apiChecks?:ApiCheck[];
 sessionId?:string;turn?:Turn;failure?:PageFailure;onRefresh:()=>void;
}){
 const runtime=connection?.runtime;
 const [browser,setBrowser]=useState<BrowserInfo>();
 useEffect(()=>{
  const sample=()=>setBrowser(readBrowserInfo());
  sample();
  const events=['online','offline','resize'];
  events.forEach(event=>window.addEventListener(event,sample));
  return()=>events.forEach(event=>window.removeEventListener(event,sample));
 },[]);
 const workerStatus=turn?.dispatchInfo?.httpStatus??turn?.code?.match(/^WORKSPACE_HTTP_(\d{3})$/)?.[1];
 const dispatchFailure=turn?.dispatchInfo?.failure;
 const workerMessage=dispatchFailure?{timeout:'请求超时',transport:'连接失败',response:'回执读取失败'}[dispatchFailure]:undefined;
 return <section className="aps-ai-diagnostics aps-ai-debug" aria-label="AI助手诊断">
  <h3>页面与排程</h3>
  <dl>
   <dt>当前页面</dt><dd>{pageLabel||'排程结果'}</dd>
   <dt>数据集 / 版本</dt><dd><code>{identity.datasetId||'—'}</code> · {identity.version===undefined?'—':'V'+identity.version}</dd>
   {planLabel&&planLabel!=='V'+identity.version&&<><dt>排程版本</dt><dd>{planLabel}</dd></>}
   <dt>冻结运行</dt><dd><code>{identity.runId||'—'}</code></dd>
   {currentRunId&&currentRunId!==identity.runId&&<><dt>页面当前运行</dt><dd><code>{currentRunId}</code></dd></>}
   {(identity.inputHash||identity.resultHash)&&<><dt>输入 / 结果指纹</dt><dd><code>{identity.inputHash?.slice(0,12)||'—'} / {identity.resultHash?.slice(0,12)||'—'}</code></dd></>}
   <dt>环境 / 代次</dt><dd>{runtime?(runtime.mode==='dev'?'开发预览':'正式应用'):'未取得'} · {runtime?.deploymentGeneration??'—'}{runtime?.appInstanceId&&<><br/><code>{runtime.appInstanceId}</code></>}</dd>
  </dl>
  <h3>浏览器与连接</h3>
  <dl>
   <dt>浏览器 / 系统</dt><dd>{browser?[browser.name,browser.os,browser.embedded?'内嵌页面':'独立页面'].join(' · '):'正在读取'}</dd>
   <dt>窗口 / 网络</dt><dd>{browser?browser.viewport+' px · 浏览器报告'+(browser.online?'在线':'离线'):'—'}</dd>
   {browser?.timeZone&&<><dt>浏览器时区</dt><dd>{browser.timeZone}</dd></>}
   <dt>结果连接</dt><dd>{stream}{streamTiming?.reconnects?' · 续连 '+streamTiming.reconnects+' 次':''}</dd>
   {streamTiming?.openedAt&&<><dt>连接时间 UTC</dt><dd>{streamTiming.openedAt}</dd></>}
   {streamTiming?.receivedAt&&<><dt>最近结果 UTC</dt><dd>{streamTiming.receivedAt}</dd></>}
   {streamTiming?.disconnectedAt&&<><dt>最近断开 UTC</dt><dd>{streamTiming.disconnectedAt}</dd></>}
  </dl>
  <h3>工作区与身份</h3>
  <dl>
   <dt>工作区</dt><dd>{connection?.workspace?.id||'—'}{connection?.workspace&&' · Agent Inbox'}</dd>
   {sessionId&&<><dt>排程对话编号</dt><dd><code>{sessionId.slice(9,21)}</code></dd></>}
   <dt>通道配置</dt><dd>{connection?(connection.available?'就绪':connection.message):stream==='连接失败'?'读取失败':'正在检查'}{connection&&' · '+connection.code}</dd>
   <dt>成员与历史</dt><dd>{{pending:'尚未读取',passed:'已通过',failed:'读取失败'}[historyCheck]}</dd>
   <dt>本轮 LLM 模型</dt><dd>{turn?.localExecution?'本地排程求解':turn?.replyStats?.model||(turn?'平台未提供':'尚无对话请求')}</dd>
   <dt>检查时间 UTC</dt><dd>{runtime?.serverTime||'—'}</dd>
  </dl>
  {failure&&<div className="aps-ai-debug-error">
   <h3>最近页面接口错误</h3>
   <p>{failure.phase}{failure.httpStatus!==undefined&&' · HTTP '+failure.httpStatus}{failure.code&&' · '+failure.code}{failure.reason&&' · '+failure.reason}</p>
   <p>{failure.at}{failure.traceId&&<> · 追踪号 {failure.traceId}</>}</p>
   {failure.requestId&&<p>请求编号 {failure.requestId}</p>}
  </div>}
  <h3>对话请求</h3>
  {turn?<dl>
   <dt>类型 / 状态</dt><dd>{modeLabels[turn.mode]} · {statusLabels[turn.status]||turn.status}{turn.code&&<><br/><code>{turn.code}</code></>}</dd>
   <dt>请求编号</dt><dd><code>{turn.id}</code></dd>
   {turn.sourceRunId&&turn.sourceRunId!==identity.runId&&<><dt>本轮排程</dt><dd><code>{turn.sourceRunId}</code></dd></>}
   <dt>请求时间 UTC</dt><dd>提交 {turn.createdAt}{turn.updatedAt!==turn.createdAt&&<><br/>更新 {turn.updatedAt}</>}</dd>
   <dt>工作区提交</dt><dd>{turn.localExecution?'应用按已确认的方案执行':workerStatus===undefined?'未取得 HTTP 状态':'HTTP '+workerStatus}{turn.dispatchInfo?.at&&' · '+turn.dispatchInfo.at}
    {turn.dispatchInfo?.durationMs!==undefined&&' · '+turn.dispatchInfo.durationMs+' ms'}{workerMessage&&' · '+workerMessage}
    {turn.dispatchInfo?.traceId&&<><br/><code>追踪号 {turn.dispatchInfo.traceId}</code></>}</dd>
   <dt>工作区任务</dt><dd>{turn.deliveryId?<code>{turn.deliveryId}</code>:'未取得任务编号'}</dd>
   <dt>签名回传</dt><dd>{turn.receipt?'已通过校验':'尚未收到'}{turn.callbackInfo&&<> · {turn.callbackInfo.event}<br/>{turn.callbackInfo.at}</>}</dd>
   {turn.recoveredAt&&<><dt>结果来源</dt><dd>已从工作区历史补回 · {turn.recoveredAt}</dd></>}
   {turn.replyStats&&<><dt>耗时与用量</dt><dd><AssistantReplyStats stats={turn.replyStats} localExecution={turn.localExecution}/></dd></>}
   {!turn.localExecution&&turn.replyStats?.durationMs!==undefined&&turn.replyStats.elapsedMs!==undefined&&
    <><dt>工作区总用时</dt><dd>{turn.replyStats.elapsedMs} ms（含等待）</dd></>}
  </dl>:<p>当前排程尚无对话请求。</p>}
  {!!apiChecks.length&&<details className="aps-ai-api-checks">
   <summary>最近应用接口（{apiChecks.length} 条）</summary>
   <ol>{apiChecks.map((check,i)=><li key={i}><strong>{check.phase}</strong> · {check.at}<br/>
    {check.httpStatus===undefined?(check.code?'未收到 HTTP 响应':'状态未记录'):'HTTP '+check.httpStatus}
    {' · 页面 '+check.durationMs+' ms'}{check.serverDurationMs!==undefined&&' / 服务端 '+check.serverDurationMs+' ms'}
    {check.code&&' · '+check.code}{check.traceId&&<><br/><code>追踪号 {check.traceId}</code></>}
   </li>)}</ol>
  </details>}
  <button type="button" onClick={onRefresh}>重新检查通道</button>
 </section>;
}
type SelectedRun={id:string;datasetId:string;version:number;inputHash:string;resultHash:string};
export function ScheduleAnalysis({api,run,planId,pageLabel,planLabel,onSelectPlan,onRun,onSelectContext,datasets=[],selectionDisabled=false,openSignal=0}:{api:QueryApi;datasets?:AssistantDataset[];selectionDisabled?:boolean;onSelectContext?:(run:any)=>void;run?:SelectedRun;planId:string;pageLabel:string;planLabel?:string;onSelectPlan:()=>void;onRun:(run:any)=>void;openSignal?:number}){
 const [contextRuns,setContextRuns]=useState<any[]>([]);
 const [opened,setOpened]=useState(false),[minimized,setMinimized]=useState(false);
 const [workspaceId,setWorkspaceId]=useState(savedWorkspace),[workspaces,setWorkspaces]=useState<WorkspaceOption[]>([]);
 const workspaceGeneration=useRef(0);
 const [bounds,setBounds]=useState<WindowBounds>(),[panel,setPanel]=useState<'chat'|'diagnostics'>('chat'),[connection,setConnection]=useState<Connection>();
 const [loadedContext,setLoadedContext]=useState<{path:string;identity?:QueryIdentity;failed?:boolean}>();
 const [turns,setTurns]=useState<Turn[]>([]),[mode,setMode]=useState<Mode>('consult'),[text,setText]=useState(''),[allowMove,setAllowMove]=useState(false);
 const [images,setImages]=useState<DraftImage[]>([]);
 const [rights,setRights]=useState({canPlan:false,canApply:false}),[stream,setStream]=useState('未连接');
 const [apiChecks,setApiChecks]=useState<ApiCheck[]>([]),[streamTiming,setStreamTiming]=useState<StreamTiming>({reconnects:0});
 const [error,setError]=useState<{message:string;phase?:RequestPhase}>();
 const [historyCheck,setHistoryCheck]=useState<'pending'|'passed'|'failed'>('pending');
 const [historyHead,setHistoryHead]=useState<{context:string;runId?:string;sessionId?:string}>();
 const [pageFailure,setPageFailure]=useState<PageFailure>(),[diagnosticTurnId,setDiagnosticTurnId]=useState<string>();
 const [busy,setBusy]=useState(false),[refresh,setRefresh]=useState(0);
 const dialogId=useId(),title=dialogId+'-title',composer=useRef<HTMLTextAreaElement>(null),historyBox=useRef<HTMLDivElement>(null),sending=useRef(false),alive=useRef(false);
 const windowRef=useRef<HTMLElement>(null),gesture=useRef<WindowGesture>(),diagnosticsButton=useRef<HTMLButtonElement>(null),restoreButton=useRef<HTMLButtonElement>(null);
 const refreshHistory=useRef<()=>void>();
 const directRequests=useRef(new Set<string>()),openedRuns=useRef(new Set<string>());
 const observedRuleUpdates=useRef(new Set<string>());
 useEffect(()=>{
  for(const turn of turns)if(turn.reply?.ruleLibrary&&!observedRuleUpdates.current.has(turn.id)){
   observedRuleUpdates.current.add(turn.id);
   window.dispatchEvent(new CustomEvent('aps-rules-knowledge-updated'));
  }
 },[turns]);
 const onSelectContextRef=useRef(onSelectContext);
 onSelectContextRef.current=onSelectContext;
 const onRunRef=useRef(onRun);
 onRunRef.current=onRun;
 useEffect(()=>{
  if(!opened||!onSelectContextRef.current)return;
  let live=true;
  api('/workbooks/runs?summary=1').then(items=>{if(live)setContextRuns(items);})
   .catch(e=>{if(live)showError(e,'打开排程');});
  return()=>{live=false;};
 },[opened,refresh,api]);
 const currentRunId=run?.id,inputHash=run?.inputHash,resultHash=run?.resultHash;
 const contextPath=run?equipmentContextUrl({datasetId:run.datasetId,version:run.version,runId:run.id}):undefined;
 const identity=loadedContext?.path===contextPath&&loadedContext?.identity?.inputHash===inputHash&&loadedContext?.identity?.resultHash===resultHash?loadedContext?.identity:undefined;
 const contextFailed=!!loadedContext?.failed&&loadedContext.path===contextPath;
 const contextReady=!!identity;
 const routeQuery=workspaceId?'workspaceId='+encodeURIComponent(workspaceId):'';
 const identityQuery=identity?'?identity='+encodeURIComponent(JSON.stringify(identity))+(routeQuery?'&'+routeQuery:''):undefined;
 const checkedApi=useCallback(async(phase:RequestPhase,path:string,body?:object)=>{
  const start=performance.now(),generation=workspaceGeneration.current;
  function remember({httpStatus,code,traceId,serverDurationMs}:Partial<ApiCheck>){
   if(!alive.current||generation!==workspaceGeneration.current)return;
   const next={phase,at:new Date().toISOString(),durationMs:Math.round(performance.now()-start),httpStatus,code,traceId,serverDurationMs};
   setApiChecks(items=>[next,...items].slice(0,8));
  }
  try{const result=await api(path,body);remember(apiResponseMetadata(result));return result;}
  catch(error){remember(diagnosticError(error));throw error;}
 },[api]);
 const showError=useCallback((e:unknown,phase:RequestPhase,requestId?:string)=>{
  const failure=e as {message?:string;detail?:{reason?:string}};
  const {code,httpStatus,traceId}=diagnosticError(e);
  const reason=code==='praetor_identity'?sanitizeDiagnostic({code:failure?.detail?.reason}).code:undefined;
  setError({message:failure?.message||'操作暂未完成。',phase});
  setPageFailure({phase,at:new Date().toISOString(),requestId,code,httpStatus,traceId,reason});
 },[]);
 useEffect(()=>{
  alive.current=true;return()=>{alive.current=false;};
 },[]);
 useEffect(()=>{
  if(!opened||!contextPath)return;
  let current=true;
  setLoadedContext(previous=>previous?.path===contextPath&&previous.failed?undefined:previous);
  checkedApi('排程上下文',contextPath).then(({identity:resolved})=>{
   if(!current)return;
   if(!resolved||resolved.runId!==currentRunId||resolved.inputHash!==inputHash||resolved.resultHash!==resultHash)
    throw Error('当前排程与读取的结果不一致，请刷新对话。');
   setLoadedContext({path:contextPath,identity:resolved});
  }).catch(e=>{if(current){setLoadedContext({path:contextPath,failed:true});showError(e,'排程上下文');}});
  return()=>{current=false;};
 },[opened,refresh,contextPath,currentRunId,inputHash,resultHash,checkedApi,showError]);
 useEffect(()=>{
  if(!opened)return;
  const query=identityQuery,generation=workspaceGeneration.current;
  let current=true,events:EventSource|undefined,phase:RequestPhase='通道配置',boundQuery=query,boundWorkspace=workspaceId;
  const live=()=>current&&workspaceGeneration.current===generation;
  async function readHistory(recover=false){
   if(!query||!boundQuery)return;
   const history=await checkedApi('成员与历史',base+'/history'+boundQuery+(recover?'&recover=1':''));
   if(!live())return;
   if(history.workspaceId&&boundWorkspace&&history.workspaceId!==boundWorkspace)throw Error('返回的历史与所选工作区不一致，请刷新对话。');
   setHistoryHead({context:query,runId:history.currentRunId,sessionId:history.sessionId});
   setError(previous=>previous?.phase==='成员与历史'?undefined:previous);
   for(const turn of history.turns as Turn[])if(['direct-plan','apply-plan'].includes(turn.mode)&&(inProgress.has(turn.status)||turn.status==='unconfirmed'))directRequests.current.add(turn.id);
   setHistoryCheck('passed');
   setTurns(items=>mergeTurns(items,history.turns));
   setRights({canPlan:history.canPlan,canApply:history.canApply});
   return history.turns as Turn[];
  }
  let historyRequest:Promise<Turn[]|undefined>|undefined;
  function syncHistory(){
   historyRequest??=readHistory(true).catch(e=>{
    if(live()){setHistoryCheck('failed');showError(e,'成员与历史');}
    return undefined;
   }).finally(()=>{historyRequest=undefined;});
  }
  const syncWhenVisible=()=>{if(document.visibilityState==='visible')refreshHistory.current?.();};
  setError(undefined);setConnection(undefined);setHistoryCheck('pending');setStream('正在连接');
  document.addEventListener('visibilitychange',syncWhenVisible);
  (async()=>{
   const status=await checkedApi('通道配置',base+'/status'+(routeQuery?'?'+routeQuery:'')) as Connection;
   if(!live())return;
   setWorkspaces(status.workspaces??(status.workspace?[{id:status.workspace.id,linked:true}]:[]));
   if(workspaceId&&status.workspaces&&!status.workspaces.some(item=>item.id===workspaceId&&item.linked)&&
    status.defaultWorkspace&&status.defaultWorkspace!==workspaceId){
    changeWorkspace('');
    return;
   }
   if(workspaceId&&status.workspace?.id&&status.workspace.id!==workspaceId)
    throw Error('返回的通道与所选工作区不一致，请刷新对话。');
   setConnection(status);
   if(!status.available){setStream('未启动');return;}
   if(!query){setStream('待选择排程');return;}
   boundWorkspace=status.workspace?.id||workspaceId;
   boundQuery=!workspaceId&&boundWorkspace?query+'&workspaceId='+encodeURIComponent(boundWorkspace):query;
   phase='成员与历史';
   const history=await readHistory();
   if(!live())return;
   phase='结果连接';
   events=new EventSource(appPath('/api'+base+'/events'+boundQuery));
   refreshHistory.current=syncHistory;
   let reconnecting=false;
   events.onopen=()=>{
    if(!live())return;
    setStream('已连接');
    const reopened=reconnecting,openedAt=new Date().toISOString();
    setStreamTiming(previous=>({...previous,openedAt,reconnects:previous.reconnects+(reopened?1:0)}));
    if(reconnecting)syncHistory();
    reconnecting=false;
   };
   events.onmessage=event=>{
    if(!live())return;
    let turn:Turn;
    try{turn=JSON.parse(event.data);}catch{syncHistory();return;}
    if(!turn?.id||turn.workspaceId&&status.workspace?.id&&turn.workspaceId!==status.workspace.id)return;
    const receivedAt=new Date().toISOString();
    setStreamTiming(previous=>({...previous,receivedAt}));
    if(['direct-plan','apply-plan'].includes(turn.mode)&&(inProgress.has(turn.status)||turn.status==='unconfirmed'))directRequests.current.add(turn.id);
    setTurns(items=>mergeTurns(items,[turn]));
   };
   events.onerror=()=>{
    if(!live())return;
    reconnecting=true;setStream('正在恢复结果连接');
    const disconnectedAt=new Date().toISOString();
    setStreamTiming(previous=>({...previous,disconnectedAt}));
   };
   if(history?.some(turn=>turn.deliveryId&&(turn.status==='waiting'||turn.status==='unconfirmed')))syncHistory();
  })().catch(e=>{if(live()){if(phase==='成员与历史')setHistoryCheck('failed');setStream('连接失败');showError(e,phase);}});
  return()=>{current=false;refreshHistory.current=undefined;events?.close();document.removeEventListener('visibilitychange',syncWhenVisible);};
 },[opened,refresh,checkedApi,identityQuery,routeQuery,workspaceId,showError]);
 const currentHead=historyHead?.context===identityQuery?historyHead:undefined;
 const appliedTurns=turns.filter(t=>directRequests.current.has(t.id)&&t.sourceRunId===currentRunId&&t.reply?.applied);
 const activeResultId=contextReady&&(appliedTurns[appliedTurns.length-1]?.reply?.runId||currentHead?.runId);
 const datasetId=identity?.datasetId,version=identity?.version;
 useEffect(()=>{
  if(!activeResultId||activeResultId===currentRunId||openedRuns.current.has(activeResultId))return;
  let current=true;
  checkedApi('打开排程','/workbooks/runs/'+encodeURIComponent(activeResultId)+'?view=workbench').then(run=>{
   if(!current)return;
   if(run.id!==activeResultId||run.datasetId!==datasetId||run.version!==version||
    run.assistantSourceRunId!==planId||!run.assistantAppliedAt||!run.result)
    throw Error('无法确认新排程的来源，请从排程结果中重新打开。');
   openedRuns.current.add(activeResultId);
   onRunRef.current(run);
  }).catch(error=>{if(current)showError(error,'打开排程');});
  return()=>{current=false;};
 },[checkedApi,activeResultId,currentRunId,datasetId,version,planId,showError]);
 useEffect(()=>{
  if(opened)(minimized?restoreButton.current:panel==='chat'?composer.current??windowRef.current:diagnosticsButton.current)?.focus({preventScroll:true});
 },[opened,minimized,panel,contextReady]);
 useEffect(()=>{
  const el=historyBox.current;if(el&&!minimized)el.scrollTop=el.scrollHeight;
 },[turns,opened,minimized,panel]);
 useEffect(()=>{
  if(!opened)return;
  const fit=()=>setBounds(current=>current&&fitWindow(current));
  const move=(event:globalThis.PointerEvent)=>{
   const current=gesture.current;
   if(!current||current.pointerId!==event.pointerId)return;
   setBounds(adjustWindow(current.bounds,current.action,event.clientX-current.x,event.clientY-current.y));
  };
  const end=(event:globalThis.PointerEvent)=>{
   if(gesture.current?.pointerId===event.pointerId)gesture.current=undefined;
  };
  const cancel=()=>{gesture.current=undefined;};
  window.addEventListener('resize',fit);
  window.addEventListener('pointermove',move);
  window.addEventListener('pointerup',end);
  window.addEventListener('pointercancel',end);
  window.addEventListener('blur',cancel);
  return()=>{
   window.removeEventListener('resize',fit);
   window.removeEventListener('pointermove',move);
   window.removeEventListener('pointerup',end);
   window.removeEventListener('pointercancel',end);
   window.removeEventListener('blur',cancel);
  };
 },[opened]);

 function showPanel(next:typeof panel,turnId?:string){
  if(next==='diagnostics')setDiagnosticTurnId(turnId);
  setPanel(next);
  setOpened(true);
  restoreWindow();
 }
 useEffect(()=>{if(openSignal>0)showPanel('chat');},[openSignal]);
 function restoreWindow(){
  if(minimized)refreshHistory.current?.();
  setMinimized(false);
 }
 function changeWorkspace(next:string){
  workspaceGeneration.current++;
  try{
   if(next)sessionStorage.setItem(workspacePreference,next);
   else sessionStorage.removeItem(workspacePreference);
  }catch{}
  refreshHistory.current=undefined;
  directRequests.current.clear();
  setWorkspaceId(next);
  setConnection(undefined);
  setTurns([]);
  setHistoryHead(undefined);
  setHistoryCheck('pending');
  setRights({canPlan:false,canApply:false});
  setApiChecks([]);
  setStreamTiming({reconnects:0});
  setError(undefined);
  setPageFailure(undefined);
  setDiagnosticTurnId(undefined);
  setStream('正在连接');
 }
 useEffect(()=>{const refresh=()=>setRefresh(value=>value+1);window.addEventListener('aps-permissions-updated',refresh);return()=>window.removeEventListener('aps-permissions-updated',refresh);},[]);
 const recheck=()=>setRefresh(value=>value+1);
 function minimizeWindow(){
  gesture.current=undefined;
  setMinimized(true);
 }
 function beginGesture(event:PointerEvent<HTMLElement>,action:WindowAction){
  if(event.button!==0||gesture.current||!windowRef.current)return;
  const current=windowRef.current.getBoundingClientRect();
  gesture.current={action,pointerId:event.pointerId,x:event.clientX,y:event.clientY,bounds:current};
  event.currentTarget.setPointerCapture(event.pointerId);
 }
 function adjustWithArrowKey(event:KeyboardEvent<HTMLElement>,action:WindowAction){
  const direction=arrowOffsets[event.key];
  if(!direction||!windowRef.current)return;
  event.preventDefault();
  const step=event.shiftKey?32:8;
  setBounds(adjustWindow(windowRef.current.getBoundingClientRect(),action,direction[0]*step,direction[1]*step));
 }

 const inCurrentRun=(turn:Turn)=>!turn.sourceRunId||turn.sourceRunId===currentRunId;
 const canConfirmRule=(turn:Turn)=>inCurrentRun(turn)||turn.mode==='rule'&&!!turn.reply?.planTrial&&turns.some(item=>item.proposalId===turn.id&&item.reply?.applied&&item.reply.runId===currentRunId);
 const active=turns.some(turn=>inCurrentRun(turn)&&inProgress.has(turn.status)),pending=busy||active||!contextReady||historyCheck!=='passed';
 const canSendContent=Boolean(text.trim())||images.length>0;
 function addImages(files:File[]){
  if(sending.current||!files.length)return;
  if(files.some(file=>!isAssistantImageType(file.type)||!file.size)){
   setError({message:'请粘贴 PNG、JPEG 或 WebP 图片。'});return;
  }
  const bytes=[...images.map(image=>image.file),...files].reduce((sum,file)=>sum+file.size,0);
  if(images.length+files.length>assistantImageLimit||bytes>assistantImageTotalBytes){
   setError({message:'每条消息最多添加 3 张图片，总大小不得超过 8 MB。'});return;
  }
  setImages([...images,...files.map(file=>({id:crypto.randomUUID(),file}))]);
  setError(undefined);
 }
 function pasteImages(event:ClipboardEvent<HTMLFormElement>){
  const clipboard=event.clipboardData;
  const files=Array.from(clipboard.files).filter(file=>file.type.startsWith('image/'));
  if(!files.length)for(const item of Array.from(clipboard.items)){
   if(item.kind!=='file'||!item.type.startsWith('image/'))continue;
   const file=item.getAsFile();
   if(file)files.push(file);
  }
  if(!files.length)return;
  if(!clipboard.getData('text/plain'))event.preventDefault();
  addImages(files);
 }
 async function send(proposal?:Turn,confirmationMode?:'apply'|'apply-plan'){
  if(!identity||sending.current||pending||!connection?.available||proposal&&!(confirmationMode==='apply-plan'||proposal.mode==='plan'?inCurrentRun(proposal):canConfirmRule(proposal))||(!proposal&&(!canSendContent||mode==='plan'&&!rights.canPlan)))return;
  sending.current=true;setBusy(true);setError(undefined);
  const entered=text.trim();
  let requestId:string|undefined;
  try{
   requestId=crypto.randomUUID();
   if(confirmationMode==='apply-plan'||proposal?.mode==='plan'||!proposal&&mode==='plan'&&requestsImmediatePlan(entered))directRequests.current.add(requestId);
   const attachments=proposal?[]:await Promise.all(images.map(image=>encodeImage(image.file)));
   const turn=await checkedApi('发送消息',base+'/turns',{id:requestId,identity,workspaceId:connection.workspace?.id||workspaceId||undefined,mode:proposal?(confirmationMode||(proposal.mode==='plan'?'apply-plan':'apply')):mode,
    ...(proposal?{proposalId:proposal.id}:{text:entered,allowMove:mode==='plan'&&allowMove,...(attachments.length?{images:attachments}:{})})}) as Turn;
   if(!alive.current)return;
   if(turn.mode==='direct-plan'||turn.mode==='apply-plan')directRequests.current.add(turn.id);
   setTurns(items=>mergeTurns(items,[turn]));
   if(!proposal&&turn.status!=='failed'){
    setText(value=>value.trim()===entered?'':value);
    setImages([]);
   }
  }catch(e){if(alive.current)showError(e,'发送消息',requestId);}
  finally{sending.current=false;if(alive.current)setBusy(false);}
 }
 async function openRun(runId:string){
  const generation=workspaceGeneration.current;
  try{
   const run=await checkedApi('打开排程','/workbooks/runs/'+encodeURIComponent(runId)+'?view=workbench');
   if(alive.current&&generation===workspaceGeneration.current)onRunRef.current(run);
  }catch(e){if(alive.current&&generation===workspaceGeneration.current)showError(e,'打开排程');}
 }
 const diagnosticTurn=turns.find(turn=>turn.id===diagnosticTurnId)??turns[turns.length-1];
 const sessionId=currentHead?.sessionId;
 if(typeof document==='undefined')return null;
 return createPortal(<>
   {opened&&<aside id={dialogId} ref={windowRef} className="aps-ai-window" hidden={minimized} tabIndex={-1} role="dialog" aria-modal="false" aria-labelledby={title}
    style={bounds?{...bounds,right:'auto',bottom:'auto'}:undefined}
    onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();minimizeWindow();}}}>
   <header onPointerDown={e=>{if(!(e.target as HTMLElement).closest('button,select,label'))beginGesture(e,'move');}}>
    <div className="aps-ai-window-title" tabIndex={0} role="group" aria-label="移动AI助手窗口，使用方向键" title="拖动标题移动窗口" onKeyDown={e=>adjustWithArrowKey(e,'move')}>
     <AgentIcon/><h2 id={title}>AI排程助手</h2>
    </div>
    <div className="aps-ai-window-actions">
     <button type="button" aria-label="刷新对话" title="刷新对话" onClick={recheck}><ToolbarIcon name="refresh"/></button>
     <button type="button" ref={diagnosticsButton} aria-label="诊断工具" title={panel==='chat'?'诊断工具':'返回对话'} aria-pressed={panel==='diagnostics'}
      onClick={()=>showPanel(panel==='chat'?'diagnostics':'chat')}><ToolbarIcon name="diagnostics"/></button>
     <button type="button" aria-label="最小化" title="最小化（Esc）" onClick={minimizeWindow}><ToolbarIcon name="minimize"/></button>
    </div>
    <AssistantContextPicker datasets={datasets} runs={contextRuns} run={run} planId={planId}
     workspaces={workspaces} workspaceId={workspaceId||connection?.workspace?.id||''}
     disabled={busy||active||selectionDisabled} onWorkspace={next=>{if(!sending.current)changeWorkspace(next);}}
     onRun={onSelectContext?async id=>{
      if(sending.current||busy||active||selectionDisabled)return;
      setBusy(true);
      try{
       const next=await checkedApi('打开排程','/workbooks/runs/'+encodeURIComponent(id)+'?view=workbench&current=1');
       if(!next?.result)throw Error('该排程尚无可用结果，请选择其他数据集或排程。');
       if(alive.current)onSelectContextRef.current?.(next);
      }catch(e){if(alive.current)showError(e,'打开排程');}
      finally{if(alive.current)setBusy(false);}
     }:undefined}/>

   </header>
   {panel==='diagnostics'?
    <ScheduleAssistantDiagnostics identity={identity??{...run,runId:currentRunId}} pageLabel={pageLabel} planLabel={planLabel} currentRunId={currentRunId} connection={connection}
     historyCheck={historyCheck} stream={stream} streamTiming={streamTiming} apiChecks={apiChecks}
     sessionId={sessionId} turn={diagnosticTurn} failure={pageFailure} onRefresh={recheck}/>:!run?<div className="aps-ai-thread"><div className="aps-ai-empty">
      <p>请先选择一个已保存的排程结果，再咨询或调整排程。</p>
      <button type="button" onClick={()=>{minimizeWindow();onSelectPlan();}}>去选择排程</button>
     </div></div>:!identity?<p className="aps-ai-notice" role={contextFailed?'alert':'status'}>{contextFailed?error?.message||'无法读取当前排程，请刷新对话。':'正在读取当前排程…'}</p>:<>
    {connection&&!connection.available&&<p role="status" className="aps-ai-notice">{connection.message}</p>}
    <div className="aps-ai-thread" ref={historyBox} aria-label="对话记录" role="log">
     {!turns.length&&<div className="aps-ai-empty"><h3>今天想处理什么排程问题？</h3>
      <button type="button" onClick={()=>{setText(examples[mode]);composer.current?.focus();}}>{examples[mode]}</button>
     </div>}
     {turns.map(turn=><article key={turn.id} className="aps-ai-turn">
      <p className="aps-ai-question">{turn.text}{!!turn.imageFiles?.length&&<small className="aps-ai-sent-images">已附 {turn.imageFiles.length} 张图片</small>}</p>
      <div className="aps-ai-answer"><div className="aps-ai-turn-type">{modeLabels[turn.mode]}</div>
       {turn.reply&&turn.executionPhase!=='preview'&&<AssistantReplyContent reply={turn.reply}
        receipt={turn.reply.ruleLibrary||turns.find(item=>item.proposalId===turn.id&&item.reply?.ruleLibrary)?.reply?.ruleLibrary}
        ruleAction={canConfirmRule(turn)&&turn.reply?.state==='proposal'&&turn.status==='completed'&&(
        turn.ruleReview?.status==='cancelled'?null
         :turn.ruleReview?.status==='approved'?null
         :turns.some(item=>item.proposalId===turn.id&&item.mode==='apply')?<span className="aps-ai-confirmed">{turns.some(item=>item.proposalId===turn.id&&item.reply?.ruleLibrary)?'已更新规则库':turns.some(item=>item.proposalId===turn.id&&(item.status==='failed'||item.reply?.state==='blocked'))?'未完成入库，请查看后续回执':'确认已记录，正在核对入库'}</span>
         :!turn.reply.ruleChanges?.length?<span className="aps-ai-confirmed">请先补充规则变更明细</span>
          :turn.reply.ruleChanges.some(change=>!change.examples?.length)?<span className="aps-ai-confirmed">请先补充每条规则的业务例子</span>
          :rights.canApply?<button type="button" className="aps-ai-confirm" disabled={pending} onClick={()=>void send(turn)}>更新规则库</button>
           :<><button type="button" className="aps-ai-confirm" disabled>更新规则库</button><p className="aps-ai-confirmed">由运营用户审核后统一处理。</p></>
       )}
        trialControls={{disabled:pending||!inCurrentRun(turn),canPlan:rights.canPlan,
         applied:turns.some(item=>item.proposalId===turn.id&&item.reply?.applied===true),
         applying:turns.some(item=>item.proposalId===turn.id&&['apply-plan','direct-plan'].includes(item.mode)&&inProgress.has(item.status)),
         onApply:()=>void send(turn,'apply-plan')}}/>}
       {turn.ruleReview&&['approved','cancelled'].includes(turn.ruleReview.status)&&<p className="aps-ai-confirmed" role="status">{turn.ruleReview.status==='approved'?'规则已完成修改，由 '+turn.ruleReview.reviewer+' 审核。':'该规则建议已由 '+turn.ruleReview.reviewer+' 取消，规则库未修改。'}</p>}
       {!!turn.reply?.affectedDemands?.length&&<details className="aps-ai-notes">
        <summary>查看受影响的其他已排需求（{turn.reply.affectedDemands.length} 笔）</summary>
        <ul>{turn.reply.affectedDemands.map(demand=><li key={demand.id}>{demand.id} · {
         demand.status==='unplanned'?'改为未排':demand.beforeArrival!==demand.afterArrival?
          '预计到货 '+(demand.beforeArrival||'未记录')+' → '+(demand.afterArrival||'未记录'):
          demand.arrivalChanged?'预计到货时间有变动':'仍在计划内'}
         {demand.assignmentsChanged&&' · 工序安排变动'}</li>)}</ul>
       </details>}
       {turn.status!=='completed'&&<p className={turn.status==='failed'?'aps-ai-alert':'aps-ai-turn-status'} role="status">
        {turn.executionPhase==='preview'?'正在实际试排并核对各等级影响…':errorLabels[turn.code||'']||(statusLabels[turn.status]||turn.status)}
       </p>}
       {(turn.status==='failed'||turn.status==='unconfirmed')&&<button type="button" className="aps-ai-view-diagnostics" onClick={()=>showPanel('diagnostics',turn.id)}>查看诊断</button>}
       {inCurrentRun(turn)&&turn.mode==='plan'&&turn.reply?.state==='replan'&&turn.status==='completed'&&<>
        {!!turn.targets?.length&&<p className="aps-ai-turn-status">指定需求 · {turn.targets.join('、')}</p>}
        {turn.reply.executionPlan&&<p className="aps-ai-turn-status">试排顺序 · {turn.reply.executionPlan.priorityDemandIds.join('、')}
         {!!turn.reply.executionPlan.keepDeliveryDemandIds.length&&<><br/>保留原预计到货 · {turn.reply.executionPlan.keepDeliveryDemandIds.join('、')}</>}</p>}
        <p className="aps-ai-turn-status">{turn.allowMove?'本建议允许调整其他已排任务。':'本建议保护其他已排任务。'} 试排结果需经独立校验。</p>
        {
        turns.some(item=>item.proposalId===turn.id&&!(item.status==='failed'&&['PLAN_INTERRUPTED','PLAN_EXECUTION_FAILED'].includes(item.code||'')))?<span className="aps-ai-confirmed">确认已记录</span>
         :rights.canPlan?<button type="button" className="aps-ai-confirm" disabled={pending} onClick={()=>void send(turn)}>{turns.some(item=>item.proposalId===turn.id)?'重试已确认调整':'确认调整排程'}</button>
          :<span className="aps-ai-confirmed">确认调整需要排程维护权限</span>}
       </>}
       {turn.reply?.state==='updated'&&turn.reply.runId&&(turn.reply.runId===currentRunId?
        <span className="aps-ai-confirmed">已切换到此排程</span>:<button type="button" className="aps-ai-confirm" onClick={()=>void openRun(turn.reply!.runId!)}>查看更新后的排程</button>)}
       {turn.deliveryId&&<p className="aps-ai-turn-status">工作区投递编号 <code>{turn.deliveryId}</code></p>}
       {turn.reply&&['completed','failed'].includes(turn.status)&&<AssistantReplyStats stats={turn.replyStats} localExecution={turn.localExecution}/>}
      </div>
     </article>)}
    </div>
    <form className="aps-ai-compose" onSubmit={e=>{e.preventDefault();void send();}} onPaste={pasteImages}>
     {error&&<p className="aps-ai-alert" role="alert">{error.message}</p>}
     <div className="aps-ai-modes" role="group" aria-label="问题类型">
      {(Object.keys(examples) as Mode[]).map(kind=><button key={kind} type="button" aria-pressed={mode===kind} onClick={()=>setMode(kind)}>{modeLabels[kind]}</button>)}
     </div>
     {mode==='plan'&&<label className="aps-ai-checkbox"><input type="checkbox" checked={allowMove} onChange={e=>setAllowMove(e.target.checked)}/>允许调整其他已排任务</label>}
     {mode==='plan'&&<small>{requestsImmediatePlan(text)?'调整范围明确时直接试排，校验通过后更新计划；范围待明确时先分析讨论。':'可以直接描述目标、继续追问或粘贴截图；AI 会分析并提出具体调整建议。'}</small>}
     {mode==='plan'&&stream==='已连接'&&!rights.canPlan&&<small>当前账号可以查询排程。调整计划需要排程维护权限。</small>}
     {!!images.length&&<ul className="aps-ai-screenshots" aria-label="待发送图片">
      {images.map((image,index)=><ScreenshotPreview key={image.id} file={image.file} label={'截图 '+(index+1)} busy={busy}
       onRemove={()=>setImages(items=>items.filter(item=>item.id!==image.id))}/>)}
     </ul>}
     <div className="aps-ai-entry">
      <textarea ref={composer} aria-label={'向'+(connection?.workspace?.id||workspaceId||'所选工作区')+'提问'} value={text} maxLength={4000} rows={3}
       placeholder={mode==='plan'?'描述调整目标，例如“尽量多排几个”“能否减少迟交”，也可粘贴截图':'输入问题，或直接粘贴截图'}
       onChange={e=>setText(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();if(mode!=='plan'||rights.canPlan)void send();}}}/>
      <button type="submit" disabled={!connection?.available||pending||!canSendContent||mode==='plan'&&!rights.canPlan}>{busy?'发送中':'发送'}</button>
     </div>
    </form>
   </>}
   <button type="button" className="aps-ai-resize-handle aps-ai-resize-top-left" aria-label="从左上角调整AI助手窗口大小" title="拖动调整大小，或使用方向键"
    onPointerDown={e=>beginGesture(e,'resize-top-left')} onKeyDown={e=>adjustWithArrowKey(e,'resize-top-left')}/>
   <button type="button" className="aps-ai-resize-handle aps-ai-resize-bottom-right" aria-label="从右下角调整AI助手窗口大小" title="拖动调整大小，或使用方向键"
    onPointerDown={e=>beginGesture(e,'resize-bottom-right')} onKeyDown={e=>adjustWithArrowKey(e,'resize-bottom-right')}/>
   </aside>}
   {(!opened||minimized)&&<button type="button" className="aps-ai-window-restore" ref={restoreButton} aria-controls={opened?dialogId:undefined} aria-expanded="false" aria-haspopup="dialog"
    onClick={()=>opened?restoreWindow():showPanel('chat')}><AgentIcon/>AI排程助手</button>}
  </>,document.body);
}
