import {withAnalysisReadDeadline} from './lib/analysis-read-probe.mjs';
import {recordApiResponse} from './lib/assistant-diagnostics.mjs';
import {createInflightRequests} from './lib/inflight-requests.mjs';
import {useCallback,useEffect,useState,useRef} from 'react';
import {UserPermissions} from './UserPermissions';
import {InputData} from './InputData';
import {appPath} from './app-path';
import {usePraetorEmbedded} from './praetor-embedded';
import {useIssueAssistantBridge} from './issue-bridge';

// 第四套火腿肠R1 V3 · 2026-11-24T12:34:37.231Z
const startupResult={datasetId:'APS-UAT04-HAM-MINUTE-202611-R1',runId:'84cb5bd9-a1fd-47e6-82bf-964d29012a24',
 contextKey:import.meta.env?.DEV?'aps-workbench-context:r2:dev':undefined};
const previewWorkflow=!!import.meta.env?.DEV&&typeof window!=='undefined'&&new URLSearchParams(window.location.search).get('view')==='workflow';

export default function App(){
 const embedded=usePraetorEmbedded(),reason='共享工作台操作';
 const [message,setMessage]=useState(''),[session,setSession]=useState({role:'supervisor',canWrite:true,canExport:true});
 const [navigationHost,setNavigationHost]=useState<HTMLDivElement|null>(null);
 const requests=useRef(createInflightRequests()).current;
 const api=useCallback((path:string,body?:object)=>{
  const load=async(signal?:AbortSignal)=>{
  const response=await fetch(appPath('/api'+path),body?{...(signal?{signal}:{}),method:'POST',headers:{'Content-Type':'application/json','X-APS-Request':'workbench'},body:JSON.stringify({reason,...body})}:{cache:'no-store'});
  const serverDurationMs=response.headers.has('x-aps-elapsed-ms')?Number(response.headers.get('x-aps-elapsed-ms')):undefined;
  let result:any;try{result=await response.json();}catch{
   const unavailable=[502,503,504].includes(response.status);
   throw Object.assign(Error(unavailable?'应用服务暂未就绪。可刷新对话查看已提交请求的状态。':'接口未返回有效JSON'),
    {code:unavailable?'APP_SERVICE_UNAVAILABLE':'INVALID_JSON_RESPONSE',status:response.status,traceId:response.headers.get('x-aps-request-id')||response.headers.get('x-request-id'),serverDurationMs});
  }
  const responseTrace=response.headers.get('x-aps-request-id')||response.headers.get('x-request-id')||result?.traceId;
  if(!response.ok){const labels:Record<string,string>={INPUT_CHANGED:'数据版本已变化，请刷新后重新检查。',READINESS_CHANGED:'本次范围或参数已变化，请重新检查。',run_capacity:'已有两个计算正在运行，请等待结束后再创建运行。',forbidden:'当前角色没有此操作权限。',csrf:'请求校验失败，请刷新页面后重试。',reason_required:'操作原因未记录，请刷新页面后重试。',praetor_identity:'当前浏览器未取得 APS 登录身份。请登录 Praetor 后从应用入口重新打开。'};
   const text=result.blockers?.length?result.blockers.map((b:any)=>b.code+'：'+b.message).join('；'):result.issues?.length?result.issues.map((i:any)=>`${i.sheet||i.file||'输入'} 第${i.row||0}行 ${i.field||''}：${i.message}`).join('；'):labels[result.error]||result.message||result.error||`HTTP ${response.status}`;
   throw Object.assign(new Error(text+(result.traceId?'；追踪号 '+result.traceId:'')),{detail:result,status:response.status,traceId:responseTrace,serverDurationMs});
  }return recordApiResponse(result,{httpStatus:response.status,traceId:responseTrace,serverDurationMs});
  };
  if(body){
   if(path==='/workbooks/schedule-capacity')return requests.read(path+JSON.stringify(body),load);
   requests.invalidate();return path==='/workbooks/schedule-analysis/source'?withAnalysisReadDeadline(load):load();
  }
  return requests.read(path,load);
 },[requests]);
 useIssueAssistantBridge(api);
 useEffect(()=>{let live=true;api('/session').then(s=>{if(live)setSession(s);}).catch(e=>{if(live)setMessage(e.message);});return()=>{live=false;};},[api]);
 return <div className="app-shell"><header className={'topbar '+(embedded?'embedded-topbar':'')}><div className="brandmark">APS</div><div className="brand"><b>APS · 排程工作台</b></div><div className="workbook-navigation-host" ref={setNavigationHost}/><UserPermissions api={api}/><div className="top-status"><i/>预览环境</div></header><main>{message&&<div className="toast" role="status"><span>{message}</span><button aria-label="关闭提示" onClick={()=>setMessage('')}>×</button></div>}<InputData navigationHost={navigationHost} api={api} canWrite={session.canWrite} canExport={session.canExport} reason={reason} startupResult={startupResult} previewWorkflow={previewWorkflow}/></main><footer>APS 排程工作台 · 演示数据仅用于软件验证</footer></div>;
}
