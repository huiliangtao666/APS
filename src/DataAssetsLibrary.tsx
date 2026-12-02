import {useEffect,useState,type ReactNode} from 'react';
import type {QueryApi} from './QueryReportsTypes';
import {WorkspaceColumns} from './CollaborationPanels';
import {OntologyGraph} from './OntologyGraph';
import {KnowledgeReader,type KnowledgeLink} from './KnowledgeReader';

type Link={id:string;label:string;group:string;category?:string;scope?:string};
type Row={id:string;title:string;summary:string;category:string;scope:string;kind:string;status:string};
type Listing={items:Row[];total:number;page:number;pages:number;categories:{id:string;label:string;count:number}[];scopes:{id:string;label:string}[];kinds:string[];totals:{currentTables:number;currentFields:number;graphTables:number;graphFields:number;entities:number;properties:number;sourceMappings:number}};
type Detail=Row&{scopeLabel:string;categoryLabel:string;facts:Record<string,string|number|undefined>;sections:{title:string;lines:string[]}[];links:Link[];incoming:Link[];children:{id:string;label:string;type:string;unit:string;note:string}[];source:{file:string;sha256:string;version:string;codeSha?:string};raw:unknown};
function useRead<T>(api:QueryApi,url:string|undefined){
 const [result,setResult]=useState<{url:string;data?:T;error?:string}>(),[attempt,setAttempt]=useState(0);
 useEffect(()=>{if(!url)return;let active=true;api(url).then(data=>{if(active)setResult({url,data});}).catch(error=>{if(active)setResult({url,error:error.message});});return()=>{active=false;};},[api,url,attempt]);
 return {data:result?.url===url?result?.data:undefined,previous:result?.data,error:result?.url===url?result?.error:undefined,loading:!!url&&result?.url!==url,retry:()=>{setResult(undefined);setAttempt(v=>v+1);}};
}
function Loading({loading,error,retry}:{loading:boolean;error?:string;retry:()=>void}){
 return error?<p role="alert">{error} <button type="button" onClick={retry}>重试</button></p>:loading?<p role="status">正在读取数据资产…</p>:null;
}
function AssetLinks({links,onChoose}:{links:Link[];onChoose:(id:string)=>void}){
 const groups=new Map<string,Link[]>();for(const link of links){const list=groups.get(link.group)||[];list.push(link);groups.set(link.group,list);}
 return <>{[...groups].map(([title,items])=><details className="ai-data-associations" key={title} open={items.length<=12}><summary>{title}（{items.length}）</summary><ul>{items.map((link,index)=><li key={link.id+':'+index}><button type="button" className="ai-inline-link" onClick={()=>onChoose(link.id)}>{link.label}</button></li>)}</ul></details>)}</>;
}
export function DataAssetDetail({detail,onChoose,onSource}:{detail:Detail;onChoose:(id:string)=>void;onSource:(link:KnowledgeLink)=>void}){
 return <section className="ai-data-asset-detail" aria-label="数据资产详情">
  <header className="ai-record-header"><h2>{detail.title}</h2><p>{detail.categoryLabel} · {detail.scopeLabel} · {detail.kind} · {detail.status}</p></header>
  <p className="ai-entry-lead">{detail.summary}</p>
  <dl className="ai-data-facts">{Object.entries(detail.facts).filter(([,value])=>value!==undefined&&value!=='').map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
  {detail.sections.filter(section=>section.lines.length).map(section=><section key={section.title}><h3>{section.title}</h3>{section.lines.map((line,index)=><p key={index}>{line}</p>)}</section>)}
  {!!detail.children.length&&<section><h3>字段清单（{detail.children.length}）</h3><div className="ai-document-table"><table><thead><tr><th>字段</th><th>类型或业务角色</th><th>单位</th><th>业务说明</th></tr></thead><tbody>{detail.children.map(child=><tr key={child.id}><td><button type="button" className="ai-inline-link" onClick={()=>onChoose(child.id)}>{child.label}</button></td><td>{child.type}</td><td>{child.unit||'未单列'}</td><td>{child.note||'按来源定义核对。'}</td></tr>)}</tbody></table></div></section>}
  {!!detail.links.length&&<section><h3>关联与来源追溯</h3><AssetLinks links={detail.links} onChoose={onChoose}/></section>}
  {!!detail.incoming.length&&<section><h3>哪些资产引用了此项</h3><AssetLinks links={detail.incoming} onChoose={onChoose}/></section>}
  <details className="ai-asset-provenance"><summary>来源与版本</summary><p>{detail.source.file} · {detail.source.version}</p><p>原件 SHA-256：<code>{detail.source.sha256}</code></p>{detail.source.codeSha&&<p>图谱编制时的代码基点：<code>{detail.source.codeSha}</code></p>}<button type="button" className="ai-inline-link" onClick={()=>onSource({label:'知识图谱来源与边界',url:'https://github.com/huiliangtao666/APS/blob/main/docs/issue-log/2026-11-04/ontology-v7/README.md'})}>查看图谱来源说明</button></details>
  <details><summary>原始定义明细</summary><pre className="ai-document-code">{JSON.stringify(detail.raw,null,2)}</pre></details>
 </section>;
}
export function DataAssetsLibrary({api,navigation}:{api:QueryApi;navigation:ReactNode}){
 const [category,setCategory]=useState('table'),[scope,setScope]=useState(''),[kind,setKind]=useState(''),[query,setQuery]=useState(''),[page,setPage]=useState(1);
 const [selected,setSelected]=useState('graph'),[history,setHistory]=useState<string[]>([]),[reading,setReading]=useState<KnowledgeLink[]>([]);
 const url='/collaboration/data-assets?'+new URLSearchParams({category,scope,kind,q:query,page:String(page)});
 const listing=useRead<Listing>(api,url),detail=useRead<Detail>(api,selected==='graph'?undefined:'/collaboration/data-assets/'+encodeURIComponent(selected));
 const data=listing.data,controls=data||listing.previous;
 function choose(id:string,follow=false){if(follow)setHistory(previous=>[...previous,selected]);else setHistory([]);setSelected(id);setReading([]);}
 function back(){setSelected(history[history.length-1]||'graph');setHistory(previous=>previous.slice(0,-1));setReading([]);}
 function resetPage(){setPage(1);setKind('');}
 const openSource=(link:KnowledgeLink)=>setReading(previous=>[...previous,link]);
 return <WorkspaceColumns label="APS 数据资产" left={<>
  {navigation}
  <header className="ai-data-library-title"><h2>APS 数据资产</h2><p>完整图谱与明细目录相互配合，可沿原表、字段、本体和关系逐项追溯。</p></header>
  <button type="button" className="ai-data-full-graph" aria-pressed={selected==='graph'&&!reading.length} onClick={()=>choose('graph')}>完整知识图谱 · 保留 v7 全部内容</button>
  {controls&&<p className="ai-data-summary">当前应用：{controls.totals.currentTables} 张工作表、{controls.totals.currentFields} 个字段。<br/>图谱登记：{controls.totals.graphTables} 项源结构、{controls.totals.graphFields} 个源字段；{controls.totals.entities} 类本体、{controls.totals.properties} 项本体字段。</p>}
  <div className="ai-data-filters">
   <label>查找数据资产<input type="search" value={query} placeholder="例如：物料主数据、客户等级、分钟、来源路径" onChange={event=>{setQuery(event.target.value);setPage(1);}}/></label>
   <label>资产分类<select value={category} onChange={event=>{setCategory(event.target.value);resetPage();}}>{(controls?.categories||[{id:'table',label:'数据原表与源结构',count:0}]).map(item=><option key={item.id} value={item.id}>{item.label}（{item.count}）</option>)}<option value="">全部资产</option></select></label>
   <label>资料来源<select value={scope} onChange={event=>{setScope(event.target.value);resetPage();}}><option value="">全部来源</option>{(controls?.scopes||[]).map(item=><option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
   <label>结构或定义性质<select value={kind} onChange={event=>{setKind(event.target.value);setPage(1);}}><option value="">全部性质</option>{(controls?.kinds||[]).map(value=><option key={value} value={value}>{value}</option>)}</select></label>
  </div>
  <Loading {...listing}/>
  {data&&<p className="ai-data-summary">找到 {data.total} 项资产 · 第 {data.page}/{data.pages} 页</p>}
  <div className="ai-record-list">{data?.items.map(item=><button key={item.id} type="button" aria-pressed={selected===item.id&&!reading.length} onClick={()=>choose(item.id)}><strong>{item.title}</strong><small>{data.scopes.find(s=>s.id===item.scope)?.label} · {item.kind} · {item.status}</small></button>)}</div>
  {data&&!data.items.length&&<p>没有符合条件的资产，可调整分类、来源或关键词。</p>}
  {data&&data.pages>1&&<div className="ai-rules-pagination"><button type="button" disabled={data.page<=1} onClick={()=>setPage(data.page-1)}>上一页</button><span>{data.page}/{data.pages}</span><button type="button" disabled={data.page>=data.pages} onClick={()=>setPage(data.page+1)}>下一页</button></div>}
 </>} right={reading.length?<KnowledgeReader api={api} link={reading[reading.length-1]} onOpen={openSource} onBack={()=>setReading(previous=>previous.slice(0,-1))}/>:selected==='graph'?<>
  <header className="ai-record-header"><h2>完整生产排程知识图谱</h2><p>保留 v7 的完整内容与交互。左侧明细目录可单独查询、查看字段及正反向关联。</p></header>
  <p className="ai-notice">源结构按工作簿、运行 JSON、查询派生和概念建议分别标识，OWL 参考也单独登记。查看定义时请同时核对来源版本和适用范围。</p>
  <OntologyGraph/>
 </>:<><div className="ai-reader-toolbar"><button type="button" onClick={back}>← 返回{history.length?'上一项':'完整图谱'}</button></div><Loading {...detail}/>{detail.data&&<DataAssetDetail detail={detail.data} onChoose={id=>choose(id,true)} onSource={openSource}/>}</>}/>;
}
