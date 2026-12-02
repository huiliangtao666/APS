import {useEffect,useState,type ReactNode} from 'react';
import {CollaborationBuilder} from './CollaborationWorkflows';
import {OntologyGraph} from './OntologyGraph';
import type {QueryApi} from './QueryReportsTypes';
import {appPath} from './app-path';
import {RuleReviewInbox} from './RuleReviewInbox';
import {RulesKnowledge} from './RulesKnowledge';
import {KnowledgeReader,KnowledgeMarkdown,type KnowledgeLink} from './KnowledgeReader';
import {DataAssetsLibrary} from './DataAssetsLibrary';

export type AgentRole={id:string;name:string;summary:string};
type SourceLink={label:string;url:string};
type Entry={id:string;title:string;number?:number;sequence?:number;fileCount?:number;meta?:string;status?:string;summary?:string;description?:string;
 createdAt?:string;updatedAt?:string;source?:string;roles?:string[];url?:string;links?:SourceLink[];sections?:{title:string;lines:string[]}[];
 attachments?:{label:string;file:string}[];validationKind?:'scenario'|'prototype'|'dataset';assets?:{id:string;kind:string;name:string;private?:boolean}[];relatedRules?:{id:string;number:number;title:string}[]};
type RecordPage={items:Entry[];note?:string;links?:SourceLink[];limited?:boolean};
type IssueEntry=Entry&{resolution:string;comments:{id:number;at:string;text:string}[]};
type ConversationAccount={id:string;username:string;own:boolean};
type Conversation={id:string;workspaceId?:string;account?:ConversationAccount;datasetId:string;datasetName:string;version:number;title:string;updatedAt:string;count:number};
type ConversationTurn={id:string;text?:string;createdAt:string;status:string;mode:string;ruleReview?:{status:string;reviewer?:string};reply?:{summary?:string;findings?:string[];recommendations?:string[]}};
const records='/collaboration/business';
const conversations='/workbooks/assistant/conversations';
const displayTime=(value?:string)=>value&&Number.isFinite(Date.parse(value))?new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Singapore',hour12:false}):'';
const entryDate=(item:Entry)=>item.updatedAt?displayTime(item.updatedAt):item.createdAt?.slice(0,10);
const categories=[['requirements','需求设计'],['rules','规则与约束'],['code','代码'],['ontology','知识图谱'],['scenarios','验证场景'],['issues','问题'],['development','开发任务']] as const;
const progress:Record<string,string>={queued:'排队',submitting:'发送中',waiting:'等待处理',running:'处理中',calculating:'计算中',completed:'已完成',failed:'处理失败',cancelled:'已取消',interrupted:'已中断',unconfirmed:'回执待核实'};
const requestText:Record<string,string>={consult:'排程咨询',plan:'调整计划','direct-plan':'直接试排','apply-plan':'确认调整计划',apply:'确认执行建议',rules:'优化规则'};

function useRecord<T>(api:QueryApi,url:string|undefined){
 const [attempt,setAttempt]=useState(0);
 const [result,setResult]=useState<{url:string;data?:T;error?:string}>();
 useEffect(()=>{
  if(!url)return;
  let active=true;
  api(url).then(data=>{if(active)setResult({url,data});}).catch(error=>{if(active)setResult({url,error:error.message});});
  return()=>{active=false;};
 },[api,url,attempt]);
 const retry=()=>{setResult(undefined);setAttempt(value=>value+1);};
 return {data:result?.url===url?result?.data:undefined,error:result?.url===url?result?.error:undefined,loading:!!url&&result?.url!==url,retry};
}

function Status({loading,error,retry}:{loading:boolean;error?:string;retry:()=>void}){
 if(error)return <p role="alert">{error} <button type="button" onClick={retry}>重试</button></p>;
 if(loading)return <p role="status">正在读取…</p>;
 return null;
}

export function WorkspaceColumns({left,right,label}:{left:ReactNode;right:ReactNode;label:string}){
 return <section className="ai-columns" aria-label={label}>
  <aside className="ai-column-list" aria-label={`${label}清单`}>{left}</aside>
  <article className="ai-column-detail" aria-label={`${label}明细`}>{right}</article>
 </section>;
}

function Sources({links=[],onOpen}:{links?:SourceLink[];onOpen?:(link:KnowledgeLink)=>void}){
 return links.length>0&&<ul className="ai-sources">{links.map(link=><li key={link.url+link.label}>
  <button type="button" className="ai-inline-link" onClick={()=>onOpen?.(link)}>{link.label}</button>
 </li>)}</ul>;
}

function ReadableText({value,base,onOpen}:{value:string;base?:string;onOpen?:(link:KnowledgeLink)=>void}){
 if(onOpen)return <KnowledgeMarkdown text={value} base={base||"https://github.com/huiliangtao666/APS/blob/main/README.md"} onOpen={onOpen}/>;
 const lines=value.replace(/<!--[\s\S]*?-->/g,'').replace(/```[\s\S]*?```/g,'').split('\n').map(line=>line.trim()).filter(Boolean);
 return <div className="ai-readable-text">{lines.map((line,index)=>{
  const text=line.replace(/\[([^\]]+)\]\([^)]*\)/g,'$1').replace(/[`*_]/g,'');
  if(/^#{1,6}\s/.test(text))return <h4 key={index}>{text.replace(/^#+\s+/,'')}</h4>;
  return <p key={index}>{text.replace(/^[-+]\s+/,'• ')}</p>;
 })}</div>;
}

function EntryHeading({entry}:{entry:Entry}){
 const details=[entry.meta,entry.number&&`GitHub #${entry.number}`,entry.status,
  entry.updatedAt?`更新于 ${entryDate(entry)}`:entryDate(entry),entry.source,entry.fileCount!==undefined&&`${entry.fileCount} 项文件`].filter(Boolean);
 return <header className="ai-record-header">
  <h2>{entry.sequence&&`${entry.sequence}. `}{entry.title}</h2>
  {!!details.length&&<p>{details.join(' · ')}</p>}
 </header>;
}

function IssuesDetail({api,entry,onOpen}:{api:QueryApi;entry:Entry;onOpen?:(link:KnowledgeLink)=>void}){
 const detail=useRecord<IssueEntry>(api,records+'/issues/'+encodeURIComponent(entry.id));
 return <><EntryHeading entry={entry}/><Status {...detail}/>{detail.data&&<>
  <h3>问题内容</h3>{detail.data.description?<ReadableText base={entry.url} onOpen={onOpen} value={detail.data.description}/>:<p>原记录未填写问题描述。</p>}
  <h3>处理情况</h3>
  {detail.data.resolution&&<ReadableText base={entry.url} onOpen={onOpen} value={detail.data.resolution}/>}
  {!detail.data.resolution&&!detail.data.comments.length&&<p>当前状态为{entry.status}。详细处理记录见原问题。</p>}
  {[...detail.data.comments].sort((a,b)=>b.at.localeCompare(a.at)).map((comment,index)=><details key={comment.id} open={index===0}><summary>{displayTime(comment.at)} 的处理记录</summary><ReadableText base={entry.url} onOpen={onOpen} value={comment.text}/></details>)}
 </>}<Sources onOpen={onOpen} links={entry.url?[{label:'打开 Issue Log 原记录',url:entry.url}]:undefined}/></>;
}

function EntryDetail({entry,onOpen}:{entry:Entry;onOpen?:(link:KnowledgeLink)=>void}){
 return <><EntryHeading entry={entry}/>{entry.summary&&<p className="ai-entry-lead">{entry.summary}</p>}
  {entry.roles?.length? <p>相关角色 {entry.roles.join('、')}</p>:null}
  {entry.description&&(entry.summary?<details><summary>查看任务原说明</summary><ReadableText base={entry.url} onOpen={onOpen} value={entry.description}/></details>:
   <><h3>工作内容与进度</h3><ReadableText base={entry.url} onOpen={onOpen} value={entry.description}/></>)}
  {entry.sections?.map(section=><section key={section.title}><h3>{section.title}</h3><ul>{section.lines.map(line=><li key={line}>{line}</li>)}</ul></section>)}
  {!!entry.attachments?.length&&<section><h3>下载数据</h3><ul className="ai-attachments">
   {entry.attachments.map(({label,file})=><li key={file}>
    <a href={appPath('/knowledge/validation/'+encodeURIComponent(file))} download={label+'.zip'}>{label} <small>ZIP ↓</small></a>
   </li>)}
  </ul></section>}
  {entry.id==='aps-ontology-v7'&&<OntologyGraph/>}
  {!!entry.assets?.length&&<section className="ai-validation-links"><h3>交互原型与配套原件</h3><ul>{entry.assets.map(asset=><li key={asset.id}><button type="button" className="ai-inline-link" onClick={()=>onOpen?.({label:asset.name,url:'aps-asset:'+asset.id})}>{asset.kind==='prototype'?'体验交互原型':asset.kind==='text'?'查看独立算例':'查看完整数据与文件清单'}：{asset.name}</button>{asset.private&&<small> · 完整原件，仅 APS 成员可读</small>}</li>)}</ul></section>}
  {!!entry.relatedRules?.length&&<section><h3>关联业务规则</h3><ul>{entry.relatedRules.map(rule=><li key={rule.id}><button type="button" className="ai-inline-link" onClick={()=>onOpen?.({label:rule.title,url:'aps-rule:'+rule.id})}>{rule.number}. {rule.title}</button></li>)}</ul><p className="ai-validation-boundary">此处关联业务主题，资料归档和原型体验不会自动提升规则成熟度。</p></section>}
  <Sources onOpen={onOpen} links={entry.url?[{label:'打开原记录',url:entry.url}]:entry.links}/>
 </>;
}

export function ProjectKnowledge({api}:{api:QueryApi}){
 const [category,setCategory]=useState<(typeof categories)[number][0]>('requirements'),[selected,setSelected]=useState('');
 const [reading,setReading]=useState<KnowledgeLink[]>([]);
 const [validationFilter,setValidationFilter]=useState(''),[validationSearch,setValidationSearch]=useState('');
 const onOpen=(link:KnowledgeLink)=>setReading(history=>[...history,link]);
 const recordsPage=useRecord<RecordPage>(api,['rules','ontology'].includes(category)?undefined:records+'?section='+category);
 const items=recordsPage.data?.items||[];
 const visible=category==='scenarios'?items.filter(item=>(!validationFilter||item.validationKind===validationFilter)&&(!validationSearch.trim()||[item.title,item.meta,item.summary,...(item.sections||[]).flatMap(section=>section.lines)].join(' ').toLocaleLowerCase().includes(validationSearch.trim().toLocaleLowerCase()))):items;
 const entry=visible.find(item=>item.id===selected)||visible[0];
 const navigation=<nav className="ai-filter" aria-label="知识分类">{categories.map(([id,label])=><button key={id} type="button" aria-current={category===id?'page':undefined} onClick={()=>{setCategory(id);setSelected('');setReading([]);}}>{label}</button>)}</nav>;
 if(category==='rules')return <RulesKnowledge api={api} navigation={navigation}/>;
 if(category==='ontology')return <DataAssetsLibrary api={api} navigation={navigation}/>;
 return <WorkspaceColumns label="项目知识库" left={<>
  {navigation}
  <Status {...recordsPage}/>
  {category==='scenarios'&&<div className="ai-validation-filters"><p>已归档 {items.length} 项验证资料，包含交互原型、完整场景和仿真数据。</p><label>查找验证资料<input type="search" value={validationSearch} onChange={event=>setValidationSearch(event.target.value)} placeholder="例如：分钟、UAT-09、五类查询"/></label><div className="ai-filter" aria-label="验证资料类型">{[['','全部'],['scenario','业务场景'],['prototype','交互原型'],['dataset','仿真数据']].map(([value,label])=><button key={value} type="button" aria-pressed={validationFilter===value} onClick={()=>{setValidationFilter(value);setSelected('');setReading([]);}}>{label}（{items.filter(item=>!value||item.validationKind===value).length}）</button>)}</div></div>}
  <div className="ai-record-list">{visible.map(item=><button type="button" key={item.id} aria-pressed={entry?.id===item.id} onClick={()=>{setSelected(item.id);setReading([]);}}>
   <strong>{item.sequence?`${item.sequence}. `:''}{item.title}</strong>
   {(item.meta||item.number||item.status||entryDate(item))&&<small>{[item.meta,item.number&&`GitHub #${item.number}`,item.status,entryDate(item)].filter(Boolean).join(' · ')}</small>}
  </button>)}</div>
  {recordsPage.data&&!items.length&&<p>此处暂无记录。</p>}
  {items.length>0&&!visible.length&&<p>没有符合条件的验证资料。</p>}
  {recordsPage.data?.limited&&<p>显示当前批次，完整清单见原入口。</p>}
  <Sources links={recordsPage.data?.links} onOpen={onOpen}/>
 </>} right={reading.length?<KnowledgeReader api={api} link={reading[reading.length-1]} onOpen={onOpen} onBack={()=>setReading(history=>history.slice(0,-1))}/>:<>
  {recordsPage.data?.note&&<p className="ai-notice">{recordsPage.data.note}</p>}
  {entry?(category==='issues'?<IssuesDetail api={api} entry={entry} onOpen={onOpen}/>:<EntryDetail entry={entry} onOpen={onOpen}/>):
   <p className="ai-empty">{recordsPage.loading?'正在读取项目知识库…':'选择左侧记录查看业务内容。'}</p>}
 </>}/>;
}

export function ConversationDesk({api,controls}:{api:QueryApi;controls:ReactNode}){
 const [selection,setSelection]=useState('');
 const listing=useRecord<{user:string;scope?:'all'|'own';canReviewRules?:boolean;items:Conversation[]}>(api,conversations);
 const items=listing.data?.items||[];
 const current=items.find(item=>item.id===selection)||items[0];
 const detail=useRecord<Conversation&{turns:ConversationTurn[]}>(api,current&&conversations+'/'+encodeURIComponent(current.id));
 const accounts=new Map<string,{username:string;datasets:Map<string,Conversation[]>}>();
 for(const item of items){
  const id=item.account?.id||'self';
  const account=accounts.get(id)||{username:item.account?.username||listing.data?.user||'当前登录用户',datasets:new Map<string,Conversation[]>()};
  const group=account.datasets.get(item.datasetId)||[];
  group.push(item);
  account.datasets.set(item.datasetId,group);
  accounts.set(id,account);
 }
 const username=current?.account?.username||listing.data?.user||'用户';
 function refresh(){listing.retry();detail.retry();}
 useEffect(()=>{if(typeof window==='undefined')return;window.addEventListener('aps-permissions-updated',refresh);return()=>window.removeEventListener('aps-permissions-updated',refresh);},[api]);
 return <WorkspaceColumns label="排程对话" left={<>
  <header className="ai-list-header"><h2>{listing.data?.scope==='all'?'所有用户的排程对话':'排程对话'}</h2><button type="button" onClick={refresh}>刷新</button></header>
  <Status {...listing}/>{listing.data&&!items.length&&<p>暂无已保存的排程对话。</p>}
  {[...accounts].map(([id,account])=><section key={id} className="ai-conversation-account" aria-label={account.username}>
   <h3>{account.username}</h3>
   {[...account.datasets.values()].map(group=><div key={group[0].datasetId}>
    <h4>{group[0].datasetName}</h4><div className="ai-record-list">{group.map(item=><button key={item.id} type="button" aria-pressed={current?.id===item.id} onClick={()=>setSelection(item.id)}>
     <strong>{item.title}</strong><small>{item.workspaceId&&item.workspaceId+' · '}V{item.version} · {item.count} 轮 · {displayTime(item.updatedAt)}</small>
    </button>)}</div>
   </div>)}
  </section>)}
 </>} right={<>
  {listing.data?.canReviewRules&&<RuleReviewInbox api={api} onReviewed={refresh} onConversation={id=>{setSelection(id);refresh();}}/>}
  {current?.account?.own!==false&&<div className="ai-conversation-controls">{controls}</div>}
  <Status {...detail}/>
  {current&&<h2>{username} · {current.datasetName} · V{current.version}{current.workspaceId&&' · '+current.workspaceId}</h2>}
  {detail.data?.turns.map(turn=><section className="ai-chat-turn" key={turn.id}>
   <div className="ai-chat-user"><small>{username} · {displayTime(turn.createdAt)}</small><p>{turn.text||requestText[turn.mode]||'排程请求'}</p></div>
   <div className="ai-chat-reply"><small>AI 排程助手 · {progress[turn.status]||turn.status}</small>
    {turn.reply?.summary&&<p>{turn.reply.summary}</p>}
    {turn.reply?.findings?.length?<ul>{turn.reply.findings.map((finding,index)=><li key={index}>{finding}</li>)}</ul>:null}
    {turn.reply?.recommendations?.length?<ul>{turn.reply.recommendations.map((suggestion,index)=><li key={index}>{suggestion}</li>)}</ul>:null}
    {turn.ruleReview&&<p role="status">{turn.ruleReview.status==='approved'?'规则已完成修改，由 '+turn.ruleReview.reviewer+' 审核。':turn.ruleReview.status==='cancelled'?'该规则建议已由 '+turn.ruleReview.reviewer+' 取消，规则库未修改。':'由运营用户审核后统一处理。'}</p>}
    {!turn.reply&&<p>{progress[turn.status]||'暂无回复'}</p>}
   </div>
  </section>)}
 </>}/>;
}

export function AgentDesk({api,roles,initialTask}:{api:QueryApi;roles:AgentRole[];initialTask?:{id?:string}}){
 const [role,setRole]=useState(''),[filter,setFilter]=useState('全部');
 const [reading,setReading]=useState<KnowledgeLink[]>([]);
 const onOpen=(link:KnowledgeLink)=>setReading(history=>[...history,link]);
 const current=roles.find(item=>item.id===role)||roles[0];
 const tasks=useRecord<RecordPage>(api,current&&records+'?section=agents&role='+encodeURIComponent(current.id));
 const items=tasks.data?.items||[];
 const visible=filter==='全部'?items:items.filter(item=>filter==='进行中'?['进行中','待复核'].includes(item.status||''):item.status===filter);
 return <WorkspaceColumns label="项目 Agent" left={<div className="ai-record-list">{roles.map(item=><button type="button" key={item.id} aria-pressed={current?.id===item.id} onClick={()=>{setRole(item.id);setFilter('全部');setReading([]);}}>
  <strong>{item.name} · {item.id}</strong><small>{item.summary}</small>
 </button>)}</div>} right={reading.length?<KnowledgeReader api={api} link={reading[reading.length-1]} onOpen={onOpen} onBack={()=>setReading(history=>history.slice(0,-1))}/>:<>
  {current&&<><h2>{current.name} · {current.id}</h2><p>{current.summary}</p></>}
  <div className="ai-filter" aria-label="任务状态">{['全部','进行中','已完成','待处理'].map(status=><button key={status} type="button" aria-pressed={status===filter} onClick={()=>setFilter(status)}>{status}</button>)}<button type="button" onClick={tasks.retry}>刷新</button></div>
  <Status {...tasks}/>{tasks.data?.note&&<p className="ai-notice">{tasks.data.note}</p>}
  {tasks.data&&!visible.length&&<p>当前条件下没有可核实的工作记录。</p>}
  {visible.map(item=><details className="ai-task-record" key={item.id}><summary><strong>{item.title}</strong> <span>{item.status}</span></summary><EntryDetail entry={item} onOpen={onOpen}/></details>)}
  <Sources links={tasks.data?.links} onOpen={onOpen}/>
  <details className="ai-task-record" open={initialTask?true:undefined}><summary>提交协作任务与查看回执</summary><CollaborationBuilder api={api} initialTaskId={initialTask?.id}/></details>
 </>}/>;
}
