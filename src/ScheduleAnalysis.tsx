import {useCallback,useEffect,useId,useRef,useState,type ClipboardEvent,type KeyboardEvent,type PointerEvent} from 'react';
import {createPortal} from 'react-dom';
import {appPath} from './app-path';
import {apiResponseMetadata,diagnosticError,sanitizeDiagnostic} from './lib/assistant-diagnostics.mjs';
import {assistantImageLimit,assistantImageTotalBytes,isAssistantImageType,type AssistantImage} from './lib/assistant-images';
import {requestsImmediatePlan} from './lib/assistant-plan-intent';
import type {QueryApi,QueryIdentity} from './QueryReportsTypes';
import './ScheduleAnalysis.css';

type Mode='consult'|'plan'|'rule';
type ReplyStats={durationMs?:number;elapsedMs?:number;creditsUsed?:number;executionMs?:number;totalTokens?:number;inputTokens?:number;outputTokens?:number;model?:string};
type Reply={state:string;summary:string;findings:string[];recommendations:string[];runId?:string;applied?:boolean;changedTasks?:number;
 executionPlan?:{priorityDemandIds:string[];keepDeliveryDemandIds:string[]};
 affectedDemands?:{id:string;beforeArrival:string|null;afterArrival:string|null;status:string;arrivalChanged:boolean;assignmentsChanged:boolean}[]};
type Turn={id:string;mode:Mode|'apply'|'apply-plan'|'direct-plan';status:string;text:string;createdAt:string;updatedAt:string;sourceRunId?:string;proposalId?:string;confirmedAt?:string;allowMove?:boolean;targets?:string[];imageFiles?:string[];reply?:Reply;code?:string;deliveryId?:string;receipt?:string;
 dispatchInfo?:{httpStatus?:number;at:string;traceId?:string;durationMs?:number;failure?:'response'|'timeout'|'transport'};callbackInfo?:{event:string;at:string};recoveredAt?:string;replyStats?:ReplyStats;localExecution?:boolean};
type Connection={available:boolean;code:string;message:string;runtime?:{mode:'prod'|'dev';deploymentGeneration?:number;appInstanceId?:string;serverTime:string};
 workspace?:{id:string}};
type RequestPhase='通道配置'|'成员与历史'|'结果连接'|'发送消息'|'打开排程';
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
const modeLabels={consult:'排程咨询',plan:'调整计划',rule:'优化规则',apply:'执行规则','apply-plan':'确认调整排程','direct-plan':'立即调整排程'};
const statusLabels:Record<string,string>={
 submitting:'正在发送给 APS-Test2',waiting:'等待 APS-Test2 处理',calculating:'正在按已确认的方案试排并校验',
 unconfirmed:'提交回执暂未收到，仍可等待工作区回传',failed:'本次处理未完成',completed:'处理完成',
};
const errorLabels:Record<string,string>={
 WORKSPACE_HTTP_401:'工作区调用凭据已失效。',WORKSPACE_HTTP_403:'APS-Test2 拒绝了应用的调用。',WORKSPACE_HTTP_404:'应用未找到 APS-Test2 的任务提交接口。',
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
const examples={consult:'为什么这份计划还有需求未排入？',plan:'优先排入 DE400025，可以调整其他已排任务。',rule:'如何增加一条减少换型清洗的排程规则？'};
const inProgress=new Set(['submitting','waiting','calculating']);
const date=(at:string)=>new Date(at).toLocaleString('zh-CN',{hour12:false});
const turnProgress:Record<string,number>={submitting:0,waiting:1,unconfirmed:1,calculating:2,completed:3,failed:3};
function mergeTurns(turns:Turn[],incoming:Turn[]){
 const byId=new Map(turns.map(turn=>[turn.id,turn]));
 for(const turn of incoming){
  const previous=byId.get(turn.id);
  if(!previous||previous.updatedAt<turn.updatedAt||
   previous.updatedAt===turn.updatedAt&&turnProgress[previous.status]<turnProgress[turn.status])byId.set(turn.id,turn);
 }
 if(byId.size===turns.length&&turns.every(turn=>byId.get(turn.id)===turn))return turns;
 return [...byId.values()].sort((a,b)=>a.createdAt.localeCompare(b.createdAt));
}
function Notes({title,lines}:{title:string;lines:string[]}){
 if(!lines.length)return null;
 return <div className="aps-ai-notes"><strong>{title}</strong><ul>{lines.map((line,i)=><li key={i}>{line}</li>)}</ul></div>;
}
export function AssistantReplyStats({stats,localExecution}:{stats?:ReplyStats;localExecution?:boolean}){
 const seconds=(ms:number)=>(ms/1000).toLocaleString('zh-CN',{maximumFractionDigits:1})+' 秒';
 const count=(value:number)=>value.toLocaleString('zh-CN',{maximumSignificantDigits:21});
 const usage=stats?.creditsUsed!==undefined?'消耗 '+count(stats.creditsUsed)+' Credit':
  stats?.totalTokens!==undefined?'消耗 '+count(stats.totalTokens)+' Token':
  [stats?.inputTokens!==undefined?'输入 '+count(stats.inputTokens)+' Token':null,
   stats?.outputTokens!==undefined?'输出 '+count(stats.outputTokens)+' Token':null].filter(Boolean).join(' · ')||'Credit 和 Token 均未上报';
 return <p className="aps-ai-reply-stats" aria-label="本轮统计">
  {!localExecution&&<span>{stats?.durationMs!==undefined?'思考时间 '+seconds(stats.durationMs):'思考时间未提供'}</span>}
  {!localExecution&&stats?.durationMs===undefined&&stats?.elapsedMs!==undefined&&<span>总用时 {seconds(stats.elapsedMs)}（含等待）</span>}
  {stats?.executionMs!==undefined&&<span>试排耗时 {seconds(stats.executionMs)}</span>}
  <span>{usage}</span>
 </p>;
}
function encodeImage(file:File):Promise<AssistantImage>{
 const type=file.type;
 return new Promise((resolve,reject)=>{
  const unreadable=()=>reject(Error('图片无法读取，请重新粘贴。'));
  if(!isAssistantImageType(type)){unreadable();return;}
  const reader=new FileReader();
  reader.onload=()=>{
   const data=typeof reader.result==='string'?reader.result.split(',')[1]:undefined;
   if(data)resolve({type,data});else unreadable();
  };
  reader.onerror=reader.onabort=unreadable;
  reader.readAsDataURL(file);
 });
}
function ScreenshotPreview({file,label,onRemove,busy}:{file:File;label:string;onRemove:()=>void;busy:boolean}){
 const [src,setSrc]=useState<string>();
 useEffect(()=>{
  const url=URL.createObjectURL(file);
  setSrc(url);
  return()=>URL.revokeObjectURL(url);
 },[file]);
 return <li className="aps-ai-screenshot">
  {src&&<img src={src} alt={label}/>}
  <button type="button" disabled={busy} onClick={onRemove} aria-label={'移除'+label}>移除</button>
 </li>;
}
function SavedReports({api,query}:{api:QueryApi;query:string}){
 const [items,setItems]=useState<any[]>(),[selection,setSelection]=useState<{id:string;offset:number}>(),[report,setReport]=useState<any>(),[error,setError]=useState('');
 useEffect(()=>{let live=true;api('/workbooks/schedule-analysis'+query).then(result=>{
  if(!live)return;
  setItems(result.history.filter((item:any)=>item.status==='completed'));
  if(result.completed)setSelection({id:result.completed.id,offset:0});
 }).catch(e=>{if(live)setError(e.message);});return()=>{live=false;};},[api,query]);
 useEffect(()=>{if(!selection)return;let live=true;setReport(undefined);api('/workbooks/schedule-analysis/'+encodeURIComponent(selection.id)+query+'&offset='+selection.offset)
  .then(value=>{if(live)setReport(value);}).catch(e=>{if(live)setError(e.message);});return()=>{live=false;};},[api,query,selection]);
 return <section className="aps-ai-diagnostics" aria-label="既有分析报告">
  {error?<p role="alert">{error}</p>:!items?<p role="status">正在读取历史分析…</p>:!items.length?<p>当前运行暂无历史分析报告。</p>:
   <label>分析版本 <select value={selection?.id} onChange={e=>{setError('');setSelection({id:e.target.value,offset:0});}}>
    {items.map(item=><option key={item.id} value={item.id}>R{item.revision} · {date(item.finishedAt)}</option>)}
   </select></label>}
  {report&&<><h3>{report.overview}</h3>{report.rows.map((row:any)=><details key={row.demandId}>
   <summary>{row.demandId} · {row.headline}</summary><p>{row.bottleneck}</p><p>{row.evidence}</p><p>{row.suggestion}</p><p>{row.verification}</p>
  </details>)}<button disabled={!report.offset} onClick={()=>setSelection({id:report.id,offset:Math.max(0,report.offset-50)})}>上一页</button>
  <button disabled={report.nextOffset===null} onClick={()=>setSelection({id:report.id,offset:report.nextOffset})}>下一页</button></>}
 </section>;
}
export function ScheduleAssistantDiagnostics({identity,pageLabel,planLabel,currentRunId,connection,historyCheck,stream,streamTiming,apiChecks=[],sessionId,turn,failure,onRefresh}: {
 identity:Pick<QueryIdentity,'version'|'runId'>&Partial<Pick<QueryIdentity,'datasetId'|'inputHash'|'resultHash'>>;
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
   <dt>数据集 / 版本</dt><dd><code>{identity.datasetId||'—'}</code> · V{identity.version}</dd>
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
export function ScheduleAnalysis({api,identity,currentRunId=identity.runId,planId=currentRunId,pageLabel,planLabel,onRun}:{api:QueryApi;identity:QueryIdentity;currentRunId?:string;planId?:string;pageLabel?:string;planLabel?:string;canWrite?:boolean;onRun?:(run:any)=>void}){
 const [opened,setOpened]=useState(false),[minimized,setMinimized]=useState(false);
 const [bounds,setBounds]=useState<WindowBounds>(),[panel,setPanel]=useState<'chat'|'diagnostics'|'history'>('chat'),[connection,setConnection]=useState<Connection>();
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
 const windowRef=useRef<HTMLElement>(null),gesture=useRef<WindowGesture>(),minimizeButton=useRef<HTMLButtonElement>(null),restoreButton=useRef<HTMLButtonElement>(null);
 const refreshHistory=useRef<()=>void>();
 const directRequests=useRef(new Set<string>()),openedRuns=useRef(new Set<string>());
 const onRunRef=useRef(onRun);
 onRunRef.current=onRun;
 const contextReady=currentRunId===identity.runId;
 const identityQuery='?identity='+encodeURIComponent(JSON.stringify(identity));
 const checkedApi=useCallback(async(phase:RequestPhase,path:string,body?:object)=>{
  const start=performance.now();
  function remember({httpStatus,code,traceId,serverDurationMs}:Partial<ApiCheck>){
   if(!alive.current)return;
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
  if(!opened)return;
  let current=true,events:EventSource|undefined,phase:RequestPhase='通道配置';
  async function readHistory(recover=false){
   const history=await checkedApi('成员与历史',base+'/history'+identityQuery+(recover?'&recover=1':''));
   if(!current)return;
   setHistoryHead({context:identityQuery,runId:history.currentRunId,sessionId:history.sessionId});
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
    if(current){setHistoryCheck('failed');showError(e,'成员与历史');}
    return undefined;
   }).finally(()=>{historyRequest=undefined;});
  }
  const syncWhenVisible=()=>{if(document.visibilityState==='visible')refreshHistory.current?.();};
  setError(undefined);setConnection(undefined);setHistoryCheck('pending');setStream('正在连接');
  document.addEventListener('visibilitychange',syncWhenVisible);
  (async()=>{
   const status=await checkedApi('通道配置',base+'/status') as Connection;
   if(!current)return;
   setConnection(status);
   if(!status.available){setStream('未启动');return;}
   phase='成员与历史';
   const history=await readHistory();
   if(!current)return;
   phase='结果连接';
   events=new EventSource(appPath('/api'+base+'/events'+identityQuery));
   refreshHistory.current=syncHistory;
   let reconnecting=false;
   events.onopen=()=>{
    if(!current)return;
    setStream('已连接');
    const reopened=reconnecting,openedAt=new Date().toISOString();
    setStreamTiming(previous=>({...previous,openedAt,reconnects:previous.reconnects+(reopened?1:0)}));
    if(reconnecting)syncHistory();
    reconnecting=false;
   };
   events.onmessage=event=>{
    if(!current)return;
    let turn:Turn;
    try{turn=JSON.parse(event.data);}catch{syncHistory();return;}
    if(!turn?.id)return;
    const receivedAt=new Date().toISOString();
    setStreamTiming(previous=>({...previous,receivedAt}));
    if(['direct-plan','apply-plan'].includes(turn.mode)&&(inProgress.has(turn.status)||turn.status==='unconfirmed'))directRequests.current.add(turn.id);
    setTurns(items=>mergeTurns(items,[turn]));
   };
   events.onerror=()=>{
    if(!current)return;
    reconnecting=true;setStream('正在恢复结果连接');
    const disconnectedAt=new Date().toISOString();
    setStreamTiming(previous=>({...previous,disconnectedAt}));
   };
   if(history?.some(turn=>turn.deliveryId&&(turn.status==='waiting'||turn.status==='unconfirmed')))syncHistory();
  })().catch(e=>{if(current){if(phase==='成员与历史')setHistoryCheck('failed');setStream('连接失败');showError(e,phase);}});
  return()=>{current=false;refreshHistory.current=undefined;events?.close();document.removeEventListener('visibilitychange',syncWhenVisible);};
 },[opened,refresh,checkedApi,identityQuery,showError]);
 const appliedTurns=turns.filter(t=>directRequests.current.has(t.id)&&t.sourceRunId===identity.runId&&t.reply?.applied);
 const activeResultId=contextReady&&(appliedTurns[appliedTurns.length-1]?.reply?.runId||
  (historyHead?.context===identityQuery?historyHead.runId:undefined));
 useEffect(()=>{
  if(!activeResultId||activeResultId===currentRunId||!onRunRef.current||openedRuns.current.has(activeResultId))return;
  let current=true;
  checkedApi('打开排程','/workbooks/runs/'+encodeURIComponent(activeResultId)+'?view=workbench').then(run=>{
   if(!current)return;
   if(run.id!==activeResultId||run.datasetId!==identity.datasetId||run.version!==identity.version||
    run.assistantSourceRunId!==planId||!run.assistantAppliedAt||!run.result)
    throw Error('无法确认新排程的来源，请从排程结果中重新打开。');
   openedRuns.current.add(activeResultId);
   onRunRef.current?.(run);
  }).catch(error=>{if(current)showError(error,'打开排程');});
  return()=>{current=false;};
 },[checkedApi,activeResultId,currentRunId,identity.datasetId,identity.version,planId,showError]);
 useEffect(()=>{
  if(opened)(minimized?restoreButton.current:panel==='chat'?composer.current:minimizeButton.current)?.focus();
 },[opened,minimized,panel]);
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
 function restoreWindow(){
  if(minimized)refreshHistory.current?.();
  setMinimized(false);
 }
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
 const active=turns.some(turn=>inCurrentRun(turn)&&inProgress.has(turn.status)),pending=busy||active||!contextReady;
 const canSendContent=Boolean(text.trim())||mode==='consult'&&images.length>0;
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
 async function send(proposal?:Turn){
  if(sending.current||pending||!connection?.available||proposal&&!inCurrentRun(proposal)||(!proposal&&(!canSendContent||mode==='plan'&&!rights.canPlan)))return;
  sending.current=true;setBusy(true);setError(undefined);
  const entered=text.trim();
  let requestId:string|undefined;
  try{
   requestId=crypto.randomUUID();
   if(proposal?.mode==='plan'||!proposal&&mode==='plan'&&requestsImmediatePlan(entered))directRequests.current.add(requestId);
   const attachments=proposal?[]:await Promise.all(images.map(image=>encodeImage(image.file)));
   const turn=await checkedApi('发送消息',base+'/turns',{id:requestId,identity,mode:proposal?(proposal.mode==='plan'?'apply-plan':'apply'):mode,
    ...(proposal?{proposalId:proposal.id}:{text:entered,allowMove:mode==='plan'&&allowMove,...(attachments.length?{images:attachments}:{})})}) as Turn;
   if(!alive.current)return;
   setTurns(items=>mergeTurns(items,[turn]));
   if(!proposal&&turn.status!=='failed'){
    setText(value=>value.trim()===entered?'':value);
    setImages([]);
   }
  }catch(e){if(alive.current)showError(e,'发送消息',requestId);}
  finally{sending.current=false;if(alive.current)setBusy(false);}
 }
 async function openRun(runId:string){
  try{
   const run=await checkedApi('打开排程','/workbooks/runs/'+encodeURIComponent(runId)+'?view=workbench');
   onRun?.(run);
  }catch(e){showError(e,'打开排程');}
 }
 const diagnosticTurn=turns.find(turn=>turn.id===diagnosticTurnId)??turns[turns.length-1];
 return <>
  <div className="schedule-ai-actions">
   <button type="button" aria-controls={opened?dialogId:undefined} aria-expanded={opened&&!minimized} onClick={()=>showPanel('chat')}>AI分析与建议</button>
   <button type="button" onClick={()=>showPanel('diagnostics')}>诊断信息</button>
  </div>
  {opened&&createPortal(<>
   <aside id={dialogId} ref={windowRef} className="aps-ai-window" hidden={minimized} role="dialog" aria-modal="false" aria-labelledby={title}
    style={bounds?{...bounds,right:'auto',bottom:'auto'}:undefined}
    onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();minimizeWindow();}}}>
   <header onPointerDown={e=>{if(!(e.target as HTMLElement).closest('button'))beginGesture(e,'move');}}>
    <div className="aps-ai-window-title" tabIndex={0} role="group" aria-label="移动AI助手窗口，使用方向键" title="拖动标题移动窗口" onKeyDown={e=>adjustWithArrowKey(e,'move')}>
     <h2 id={title}>AI助手</h2><p>当前排程 · V{identity.version} · APS-Test2</p>
    </div>
    <div className="aps-ai-window-actions">
     <button type="button" onClick={recheck}>刷新对话</button>
     {panel==='chat'?<><button type="button" onClick={()=>setPanel('history')}>历史报告</button>
      <button type="button" onClick={()=>showPanel('diagnostics')}>诊断信息</button></>:<button type="button" onClick={()=>setPanel('chat')}>返回对话</button>}
     <button type="button" ref={minimizeButton} aria-label="最小化AI助手" title="最小化（Esc）" onClick={minimizeWindow}>最小化</button>
    </div>
   </header>
   {panel==='history'?<SavedReports api={api} query={identityQuery}/>:panel==='diagnostics'?
    <ScheduleAssistantDiagnostics identity={identity} pageLabel={pageLabel} planLabel={planLabel} currentRunId={currentRunId} connection={connection}
     historyCheck={historyCheck} stream={stream} streamTiming={streamTiming} apiChecks={apiChecks}
     sessionId={historyHead?.context===identityQuery?historyHead.sessionId:undefined} turn={diagnosticTurn} failure={pageFailure} onRefresh={recheck}/>:<>
    {connection&&!connection.available&&<p role="status" className="aps-ai-notice">{connection.message}</p>}
    <div className="aps-ai-thread" ref={historyBox} aria-label="对话记录" role="log">
     {!turns.length&&<div className="aps-ai-empty"><h3>今天想处理什么排程问题？</h3>
      <button type="button" onClick={()=>{setText(examples[mode]);composer.current?.focus();}}>{examples[mode]}</button>
     </div>}
     {turns.map(turn=><article key={turn.id} className="aps-ai-turn">
      <p className="aps-ai-question">{turn.text}{!!turn.imageFiles?.length&&<small className="aps-ai-sent-images">已附 {turn.imageFiles.length} 张图片</small>}</p>
      <div className="aps-ai-answer"><div className="aps-ai-turn-type">{modeLabels[turn.mode]}</div>
       {turn.reply&&<><h3>{turn.reply.summary}</h3><Notes title="依据" lines={turn.reply.findings}/><Notes title="处理建议" lines={turn.reply.recommendations}/></>}
       {!!turn.reply?.affectedDemands?.length&&<details className="aps-ai-notes">
        <summary>查看受影响的其他已排需求（{turn.reply.affectedDemands.length} 笔）</summary>
        <ul>{turn.reply.affectedDemands.map(demand=><li key={demand.id}>{demand.id} · {
         demand.status==='unplanned'?'改为未排':demand.beforeArrival!==demand.afterArrival?
          '预计到货 '+(demand.beforeArrival||'未记录')+' → '+(demand.afterArrival||'未记录'):
          demand.arrivalChanged?'预计到货时间有变动':'仍在计划内'}
         {demand.assignmentsChanged&&' · 工序安排变动'}</li>)}</ul>
       </details>}
       {turn.status!=='completed'&&<p className={turn.status==='failed'?'aps-ai-alert':'aps-ai-turn-status'} role="status">
        {errorLabels[turn.code||'']||(statusLabels[turn.status]||turn.status)}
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
       {inCurrentRun(turn)&&turn.reply?.state==='proposal'&&turn.status==='completed'&&(
        turns.some(item=>item.proposalId===turn.id)?<span className="aps-ai-confirmed">确认已记录</span>
         :rights.canApply?<button type="button" className="aps-ai-confirm" disabled={pending} onClick={()=>void send(turn)}>确认执行</button>
          :<span className="aps-ai-confirmed">规则执行需要管理员确认</span>
       )}
       {onRun&&turn.reply?.state==='updated'&&turn.reply.runId&&(turn.reply.runId===currentRunId?
        <span className="aps-ai-confirmed">已切换到此排程</span>:<button type="button" className="aps-ai-confirm" onClick={()=>void openRun(turn.reply!.runId!)}>查看更新后的排程</button>)}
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
     {mode==='plan'&&requestsImmediatePlan(text)&&<small>发送后直接试排，校验通过即切换到新排程。</small>}
     {mode==='plan'&&stream==='已连接'&&!rights.canPlan&&<small>当前账号可以查询排程。调整计划需要排程维护权限。</small>}
     {mode==='rule'&&<small>先给出建议和影响，确认后执行。</small>}
     {!!images.length&&<ul className="aps-ai-screenshots" aria-label="待发送图片">
      {images.map((image,index)=><ScreenshotPreview key={image.id} file={image.file} label={'截图 '+(index+1)} busy={busy}
       onRemove={()=>setImages(items=>items.filter(item=>item.id!==image.id))}/>)}
     </ul>}
     <div className="aps-ai-entry">
      <textarea ref={composer} aria-label="向APS-Test2提问" value={text} maxLength={4000} rows={3}
       placeholder={mode==='plan'?'输入要排入的需求编号，可粘贴截图':'输入问题，或直接粘贴截图'}
       onChange={e=>setText(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();if(mode!=='plan'||rights.canPlan)void send();}}}/>
      <button type="submit" disabled={!connection?.available||pending||!canSendContent||mode==='plan'&&!rights.canPlan}>{busy?'发送中':'发送'}</button>
     </div>
    </form>
   </>}
   <button type="button" className="aps-ai-resize-handle aps-ai-resize-top-left" aria-label="从左上角调整AI助手窗口大小" title="拖动调整大小，或使用方向键"
    onPointerDown={e=>beginGesture(e,'resize-top-left')} onKeyDown={e=>adjustWithArrowKey(e,'resize-top-left')}/>
   <button type="button" className="aps-ai-resize-handle aps-ai-resize-bottom-right" aria-label="从右下角调整AI助手窗口大小" title="拖动调整大小，或使用方向键"
    onPointerDown={e=>beginGesture(e,'resize-bottom-right')} onKeyDown={e=>adjustWithArrowKey(e,'resize-bottom-right')}/>
   </aside>
   {minimized&&<button type="button" className="aps-ai-window-restore" ref={restoreButton} aria-controls={dialogId} onClick={restoreWindow}>恢复 AI 助手</button>}
  </>,document.body)}
 </>;
}
