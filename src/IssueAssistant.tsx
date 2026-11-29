import {useEffect,useId,useRef,useState} from 'react';
import {AgentIcon} from './AssistantVisuals';
import {sendIssueRequest} from './issue-bridge';
import {approvesPreviousPlan} from './lib/assistant-plan-intent';
import {issueTime,updateIssue,type IssueDetail,type IssueTurn} from './issue-types';
import {clearIssueWorkspaceLaunch,issueWorkspaceUrl,readIssueWorkspaceLaunch,type IssueWorkspaceLaunch} from './issue-workspace-launch';
import {useWorkspaceBridge,WorkspaceBridgeStatus} from './WorkspaceBridge';
import type {QueryApi} from './QueryReportsTypes';

const pendingStatuses=new Set(['pending','running']);
function confirmsIssueExecution(text:string){
 return approvesPreviousPlan(text)||
  /^(?:(?:我\s*)?(?:(?:现(?:在)|已(?:经)?)\s*)?(?:确认|同意|可以|批准)\s*(?:直接|立即)?\s*执行|(?:请\s*)?执行(?:这条|上一条)?(?:处理)?建议|(?:请\s*)?按(?:照)?(?:这条|上一条|刚才的)(?:处理)?(?:建议|方案)\s*执行)\s*[。！!]*$/.test(text.trim());
}
const replyLabels={answer:'分析结果',proposal:'处理建议',applied:'执行结果',blocked:'处理受阻'} as const;

export function IssueAssistant({api,issue,unsaved,onRefresh,launch}:{api:QueryApi;issue:IssueDetail;unsaved:boolean;onRefresh:()=>void;launch?:IssueWorkspaceLaunch}){
 const heading=useId();
 const [open,setOpen]=useState(true),[text,setText]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const submitting=useRef(false);
 const active=issue.assistant.find(turn=>pendingStatuses.has(turn.status));
 const latest=[...issue.assistant].reverse().find(turn=>turn.revision===issue.revision&&turn.reply?.state==='proposal');
 const proposal=latest&&!issue.assistant.some(turn=>turn.proposalId===latest.id&&turn.status!=='cancelled')?latest:undefined;
 const closed=issue.status==='closed';
 const connection=useWorkspaceBridge(api,open&&!closed&&issue.canEdit);
 const {embedded,connected,check}=connection;
 const unavailable=embedded&&!connected;
 useEffect(()=>{
  if(!launch||!connected||unsaved||readIssueWorkspaceLaunch()?.requestId!==launch.requestId)return;
  const turn=issue.assistant.find(item=>item.id===launch.requestId&&item.mine);
  if(!turn||!issue.canEdit||closed||turn.revision!==issue.revision||(turn.mode==='execute'&&!issue.canExecute)){
   clearIssueWorkspaceLaunch(launch.requestId);
   setError('无法交接这条 AI 请求，请核对问题是否仍可处理，以及当前登录账号。');
   return;
  }
  if(turn.status===(launch.recover?'running':'pending'))sendIssueRequest(issue,turn,launch.recover);
  clearIssueWorkspaceLaunch(launch.requestId);
 },[launch,connected,unsaved,issue,closed]);
 async function launchUrl(requestId:string,recover=false){
  const appCenter=await connection.launchAppCenter();
  if(!appCenter)throw Error('暂未取得 APS 应用的工作区入口，请刷新后再提交。');
  return issueWorkspaceUrl(appCenter,{id:issue.id,requestId,recover});
 }
 const clear=()=>{setBusy(false);submitting.current=false;};
 const start=()=>{
  if(submitting.current)return false;
  submitting.current=true;setBusy(true);setError('');return true;
 };
 async function submit(confirmed?:IssueTurn){
  if(active||closed||unsaved||!issue.canEdit||unavailable||!start())return;
  const entered=text.trim();
  try{
   const authorizedByText=confirmsIssueExecution(entered);
   const approval=confirmed||(authorizedByText?proposal:undefined);
   if(!approval&&authorizedByText)throw Error('请先取得此问题的可执行建议。');
   if(approval&&!issue.canExecute)throw Error('当前账号没有执行问题修复的权限。');
   const requestId=crypto.randomUUID(),url=embedded?undefined:await launchUrl(requestId);
   if(embedded&&!await check())return;
   const next=await updateIssue(api,issue.id,{action:'request',revision:issue.revision,requestId,
    mode:approval?'execute':'analysis',...(approval?{proposalId:approval.id,text:confirmed?'':entered}:{text:entered||'请分析此问题并提出处理建议。'})});
   const turn=next.assistant.find(item=>item.id===requestId);
   if(!turn)throw Error('未找到已保存的请求，请刷新问题。');
   if(url){location.assign(url);return;}
   sendIssueRequest(next,turn);
   setText('');
  }catch(e){setError((e as Error).message);}
  finally{clear();}
 }
 async function updatePending(turn:IssueTurn,action:'cancel'|'resend'|'recover'){
  if(!start())return;
  try{
   if(action==='cancel')await updateIssue(api,issue.id,{action:'cancel',requestId:turn.id});
   else if(!embedded)location.assign(await launchUrl(turn.id,action==='recover'));
   else if(await check())sendIssueRequest(issue,turn,action==='recover');
  }catch(e){setError((e as Error).message);}
  finally{clear();}
 }
 return <aside className="issue-assistant" aria-labelledby={heading}>
  <header>
   <div><AgentIcon/><h3 id={heading}>AI问题处理助手</h3></div>
   <div className="issue-header-actions">
    <button type="button" aria-label="刷新问题处理记录" title="刷新问题处理记录" onClick={onRefresh}>刷新</button>
    <button type="button" aria-label={open?'最小化问题处理助手':'展开问题处理助手'} aria-expanded={open} onClick={()=>setOpen(value=>!value)}>{open?'−':'＋'}</button>
   </div>
  </header>
  {open&&<>
   {!closed&&issue.canEdit&&(embedded?
    <WorkspaceBridgeStatus className="issue-assistant-note" connection={connection} destination={{page:'issues',id:issue.id}}/>:
    <p className="issue-assistant-note">提交后将打开 APS 的工作区助手，继续处理当前问题。</p>)}
   <div className="issue-assistant-history" role="log" aria-label="AI问题处理对话">
    {!issue.assistant.length&&<p className="issue-muted">可请助手分析原因、提出处理建议和验证方法。</p>}
    {issue.assistant.map(turn=><article key={turn.id} className="issue-ai-turn">
     <p className="issue-ai-request">{turn.mode==='execute'?'确认执行原建议':turn.text}</p>
     <div className="issue-ai-reply">
      <small>{turn.actor} · {issueTime(turn.createdAt)}</small>
      {turn.reply?<><h4>{replyLabels[turn.reply.state]}</h4><p>{turn.reply.summary}</p>
       {turn.reply.evidence&&<details><summary>判断依据</summary><p>{turn.reply.evidence}</p></details>}
       {turn.reply.suggestion&&<details open><summary>建议</summary><p>{turn.reply.suggestion}</p></details>}
       {turn.reply.verification&&<details><summary>验证方法或结果</summary><p>{turn.reply.verification}</p></details>}
      </>:<p role="status">{turn.status==='pending'?'等待工作区接收':turn.status==='running'?'工作区正在处理':'已撤回'}</p>}
      {turn.id===proposal?.id&&issue.canExecute&&!active&&!closed&&!unsaved&&<button className="issue-primary" type="button" disabled={busy||unavailable}
       onClick={()=>void submit(turn)}>确认执行</button>}
      {turn.id===proposal?.id&&!issue.canExecute&&!closed&&<small>执行需要应用管理员权限。</small>}
      {turn.mine&&turn.status==='pending'&&<div className="issue-header-actions">
       <button type="button" disabled={busy||unavailable} onClick={()=>void updatePending(turn,'resend')}>重新发送</button>
       <button type="button" disabled={busy} onClick={()=>void updatePending(turn,'cancel')}>撤回请求</button>
      </div>}
      {turn.mine&&turn.status==='running'&&<div className="issue-header-actions">
       <button type="button" disabled={busy||unavailable} onClick={()=>void updatePending(turn,'recover')}>核对原请求</button>
       {turn.mode==='analysis'&&<button type="button" disabled={busy} onClick={()=>void updatePending(turn,'cancel')}>撤回分析</button>}
      </div>}
     </div>
    </article>)}
   </div>
   {error&&<p className="issue-error issue-assistant-note" role="alert">{error}</p>}
   {closed?<p className="issue-muted issue-assistant-note">问题已确认关闭，可以回看处理记录。</p>:
    issue.canEdit&&<form className="issue-assistant-form" onSubmit={e=>{e.preventDefault();void submit();}}>
     {unsaved&&<small>请先保存问题明细。</small>}
     <textarea aria-label="向AI问题处理助手提问" rows={3} maxLength={2000} value={text} disabled={busy||!!active}
      onChange={e=>setText(e.target.value)} placeholder="输入要分析的问题或补充说明"/>
     <button type="submit" className="issue-primary" disabled={busy||!!active||unsaved||unavailable}>{text.trim()?'发送':'提交AI分析'}</button>
    </form>}
  </>}
 </aside>;
}
