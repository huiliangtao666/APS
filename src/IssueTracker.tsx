import {useEffect,useId,useState} from 'react';
import {appPath} from './app-path';
import {IssueAssistant} from './IssueAssistant';
import type {IssueWorkspaceLaunch} from './issue-workspace-launch';
import {ISSUE_UPDATED,issuePath,issueStatuses,issueTime,updateIssue,type IssueDetail,type IssueStatus,type IssueSummary} from './issue-types';
import type {QueryApi} from './QueryReportsTypes';

const emptyFilters={q:'',reporter:'',status:'',from:'',to:''};
type Page={items:IssueSummary[];total:number;nextOffset:number|null};

export function IssueTracker({api,selected,onSelect,launch}:{api:QueryApi;selected?:string;onSelect:(id?:string)=>void;launch?:IssueWorkspaceLaunch}){
 const [draft,setDraft]=useState(emptyFilters),[filters,setFilters]=useState(emptyFilters),[offset,setOffset]=useState(0);
 const [page,setPage]=useState<Page>(),[issue,setIssue]=useState<IssueDetail>(),[refresh,setRefresh]=useState(0),[error,setError]=useState('');
 const [loading,setLoading]=useState(true);
 const title=useId();
 const reload=()=>setRefresh(value=>value+1);
 useEffect(()=>{
  const receive=(event:Event)=>{
   const updated=(event as CustomEvent<IssueSummary|IssueDetail>).detail;
   if(selected){
    if(updated.id===selected&&'revision' in updated)setIssue(previous=>previous?.id===updated.id&&previous.updatedAt>updated.updatedAt?previous:updated);
   }else reload();
  };
  window.addEventListener(ISSUE_UPDATED,receive);
  return()=>window.removeEventListener(ISSUE_UPDATED,receive);
 },[selected]);
 useEffect(()=>{
  let live=true;
  setLoading(true);setError('');
  const query=new URLSearchParams({...filters,offset:String(offset)});
  api(selected?issuePath(selected):'/issues?'+query.toString()).then(result=>{
   if(!live)return;
   if(selected)setIssue(previous=>previous&&previous.id===result.id&&previous.updatedAt>result.updatedAt?previous:result);
   else setPage(result);
  }).catch(e=>{if(live)setError(e.message);}).finally(()=>{if(live)setLoading(false);});
  return()=>{live=false;};
 },[api,selected,filters,offset,refresh]);
 function search(next:typeof emptyFilters){
  setFilters({...next});setOffset(0);
 }
 if(selected)return <section className="issue-tracker" aria-labelledby={title}>
  <header className="issue-page-header"><div><button type="button" onClick={()=>onSelect()}>← 返回问题清单</button>
   <h2 id={title}>{issue?.id===selected?issue.number+' · 问题明细':'问题明细'}</h2></div><button type="button" onClick={reload}>刷新</button></header>
  {error&&<p className="issue-error" role="alert">{error}</p>}
  {issue?.id===selected?<IssueEditor key={issue.id} api={api} issue={issue} onRefresh={reload} launch={launch?.id===selected?launch:undefined}/>:loading&&<p role="status">正在读取问题明细…</p>}
 </section>;
 return <section className="issue-tracker" aria-labelledby={title}>
  <header className="issue-page-header"><h2 id={title}>问题跟踪</h2><button type="button" onClick={reload}>刷新</button></header>
  <form className="issue-filters" onSubmit={e=>{e.preventDefault();search(draft);}}>
   <label>问题编号 / 关键词<input value={draft.q} maxLength={120} onChange={e=>setDraft({...draft,q:e.target.value})}/></label>
   <label>提报人<input value={draft.reporter} maxLength={100} onChange={e=>setDraft({...draft,reporter:e.target.value})}/></label>
   <label>状态<select value={draft.status} onChange={e=>setDraft({...draft,status:e.target.value})}><option value="">全部</option>
    {Object.entries(issueStatuses).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
   <label>提报日期从<input type="date" value={draft.from} max={draft.to||undefined} onChange={e=>setDraft({...draft,from:e.target.value})}/></label>
   <label>提报日期至<input type="date" value={draft.to} min={draft.from||undefined} onChange={e=>setDraft({...draft,to:e.target.value})}/></label>
   <div className="issue-header-actions"><button className="issue-primary" type="submit">查询</button>
    <button type="button" onClick={()=>{setDraft(emptyFilters);search(emptyFilters);}}>重置</button></div>
  </form>
  {error&&<p className="issue-error" role="alert">{error}</p>}
  {loading&&<p role="status">正在读取问题清单…</p>}
  {page&&<><div className="issue-table-scroll"><table aria-label="问题清单">
   <thead><tr><th scope="col">问题编号</th><th scope="col">问题描述</th><th scope="col">提报人</th><th scope="col">提报时间</th><th scope="col">状态</th><th scope="col">更新时间</th></tr></thead>
   <tbody>{page.items.map(item=><tr key={item.id}>
    <th scope="row"><button className="issue-link" type="button" onClick={()=>onSelect(item.id)}>{item.number}</button></th>
    <td><span className="issue-excerpt" title={item.description}>{item.description}</span></td>
    <td>{item.reporter}</td><td>{issueTime(item.createdAt)}</td><td><IssueState status={item.status}/></td><td>{issueTime(item.updatedAt)}</td>
   </tr>)}</tbody>
  </table>{!page.items.length&&<p className="issue-list-empty">暂无符合条件的问题。</p>}</div>
  <footer className="issue-pagination"><span>共 {page.total} 条</span>
   <button type="button" disabled={!offset||loading} onClick={()=>setOffset(value=>Math.max(0,value-50))}>上一页</button>
   <button type="button" disabled={page.nextOffset===null||loading} onClick={()=>setOffset(page.nextOffset!)}>下一页</button>
  </footer></>}
 </section>;
}

function IssueState({status}:{status:IssueStatus}){return <span className={'issue-state issue-state-'+status}>{issueStatuses[status]}</span>;}

function IssueEditor({api,issue,onRefresh,launch}:{api:QueryApi;issue:IssueDetail;onRefresh:()=>void;launch?:IssueWorkspaceLaunch}){
 const [draft,setDraft]=useState<{description:string;verification:string;status:IssueStatus;revision:number}>();
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 const value=draft??issue,active=issue.assistant.some(turn=>turn.status==='pending'||turn.status==='running');
 const canEdit=issue.canEdit&&issue.status!=='closed'&&!active&&!busy;
 const unsaved=!!draft&&(draft.description!==issue.description||draft.verification!==issue.verification||draft.status!==issue.status);
 function change(change:Partial<typeof value>){
  setDraft({description:value.description,verification:value.verification,status:value.status,revision:value.revision,...change});
  setMessage('');setError('');
 }
 async function save(){
  if(!canEdit||!unsaved||!draft||!draft.description.trim())return;
  setBusy(true);setError('');
  try{await updateIssue(api,issue.id,{...draft,action:'edit'});setDraft(undefined);setMessage(draft.status==='closed'?'问题已确认关闭。':'问题明细已保存。');}
  catch(e){setError((e as Error).message);}
  finally{setBusy(false);}
 }
 const {context}=issue;
 const revisions=issue.history.filter(event=>event.type==='description');
 return <div className="issue-detail-layout">
  <form className="issue-detail-form" onSubmit={e=>{e.preventDefault();void save();}}>
   <div className="issue-detail-title"><IssueState status={issue.status}/><span>{issue.reporter} · {issueTime(issue.createdAt)}</span></div>
   <dl className="issue-origin"><dt>来源页面</dt><dd>{context.page||'—'}</dd>
    {context.businessDate&&<><dt>业务日期</dt><dd>{context.businessDate}</dd></>}
    {context.datasetId&&<><dt>数据集 / 排程</dt><dd>{[context.datasetId,context.planLabel].filter(Boolean).join(' · ')}</dd></>}
    <dt>更新时间</dt><dd>{issueTime(issue.updatedAt)}</dd></dl>
   <label>问题描述<textarea rows={5} required maxLength={6000} value={value.description} readOnly={!canEdit}
    onChange={e=>change({description:e.target.value})}/></label>
   {!!revisions.length&&<details><summary>描述修改记录（{revisions.length}）</summary>
    <ul>{revisions.map((event,index)=><li key={index}><small>{issueTime(event.at)} · {event.actor}</small><p>{event.before}</p></li>)}</ul></details>}
   {!!issue.images.length&&<section aria-label="问题截图"><h3>截图（{issue.images.length}）</h3>
    <ul className="issue-screenshots">{issue.images.map((image,index)=>{
     const url=appPath('/api'+issuePath(issue.id)+'/screenshots/'+encodeURIComponent(image.name));
     return <li key={image.name}><a href={url} target="_blank" rel="noopener noreferrer"><img loading="lazy" src={url} alt={'查看截图 '+(index+1)}/><span>截图 {index+1}</span></a></li>;
    })}</ul>
   </section>}
   <label>验证方法<textarea rows={3} maxLength={4000} value={value.verification} readOnly={!canEdit}
    onChange={e=>change({verification:e.target.value})}/></label>
   <label className="issue-state-select">问题状态<select value={value.status} disabled={!canEdit} onChange={e=>change({status:e.target.value as IssueStatus})}>
    {Object.entries(issueStatuses).map(([status,label])=><option key={status} value={status}>{label}</option>)}</select></label>
   {issue.canEdit&&issue.status!=='closed'&&<div className="issue-save-row">
    <button type="submit" className="issue-primary" disabled={!canEdit||!unsaved||!value.description.trim()}>保存明细</button>
    {unsaved&&<button type="button" onClick={()=>{setDraft(undefined);setError('');}}>放弃编辑</button>}
    {value.status==='closed'&&<span>保存后将关闭此问题。</span>}
   </div>}
   {message&&<p role="status">{message}</p>}{error&&<p className="issue-error" role="alert">{error}</p>}
   <details><summary>处理记录（{issue.history.length}）</summary><ul className="issue-timeline">
    {issue.history.map((event,index)=><li key={index}><span>{issueTime(event.at)} · {event.actor}</span>
     <p>{event.text}{event.status&&' '+issueStatuses[event.status]}</p></li>)}</ul></details>
  </form>
  <IssueAssistant api={api} issue={issue} unsaved={unsaved} onRefresh={onRefresh} launch={launch}/>
 </div>;
}
