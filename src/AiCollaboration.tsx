import {useCallback,useEffect,useRef,useState,type ReactNode} from 'react';
import {WorkbookChangeHistory} from './WorkbookChangeHistory';
import {IssueTracker} from './IssueTracker';
import {GitHubIssueLink,CollaborationBuilder} from './CollaborationWorkflows';
import {workbookPlanId,workbookPlanLabel} from './lib/workbook-run-status.mjs';
import {praetor,notifyContext} from './praetor-bridge';
import type {QueryApi,QueryIdentity} from './QueryReportsTypes';
import './AiCollaboration.css';

type Category={id:string;label:string;path?:string;url?:string};
type Item={id:string;name:string;kind:string;path?:string;url:string;state?:string;size?:number;blobSha?:string;sha256?:string;preview?:string|null;note?:string;updatedAt?:string;previewTruncated?:boolean};
type Source={sha:string;url:string;observedAt:string;live?:boolean};
type Listing={items:Item[];source:Source;path?:string;limited?:boolean;baseline?:{id:string;version:string;path:string;readmePath?:string}};
type Catalog={categories:Category[];problemAssistant:{available:boolean;message:string;code:string};builder:{available:boolean;message:string;code:string};contentPolicy:string};
const base='/collaboration';
const query=(route:string,params:Record<string,string>)=>base+route+'?'+new URLSearchParams(params).toString();
const taskLabels:Record<string,string>={queued:'排队',submitting:'发送中',waiting:'等待处理',running:'进行中',calculating:'计算中',completed:'完成',failed:'失败',cancelled:'已取消',interrupted:'已中断',unconfirmed:'回执待核实'};

function Directory({category,path,api,sha,onSelect}:{category:Category;path?:string;api:QueryApi;sha:string;onSelect:(item:Item,source:Source)=>void}){
 const [listing,setListing]=useState<Listing>(),[error,setError]=useState(''),[attempt,retry]=useState(0);
 useEffect(()=>{let live=true;setListing(undefined);setError('');
  api(query('/knowledge',{category:category.id,ref:sha,...(path?{path}:{})})).then(r=>{if(live)setListing(r);}).catch(e=>{if(live)setError(e.message);});
  return()=>{live=false;};
 },[api,category.id,path,sha,attempt]);
 return <div className="ai-tree-entries">
  {!listing&&!error&&<p role="status">加载中…</p>}
  {error&&<p role="alert">{error} <button onClick={()=>retry(n=>n+1)}>重试</button></p>}
  {listing?.baseline&&<button onClick={()=>onSelect({id:'active-baseline',name:`当前基线 ${listing.baseline!.id} / ${listing.baseline!.version}`,path:'docs/requirements/'+listing.baseline!.path,kind:'file',url:`https://github.com/huiliangtao666/APS/blob/${sha}/docs/requirements/${listing.baseline!.path}`},listing.source)}>当前基线 {listing.baseline.id} / {listing.baseline.version}</button>}
  {listing&&!listing.items.length&&<p>此目录暂无记录。</p>}
  {listing?.items.map(item=>item.kind==='directory'?<Folder key={item.id} category={category} item={item} api={api} sha={sha} onSelect={onSelect}/>:<button key={item.id} onClick={()=>onSelect(item,listing.source)}>{item.name}{item.state&&<small> · {item.state}</small>}</button>)}
  {listing?.limited&&<p>当前仅显示首批记录，完整目录请使用 GitHub 原入口。</p>}
 </div>;
}
function Folder({category,item,api,sha,onSelect}:{category:Category;item:Item;api:QueryApi;sha:string;onSelect:(item:Item,source:Source)=>void}){
 const [open,setOpen]=useState(false);
 return <details onToggle={e=>setOpen(e.currentTarget.open)}><summary>{item.name}</summary>{open&&<Directory category={category} path={item.path} api={api} sha={sha} onSelect={onSelect}/>}</details>;
}
function CategoryDirectory({category,api,sha,onSelect}:{category:Category;api:QueryApi;sha:string;onSelect:(item:Item,source:Source)=>void}){
 const [open,setOpen]=useState(false);
 return <details onToggle={e=>setOpen(e.currentTarget.open)}><summary>{category.label}</summary>
  {open&&<><Directory category={category} api={api} sha={sha} onSelect={onSelect}/>{category.url&&<a href={category.url} target="_blank" rel="noreferrer">打开 GitHub 原入口 ↗</a>}</>}
 </details>;
}
function Knowledge({api,catalog}:{api:QueryApi;catalog:Catalog}){
 const [source,setSource]=useState<Source>(),[error,setError]=useState(''),[refresh,setRefresh]=useState(0);
 const [selected,setSelected]=useState<{item:Item;source:Source}>(),[preview,setPreview]=useState<Item>(),[loading,setLoading]=useState(false);
 const sequence=useRef(0);
 useEffect(()=>{let live=true;sequence.current++;setSource(undefined);setSelected(undefined);setPreview(undefined);setError('');
  api(query('/knowledge',{category:'requirements'})).then(r=>{if(live)setSource(r.source);}).catch(e=>{if(live)setError(e.message);});
  return()=>{live=false;sequence.current++;};
 },[api,refresh]);
 const choose=useCallback((item:Item,version:Source)=>{
  const number=++sequence.current;setSelected({item,source:version});setPreview(undefined);setLoading(item.kind==='file');setError('');
  notifyContext({entity:'aps-knowledge',id:item.id,label:item.name,payload:{url:item.url,sourceSha:version.sha,readOnly:true}});
  if(item.kind!=='file')return;
  api(query('/preview',{path:item.path!,ref:version.sha})).then(r=>{if(number===sequence.current)setPreview(r);}).catch(e=>{if(number===sequence.current)setError(e.message);}).finally(()=>{if(number===sequence.current)setLoading(false);});
 },[api]);
 const active=preview||selected?.item;
 return <section aria-label="GitHub 知识库"><div className="ai-section-heading"><div><h2>GitHub 知识库</h2><p>六类同源资料 · 选择左侧目录查看原件与来源</p></div><button onClick={()=>setRefresh(n=>n+1)}>刷新资料</button></div>
  {error&&<p role="alert">{error}</p>}
  {!source&&!error&&<p role="status">读取当前基线和仓库版本…</p>}
  {source&&<div className="ai-knowledge-layout"><aside aria-label="知识库目录">{catalog.categories.map(category=><CategoryDirectory key={category.id+source.sha} category={category} api={api} sha={source.sha} onSelect={choose}/>)}</aside>
   <article aria-label="资料预览">{selected&&active?<><h3>{active.name}</h3><p>来源：{active.kind==='issue'?'GitHub Issues（实时）':active.kind==='tracking'?'GitHub Project 2（实时）':'GitHub 固定文件版本'}</p><p className="ai-fingerprint">仓库 SHA {selected.source.sha}</p><p>读取时间 {selected.source.observedAt}{active.updatedAt&&` · 更新时间 ${active.updatedAt}`}</p>{active.state&&<p>实际状态：{active.state}</p>}{active.size!==undefined&&<p>{active.size.toLocaleString()} bytes</p>}<a href={active.url} target="_blank" rel="noreferrer">打开 GitHub 原件 ↗</a>
    {loading?<p role="status">读取文本预览…</p>:<>{active.preview!==undefined&&active.preview!==null&&<pre>{active.preview}</pre>}{active.note&&<p>{active.note}</p>}{active.previewTruncated&&<p>正文过长，预览已截取；完整内容见原件。</p>}{active.sha256&&<p className="ai-fingerprint">原件 SHA-256 {active.sha256}</p>}</>}
   </>:<><h3>选择一项资料</h3><p>需求设计从当前基线指针进入；问题与实施状态分别读取 Issues 和 Project 2。</p><p>文件固定于 {source.sha}。Issues 和 Project 2 是实时状态，独立标注读取时间。</p><p>{catalog.contentPolicy}</p></>}</article>
  </div>}
 </section>;
}

function ScheduleWorkspace({api,run,onOpenAssistant,renderAssistant}:{api:QueryApi;run:any;onOpenAssistant:()=>void;renderAssistant?:(identity:QueryIdentity,run:any)=>ReactNode}){
 const [identity,setIdentity]=useState<QueryIdentity>(),[error,setError]=useState(''),[turns,setTurns]=useState<any[]>([]),[loading,setLoading]=useState(false),[attempt,retry]=useState(0);
 useEffect(()=>{let live=true;setIdentity(undefined);setTurns([]);setError('');setLoading(true);
  api('/workbooks/equipment/context?request='+encodeURIComponent(JSON.stringify({datasetId:run.datasetId,version:run.version,runId:run.id}))).then(async r=>{
   if(r.identity.runId!==run.id||r.identity.datasetId!==run.datasetId||r.identity.version!==run.version||r.identity.inputHash!==run.inputHash||r.identity.resultHash!==run.resultHash)throw Error('排程冻结来源不一致，请重开原运行。');
   if(!live)return;
   setIdentity(r.identity);
   const history=await api('/workbooks/assistant/history?identity='+encodeURIComponent(JSON.stringify(r.identity)));
   if(live)setTurns(history.turns);
  }).catch(e=>{if(live)setError(e.message);}).finally(()=>{if(live)setLoading(false);});
  return()=>{live=false;};
 },[api,run.id,run.datasetId,run.version,run.inputHash,run.resultHash,attempt]);
 return <><div className="ai-section-heading"><p>当前计划：{workbookPlanLabel(run)} · 原运行 {run.id}</p><button disabled={loading} onClick={()=>retry(n=>n+1)}>刷新真实任务</button></div>
  {loading&&<p role="status">读取原对话和任务记录…</p>}{error&&<p role="alert">{error}</p>}
  {identity&&renderAssistant?renderAssistant(identity,run):<button onClick={onOpenAssistant}>打开原排程助手，继续此计划</button>}
  {identity&&<><WorkbookChangeHistory api={api} runId={run.id} label={workbookPlanLabel(run)}/>
   <p>使用原排程助手和原对话 ID；刷新只查询已有任务。提交、继续和确认调整均在原助手内完成。</p>
   {!turns.length&&!loading&&!error&&<p>此计划暂无助手任务记录。</p>}{turns.map(turn=><details key={turn.id}><summary>{taskLabels[turn.status]||`状态待识别：${turn.status}`} · {turn.text||turn.mode}</summary><dl><dt>原任务 ID</dt><dd>{turn.id}</dd><dt>平台投递 ID</dt><dd>{turn.deliveryId||'尚无回执'}</dd><dt>更新时间</dt><dd>{turn.updatedAt}</dd></dl><pre>{JSON.stringify(turn.reply||{code:turn.code||null,status:turn.status},null,2)}</pre></details>)}
  </>}
 </>;
}

export function AiCollaboration({api,run,runs,initialBuilder,onOpenAssistant,onOpenRun,renderAssistant}:{api:QueryApi;run:any;runs:any[];initialBuilder?:{id?:string};onOpenAssistant:()=>void;onOpenRun:(id:string)=>void;renderAssistant?:(identity:QueryIdentity,run:any)=>ReactNode}){
 const [tab,setTab]=useState(initialBuilder?'builder':'knowledge'),[catalog,setCatalog]=useState<Catalog>(),[error,setError]=useState(''),[attempt,retry]=useState(0);
 const [selectedIssue,setSelectedIssue]=useState<string>();
 useEffect(()=>{let live=true;setError('');api(base+'/catalog').then(r=>{if(live)setCatalog(r);}).catch(e=>{if(live)setError(e.message);});return()=>{live=false;};},[api,attempt]);
 useEffect(()=>praetor.onCommand('aps.collaboration.snapshot',()=>({page:'ai-collaboration',tab,runId:run?.id||null,knowledgeReadOnly:true})),[tab,run?.id]);
 return <section className="ai-collaboration" aria-label="AI 协作工作台"><header className="ai-section-heading"><div><h1>AI 协作工作台</h1><p>资料、排程对话与协作任务</p></div><span>APS</span></header>
  <nav aria-label="AI 工作台功能">{[['knowledge','知识库'],['schedule','AI 排程助手'],['problem','AI 问题处理'],['builder','多 Agent 构建']].map(([id,label])=><button key={id} aria-current={tab===id?'page':undefined} onClick={()=>setTab(id)}>{label}</button>)}</nav>
  {error&&<p role="alert">{error} <button onClick={()=>retry(n=>n+1)}>重试</button></p>}{!catalog&&!error&&<p role="status">读取工作台…</p>}
  {catalog&&<>{tab==='knowledge'&&<Knowledge api={api} catalog={catalog}/>}
   {tab==='schedule'&&<section><h2>AI 排程助手</h2><label>选择已有排程<select value={run?workbookPlanId(run):''} onChange={e=>{if(e.target.value)onOpenRun(e.target.value);}}><option value="">请选择已保存的计划</option>{runs.map(r=><option key={workbookPlanId(r)} value={workbookPlanId(r)}>{workbookPlanLabel(r)}</option>)}</select></label>{run?.result?<ScheduleWorkspace api={api} run={run} onOpenAssistant={onOpenAssistant} renderAssistant={renderAssistant}/>:<><p>先在排程流程生成并保存计划，或选择已有排程，再打开原助手。</p><button onClick={onOpenAssistant}>打开原排程助手</button></>}</section>}
   {tab==='problem'&&<section><h2>AI 问题处理</h2><p>{catalog.problemAssistant.message}</p><p>使用原“提报问题”入口新增记录，选择下方问题继续原助手。APS 本地编号与 GitHub Issue 编号分别保留。</p><IssueTracker api={api} selected={selectedIssue} onSelect={setSelectedIssue}/>{selectedIssue&&<GitHubIssueLink key={selectedIssue} api={api} id={selectedIssue}/>}<a href="https://github.com/huiliangtao666/APS/issues" target="_blank" rel="noreferrer">查看 GitHub Issues ↗</a></section>}
   {tab==='builder'&&<CollaborationBuilder api={api} initialTaskId={initialBuilder?.id}/>}
  </>}
 </section>;
}
