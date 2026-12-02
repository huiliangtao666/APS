import {useEffect,useRef,useState} from 'react';
import {COLLABORATION_UPDATED,submitCollaborationTask,refreshCollaborationTask,type CollaborationTask} from './collaboration-bridge';
import {ISSUE_UPDATED} from './issue-types';
import {useWorkspaceBridge,WorkspaceBridgeStatus} from './WorkspaceBridge';
import type {QueryApi} from './QueryReportsTypes';

type Remote={repository:string;id:number;number:number;url:string;title:string;state:string;checkedAt:string};
type Link={remote?:Remote;submission:string};
export function GitHubIssueLink({api,id}:{api:QueryApi;id:string}){
 const [value,setValue]=useState<{link:Link|null;canEdit:boolean;canCreate:boolean;sandbox:string|null;localRevision:number}>(),[number,setNumber]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[confirmed,setConfirmed]=useState(false);
 const url='/collaboration/issues/'+id+'/github';
 useEffect(()=>{let live=true;setValue(undefined);setError('');api(url).then(r=>{if(live)setValue(r);}).catch(e=>{if(live)setError(e.message);});return()=>{live=false;};},[api,url]);
 useEffect(()=>{let live=true;const updated=(e:Event)=>{if((e as CustomEvent<{id:string}>).detail?.id!==id)return;setConfirmed(false);api(url).then(r=>{if(live)setValue(r);}).catch(e=>{if(live)setError(e.message);});};window.addEventListener(ISSUE_UPDATED,updated);return()=>{live=false;window.removeEventListener(ISSUE_UPDATED,updated);};},[api,url,id]);
 async function act(action:'link'|'refresh'|'submit'|'recover'){
  if(busy||!value?.canEdit)return;setBusy(true);setError('');
  try{const link=await api(url,{action,...(['link','recover'].includes(action)?{number:Number(number)}:{}),...(action==='submit'?{revision:value?.localRevision,confirmed}:{})});setValue(v=>v?{...v,link}:v);}
  catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 return <section className="ai-github-link" aria-label="GitHub Issue 关联"><h3>GitHub Issue 关联</h3><p>本地处理状态与 GitHub 状态分别显示。</p>
  {error&&<p role="alert">{error}</p>}{!value&&!error&&<p role="status">读取关联…</p>}
  {value?.link?.remote?<><a target="_blank" rel="noreferrer" href={value.link.remote.url}>{value.link.remote.repository} #{value.link.remote.number} · {value.link.remote.title}</a><p>GitHub 状态：{value.link.remote.state} · 稳定 ID {value.link.remote.id} · 核对 {value.link.remote.checkedAt}</p>{value.canEdit&&<button disabled={busy} onClick={()=>void act('refresh')}>刷新 GitHub 实际状态</button>}</>:value?.canEdit&&<>
   <form onSubmit={e=>{e.preventDefault();void act(value.link?'recover':'link');}}><label>{value.link?'原沙箱':'已有 APS'} GitHub Issue 编号<input type="number" min="1" step="1" required value={number} onChange={e=>setNumber(e.target.value)}/></label><button disabled={busy||!number}>{value.link?'核对原提报回执':'关联真实 Issue'}</button></form>
   {value.link&&<p>原沙箱提报状态：{value.link.submission}。回执未核清时不会重新创建。</p>}
   {value.canCreate?<><label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>确认将当前问题提报到隔离沙箱 {value.sandbox}</label><button disabled={busy||!confirmed||!!value.link} onClick={()=>void act('submit')}>确认沙箱提报</button></>:<p>未配置可写沙箱；当前支持关联和查询真实 GitHub Issue，生产问题库保持只读。</p>}
  </>}
  {value&&!value.canEdit&&<p>仅提报人或应用管理员可维护关联。</p>}
 </section>;
}

const labels:Record<string,string>={awaiting_dispatch:'待工作区派发',in_progress:'处理中',completed:'完成',needs_attention:'需要处理',waiting:'排队',queued:'排队',executing:'执行中',failed:'失败',cancelled:'已取消',interrupted:'已中断'};
export function CollaborationBuilder({api,initialTaskId}:{api:QueryApi;initialTaskId?:string}){
 const [tasks,setTasks]=useState<CollaborationTask[]>([]),[selected,setSelected]=useState(initialTaskId||''),[text,setText]=useState(''),[role,setRole]=useState('APS-Test'),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[canRead,setCanRead]=useState(false),[directRead,setDirectRead]=useState(false),[roles,setRoles]=useState<string[]>([]);
 const requestId=useRef<string>(),sending=useRef(false);
 const [receipt,setReceipt]=useState(''),[canModifyCode,setCanModifyCode]=useState(false);
 useEffect(()=>{let live=true;Promise.all([api('/collaboration/tasks'),api('/collaboration/workflow-capabilities')]).then(([r,c])=>{if(live){setTasks(r.tasks);setCanModifyCode(c.builder.canModifyCode!==false);setDirectRead(c.builder.platformRead);setCanRead(c.builder.platformRead||c.builder.workspaceAgentRead);setRoles(c.builder.roles.filter((v:string)=>v!=='APS-PM'));}}).catch(e=>{if(live)setError(e.message);}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[api]);
 useEffect(()=>{const update=(e:Event)=>{const task=(e as CustomEvent<CollaborationTask>).detail;setTasks(old=>[task,...old.filter(t=>t.id!==task.id)]);setSelected(task.id);};window.addEventListener(COLLABORATION_UPDATED,update);return()=>window.removeEventListener(COLLABORATION_UPDATED,update);},[]);
 const current=tasks.find(t=>t.id===selected);
 const connection=useWorkspaceBridge(api);
 const canHandoff=canModifyCode&&canRead&&connection.connected;
 const canRefresh=directRead||connection.connected;
 async function send(task?:CollaborationTask){
  if(sending.current||!canHandoff)return;sending.current=true;setBusy(true);setError('');
  try{
   if(!await connection.check())return;
   let next=task;
   if(!next){requestId.current ||= crypto.randomUUID();next=await api('/collaboration/tasks',{id:requestId.current,scope:'APS',text,roles:['APS-PM',role]});setTasks(old=>[next!,...old.filter(t=>t.id!==next!.id)]);setSelected(next!.id);}
   else next=await api('/collaboration/tasks/'+next.id);
   if(next!.deliveries.length)throw Error('该任务已有平台投递，请刷新原任务，不重复发起。');
   const claim=await api('/collaboration/tasks/'+next!.id+'/handoff',{});setTasks(old=>[claim.task,...old.filter(t=>t.id!==claim.task.id)]);
   if(!claim.sendAllowed)throw Error('已有交接请求，请核对原回执；不会重复发起。');
   submitCollaborationTask(claim.task);setNotice('已请求当前工作区助手交接，等待原平台投递回执。');requestId.current=undefined;setText('');
  }catch(e){setError((e as Error).message);}finally{sending.current=false;setBusy(false);}
 }
 async function refresh(){if(!current||busy||!canRefresh)return;setBusy(true);setError('');try{if(!directRead){if(!await connection.check())return;refreshCollaborationTask(current);setNotice('已请求工作区查询原任务，等待真实状态回传；未重新派发。');}else{const next=await api('/collaboration/tasks/'+current.id);setTasks(old=>old.map(t=>t.id===next.id?next:t));}}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function recover(){if(!current||busy||!canRefresh)return;setBusy(true);setError('');try{if(!/^dlv_[a-f\d-]{36}$/i.test(receipt.trim()))throw Error('请填写原平台投递编号。');if(!directRead){if(!await connection.check())return;refreshCollaborationTask(current,receipt.trim());setNotice('已交工作区核对原回执，未重新派发。');}else{const next=await api('/collaboration/tasks/'+current.id+'/receipt',{deliveryId:receipt.trim()});setTasks(old=>old.map(t=>t.id===next.id?next:t));}}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <section aria-label="多 Agent 构建任务"><h2>多 Agent 构建</h2><p>通过当前工作区助手交 APS-PM 协调已有角色。派发权限由平台执行；仅处理 APS 范围，资料正文不自动授权操作。</p>
  {loading&&<p role="status">读取实际任务记录…</p>}{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}{!canRead&&!loading&&!error&&<p>当前应用的平台任务查询连接尚不可用，保留已有任务，不自动重发。</p>}
  {!canModifyCode&&!loading&&<p>构建代码需由运营用户审核处理。普通用户可通过 AI 助手提出需求并讨论建议。</p>}
  <WorkspaceBridgeStatus connection={connection} destination={{page:'collaboration',id:current?.id}}/>
  <form onSubmit={e=>{e.preventDefault();void send();}}><label>协作角色 APS-PM ＋ <select value={role} disabled={!connection.embedded||busy} onChange={e=>{setRole(e.target.value);requestId.current=undefined;}}>{roles.map(r=><option key={r}>{r}</option>)}</select></label><label>APS 协作任务<textarea maxLength={4000} rows={4} required value={text} disabled={!connection.embedded||busy} onChange={e=>{setText(e.target.value);requestId.current=undefined;}} placeholder="例如：请只读核对本次排程的数量守恒并返回复核结论"/></label><button disabled={busy||!canHandoff||!text.trim()}>提交给工作区助手</button></form>
  <label>已有协作任务<select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">选择原任务</option>{tasks.map(t=><option key={t.id} value={t.id}>{labels[t.status]||t.status} · {t.text.slice(0,40)}</option>)}</select></label>
  {!tasks.length&&!loading&&!error&&<p>暂无协作任务记录。</p>}{current&&<><p>原请求 {current.id} · {labels[current.status]||current.status}</p><button disabled={busy||!canRefresh} onClick={()=>void refresh()}>刷新原任务与结果</button>{!current.deliveries.length&&!current.handoffRequestedAt&&<button disabled={busy||!canHandoff} onClick={()=>void send(current)}>继续交给工作区助手</button>}
   {!current.deliveries.length&&<><p>{current.handoffRequestedAt?'已请求聊天助手交接，尚待平台回执；不自动重发。':'尚无平台投递回执，未标记为已派发。'}</p><label>接回已有 PM 投递编号<input value={receipt} placeholder="dlv_…" onChange={e=>setReceipt(e.target.value)}/></label><button disabled={busy||!canRefresh||!receipt.trim()} onClick={()=>void recover()}>核对并接回原投递</button></>}{current.deliveries.map(d=><details key={d.id}><summary>{d.targetWorkspaceId} · {labels[d.status]||d.status}</summary><p>{d.id} · 来源 {d.sourceWorkspaceId} · {d.verifiedBy==='platform_read'?'平台直接查询':d.verifiedBy==='workspace_agent_read'?'工作区查询回传':'PM任务结果回传'}</p><pre>{d.result||'结果尚未返回'}</pre></details>)}
  </>}
 </section>;
}
