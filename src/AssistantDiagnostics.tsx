import {quotaDescription,type AssistantQuota} from './companion/assistant-quota.mjs';
import {useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {createPortal} from 'react-dom';
import {ASSISTANT_DIAGNOSTIC_VERSION,sanitizeDiagnostic,type DiagnosticLog,type DiagnosticEvent} from './lib/assistant-diagnostics.mjs';
import './AssistantDiagnostics.css';
const statuses:Record<string,string>={pending:'等待接收',running:'已接收，尚未完成',completed:'已完成',failed:'未完成',superseded:'已被新修订替代'};
const kind:Record<string,string>={start:'开始',success:'成功',error:'失败',info:'记录'};
const labels:Record<string,string>={method:'方法',httpStatus:'HTTP',code:'错误代码',message:'说明',traceId:'接口追踪号',requestId:'平台操作请求号',operationId:'操作/接口',analysisId:'分析请求',action:'动作',source:'资料',view:'视图',windowIndex:'日期分段',offset:'偏移',serverDurationMs:'服务端处理（毫秒）',durationMs:'页面总耗时（毫秒）',previousPageConnectionId:'此前页面连接',pageConnectionId:'页面连接',threadId:'对话',contractVersion:'操作契约'};
function Fields({event}:{event:DiagnosticEvent}){return <dl>{Object.entries(labels).filter(([key])=>event[key]!==undefined).map(([key,label])=><div key={key}><dt>{label}</dt><dd>{String(event[key])}</dd></div>)}</dl>;}
export function AssistantDiagnosticsContent({log,identity,analysis,error,busy,probeBusy=false,onProbe,onRefresh,onMark}:{log:DiagnosticLog;identity:any;analysis:any;error?:string;busy:boolean;probeBusy?:boolean;onProbe?:()=>void;onRefresh:()=>void;onMark:()=>void}){
 const events=useSyncExternalStore(log.subscribe,log.getSnapshot,log.getSnapshot),[stamp,setStamp]=useState(()=>new Date().toISOString());
 const context=log.getContext();
 const {runtime,connection,failure,statusRead,phase,lastWrite,connectionChange,authFailure,lastRead,lastSourceRead,quota}=context;
 return <div className="assistant-diagnostics-content">
  <div className="assistant-diagnostics-actions"><button disabled={busy} onClick={()=>{setStamp(new Date().toISOString());onRefresh();}}>刷新诊断</button><button disabled={!onProbe||probeBusy||busy} onClick={()=>{setStamp(new Date().toISOString());onProbe?.();}}>{probeBusy?'正在检测读取…':'检测冻结资料读取'}</button><button onClick={()=>{setStamp(new Date().toISOString());onMark();}}>记录助手报错</button><span>{busy?'正在读取最新状态…':'只读诊断；记录保留在当前页面'}</span></div>
  {quota&&<p role="alert">{quotaDescription(quota as AssistantQuota)}</p>}
  <section aria-label="读取链路检测"><h4>冻结资料读取检测</h4><p className="assistant-diagnostics-limit">检测manifest、E1–E3样本和一次批量读取，不调用AI，不保存分析建议。下表仅证明样本读取情况。</p>
   <p>最近平台读取：{lastRead?`${kind[lastRead.kind]||lastRead.kind} · ${lastRead.source||''} ${lastRead.view||''} · ${lastRead.durationMs===undefined?'尚无返回耗时':lastRead.durationMs+' ms'} · ${lastRead.requestId||'平台请求号未提供'}`:'本页未观测到'}</p>
   <p>最近接口读取：{lastSourceRead?`${kind[lastSourceRead.kind]||lastSourceRead.kind} · ${lastSourceRead.durationMs===undefined?'尚无返回耗时':lastSourceRead.durationMs+' ms'} · ${lastSourceRead.traceId||'接口追踪号未提供'}`:'本页未观测到'}</p>
   <table><thead><tr><th>检测项</th><th>状态</th><th>页面 / 服务端 ms</th><th>HTTP / 错误</th></tr></thead><tbody>{['manifest','E1','E2','E3','batch'].map(name=>{const r=context['probe_'+name];return <tr key={name}><td>{name}</td><td>{r?(kind[r.kind]||r.kind):'未检测'}</td><td>{r?.durationMs??'—'} / {r?.serverDurationMs??'—'}</td><td>{r?.httpStatus??'未取得'} {r?.code||''}{r?.traceId&&<small style={{display:'block',overflowWrap:'anywhere'}}>{r.traceId}</small>}</td></tr>;})}</tbody></table>
  </section>
  <dl className="assistant-diagnostics-summary">
   <div><dt>诊断组件</dt><dd>{ASSISTANT_DIAGNOSTIC_VERSION}</dd></div><div><dt>服务端诊断版本</dt><dd>{runtime?.message||'尚未提供'}</dd></div><div><dt>截图时间 UTC</dt><dd>{stamp}</dd></div>
   <div><dt>环境 / 应用代次</dt><dd>{runtime?.mode||'未取得'} / {runtime?.deploymentGeneration??'未提供'}</dd></div>
   <div><dt>助手 / 应用实例</dt><dd>{runtime?.appId||'未取得'}<br/>{runtime?.appInstanceId||'未提供'}</dd></div>
   <div><dt>服务器时间 UTC</dt><dd>{runtime?.serverTime||'未取得'}</dd></div>
   <div><dt>分析请求 / 修订</dt><dd>{analysis?.id||'尚无分析请求'}{analysis&&<> / R{analysis.revision}</>}</dd></div>
   <div><dt>服务端状态（最近读取）</dt><dd>{analysis?`${statuses[analysis.status]||analysis.status} · ${analysis.received??0}/${analysis.expected??'未记录'}`:'尚无分析请求'}</dd></div>
   <div><dt>状态读取 UTC</dt><dd>{statusRead?.at||'尚未取得'}</dd></div>
   <div><dt>阶段保存 / 下一步读取</dt><dd>{analysis?.checkpoint?`第${analysis.checkpoint.sequence}段 · 待读 ${analysis.checkpoint.nextReads?.length??0} 项`:'尚无阶段保存'}</dd></div>
   <div><dt>接收 / 最近保存 UTC</dt><dd>{analysis?.startedAt||'尚未接收'}<br/>{analysis?.updatedAt||analysis?.finishedAt||'尚无保存进度'}</dd></div>
   <div><dt>最近送达的保存操作</dt><dd>{lastWrite?`${lastWrite.action||'未记录'} · ${kind[lastWrite.kind]||lastWrite.kind} · ${lastWrite.at}`:'当前页面未观测到'}</dd></div>
   <div><dt>保存操作请求号</dt><dd>{lastWrite?.requestId||'SDK尚未提供'}</dd></div>
   <div><dt>当前冻结运行</dt><dd>V{identity.version} · {identity.runId||'未提供'}</dd></div>
   <div><dt>输入 / 结果指纹</dt><dd>{identity.inputHash?.slice(0,16)||'未提供'} / {identity.resultHash?.slice(0,16)||'未提供'}</dd></div>
   <div><dt>助手显示状态</dt><dd>{({loading:'正在连接',ready:'已连接','auth-required':'需要登录或权限处理',error:'连接异常',quota:'额度已用尽','not-published':'助手尚未发布'} as Record<string,string>)[phase?.phase]||'助手尚未打开'}{phase?.code?' · '+phase.code:''}</dd></div>
   <div><dt>SDK状态 / 对话</dt><dd>{connection?.status||'未观测'}<br/>{connection?.threadId||'SDK尚未提供'}</dd></div>
   <div><dt>页面连接编号</dt><dd>{connection?.pageConnectionId||'SDK尚未提供'}</dd></div>
   <div><dt>本页连接替换记录 UTC</dt><dd>{connectionChange?<>{connectionChange.at}<br/>{connectionChange.previousPageConnectionId}<br/>→ {connectionChange.pageConnectionId}</>:'当前页面未观测到'}</dd></div>
   <div><dt>最近登录 / 续期异常</dt><dd>{authFailure?`${authFailure.at} · ${authFailure.code||authFailure.event}`:'当前页面未观测到'}</dd></div>
  </dl>

  {connectionChange&&analysis?.status==='pending'&&<p role="alert">页面连接曾被替换，旧确认卡可能已失效。请使用“重新请求接收确认”核对同一请求；不重试旧卡，不新建修订。</p>}
  <p className="assistant-diagnostics-limit">平台确认卡内部 HTTP、确认编号及助手发布代次未由 SDK 提供，不能据此判断成功或失败。助手或确认卡报错时点击“记录助手报错”，把本面板和原报错卡一起截图。</p>
  {error&&<p role="alert">页面提示：{sanitizeDiagnostic({message:error}).message}</p>}
  {failure&&<section className="assistant-diagnostic-failure"><b>最近一次失败 / 用户报错记录</b><span>{failure.at} · {failure.event}</span><Fields event={failure}/></section>}
  <h4>最近事件（最多30条）</h4><p className="assistant-diagnostics-limit">“操作开始”表示已到达应用；没有事件不代表未执行。HTTP 仅在实际取得时显示，平台操作请求号与接口追踪号分列。</p>
  <ol className="assistant-diagnostics-events">{events.slice(0,12).map(e=><li key={e.id} className={'diagnostic-'+e.kind}><details><summary><time>{e.at.slice(11,23)}</time> <b>{kind[e.kind]||e.kind}</b> · {e.operationId||e.event}{e.action?' · '+e.action:''}{e.httpStatus?' · HTTP '+e.httpStatus:''}{e.durationMs!==undefined?' · '+e.durationMs+' ms':''}</summary><Fields event={e}/></details></li>)}</ol>
 </div>;
}
export function AssistantDiagnostics({onClose,...props}:Parameters<typeof AssistantDiagnosticsContent>[0]&{onClose:()=>void}){
 const close=useRef<HTMLButtonElement>(null);
 useEffect(()=>{const before=document.activeElement as HTMLElement;close.current?.focus();return()=>{if(before?.isConnected)before.focus();};},[]);
 return createPortal(<aside className="assistant-diagnostics" role="dialog" aria-label="连接与分析诊断" aria-modal="false" onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();onClose();}}}><header><h3>连接与分析诊断</h3><button ref={close} onClick={onClose}>关闭诊断</button></header><AssistantDiagnosticsContent {...props}/></aside>,document.body);
}
