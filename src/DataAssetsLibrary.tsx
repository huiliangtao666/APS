import {useEffect,useReducer,useRef,useState,type ReactNode} from 'react';
import type {QueryApi} from './QueryReportsTypes';
import {OntologyGraph} from './OntologyGraph';
import {KnowledgeReader,type KnowledgeLink} from './KnowledgeReader';
import {assetNavigation,initialAssetHistory,type AssetFilters,type AssetView} from './data-asset-navigation';

type Link={id:string;label:string;group:string;category?:string;scope?:string};
type Row={id:string;title:string;summary:string;category:string;scope:string;kind:string;status:string};
export type AssetListing={items:Row[];total:number;page:number;pages:number;categories:{id:string;label:string;count:number}[];scopes:{id:string;label:string}[];kinds:string[];statuses:string[];totals:{assets:number;currentTables:number;currentFields:number;graphTables:number;graphFields:number;entities:number;properties:number;sourceMappings:number}};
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

const count=(value:number)=>value.toLocaleString('zh-CN');
export function AssetOverview({data}:{data:AssetListing}){
 const total=data.totals,category=(id:string)=>data.categories.find(item=>item.id===id)?.count||0;
 const metrics=[
  ['资产总数',total.assets,'全部来源的独立登记项'],
  ['数据原表与源结构',category('table'),`当前应用 ${total.currentTables} · 完整图谱 ${total.graphTables}`],
  ['表字段与数据字典',category('field'),`当前应用 ${total.currentFields} · 完整图谱 ${total.graphFields}`],
  ['本体与业务对象',total.entities,`另有 ${total.properties} 项本体属性`],
  ['关系应用',category('relation'),`采用 ${category('definition')} 项共享关系定义`],
  ['来源映射',total.sourceMappings,'追溯源字段与本体属性的对应关系'],
 ] as const;
 return <dl className="ai-asset-statistics" aria-label="数据资产全貌">{metrics.map(([label,value,note])=><div key={label}><dt>{label}</dt><dd>{count(value)}</dd><small>{note}</small></div>)}</dl>;
}

export function AssetDirectory({data,filters,onFilter,onChoose}:{data:AssetListing;filters:AssetFilters;onFilter:(patch:Partial<AssetFilters>)=>void;onChoose:(id:string)=>void}){
 const active=!!(filters.q||filters.scope||filters.kind||filters.status);
 const pagination=<nav className="ai-asset-pagination" aria-label="资产清单分页">
   <label>每页<select value={filters.limit} onChange={event=>onFilter({limit:Number(event.target.value),page:1})}>{[25,50,100].map(size=><option key={size} value={size}>{size} 项</option>)}</select></label>
   <button type="button" disabled={data.page<=1} onClick={()=>onFilter({page:1})}>首页</button>
   <button type="button" disabled={data.page<=1} onClick={()=>onFilter({page:data.page-1})}>上一页</button>
   <label>页码<select aria-label="跳转页码" value={data.page} onChange={event=>onFilter({page:Number(event.target.value)})}>{Array.from({length:data.pages},(_,index)=><option key={index+1} value={index+1}>{index+1} / {data.pages}</option>)}</select></label>
   <button type="button" disabled={data.page>=data.pages} onClick={()=>onFilter({page:data.page+1})}>下一页</button>
   <button type="button" disabled={data.page>=data.pages} onClick={()=>onFilter({page:data.pages})}>末页</button>
  </nav>;
 return <section aria-label="资产清单">
  <div className="ai-asset-results-heading"><h3>{data.categories.find(item=>item.id===filters.category)?.label||'全部资产'}</h3><p role="status">共 {count(data.total)} 项{data.total>0&&`，显示第 ${count((data.page-1)*filters.limit+1)}–${count(Math.min(data.page*filters.limit,data.total))} 项`}</p></div>
  {active&&<p className="ai-asset-active-filters">当前条件：{[filters.q&&`关键词“${filters.q}”`,data.scopes.find(item=>item.id===filters.scope)?.label,filters.kind,filters.status].filter(Boolean).join(' · ')}<button type="button" className="ai-inline-link" onClick={()=>onFilter({q:'',scope:'',kind:'',status:'',page:1})}>清除查询条件</button></p>}
  {data.pages>1&&pagination}
  {!data.items.length?<p className="ai-notice">没有符合条件的资产，请调整搜索词或筛选条件。也可以选择左侧“全部资产”查看其他分类。</p>:<div className="ai-asset-table-wrap"><table className="ai-asset-directory"><thead><tr><th scope="col">资产名称与简要说明</th><th scope="col">分类</th><th scope="col">来源</th><th scope="col">性质与登记状态</th></tr></thead><tbody>{data.items.map(item=><tr key={item.id}><td><button type="button" className="ai-inline-link" onClick={()=>onChoose(item.id)}>{item.title}</button><p>{item.summary}</p></td><td>{data.categories.find(category=>category.id===item.category)?.label}</td><td>{data.scopes.find(scope=>scope.id===item.scope)?.label}</td><td>{item.kind}<small>{item.status}</small></td></tr>)}</tbody></table></div>}
  {pagination}
 </section>;
}

export function DataAssetsLibrary({api,navigation}:{api:QueryApi;navigation:ReactNode}){
 const [history,dispatch]=useReducer(assetNavigation,initialAssetHistory),pane=useRef<HTMLElement>(null);
 const current=history.entries[history.index],filters=current.filters,target=current.target;
 const url='/collaboration/data-assets?'+new URLSearchParams({...filters,page:String(filters.page),limit:String(filters.limit)});
 const listing=useRead<AssetListing>(api,url),detail=useRead<Detail>(api,target.view==='detail'?'/collaboration/data-assets/'+encodeURIComponent(target.id):undefined);
 const data=listing.data,controls=data||listing.previous;
 const open=(next:AssetView)=>dispatch({type:'open',target:next,scrollTop:pane.current?.scrollTop||0});
 const move=(type:'back'|'forward'|'list')=>dispatch({type,scrollTop:pane.current?.scrollTop||0});
 const filter=(patch:Partial<AssetFilters>)=>dispatch({type:'filter',patch});
 const choose=(id:string)=>open({view:'detail',id});
 const source=(link:KnowledgeLink)=>open({view:'source',link});
 useEffect(()=>{
  if(target.view==='list'&&!listing.data||target.view==='detail'&&!detail.data)return;
  if(pane.current)pane.current.scrollTop=current.scrollTop;
 },[current,listing.data,detail.data,target.view]);
 return <div className="ai-data-library">
  <div className="ai-data-top-navigation">{navigation}</div>
  <section className="ai-columns ai-data-columns" aria-label="APS 数据资产">
   <aside className="ai-column-list" aria-label="数据资产分类">
    <h2>资产分类</h2>
    <nav className="ai-asset-categories" aria-label="按分类浏览资产">
     <button type="button" aria-current={target.view!=='graph'&&!filters.category?'page':undefined} onClick={()=>dispatch({type:'category',category:'',scrollTop:pane.current?.scrollTop||0})}><span>全部资产</span><small>{controls?count(controls.totals.assets):'…'}</small></button>
     {(controls?.categories||[]).map(item=><button key={item.id} type="button" aria-current={target.view!=='graph'&&filters.category===item.id?'page':undefined} onClick={()=>dispatch({type:'category',category:item.id,scrollTop:pane.current?.scrollTop||0})}><span>{item.label}</span><small>{count(item.count)}</small></button>)}
     <button type="button" className="ai-asset-graph-tab" aria-current={target.view==='graph'?'page':undefined} onClick={()=>open({view:'graph'})}>完整知识图谱 <span aria-hidden="true">→</span></button>
    </nav>
   </aside>
   <article ref={pane} className="ai-column-detail" aria-label="数据资产浏览">
    <nav className="ai-asset-history" aria-label="资产浏览历史">
     <button type="button" disabled={history.index===0} onClick={()=>move('back')}>← 后退</button>
     <button type="button" disabled={history.index===history.entries.length-1} onClick={()=>move('forward')}>前进 →</button>
     {target.view!=='list'&&<button type="button" onClick={()=>move('list')}>返回资产清单</button>}
     <span>{target.view==='list'?'资产清单':target.view==='detail'?'资产详情':target.view==='graph'?'完整知识图谱':'来源资料'}</span>
    </nav>
    {target.view==='list'?<>
     <header className="ai-record-header"><h2>APS 数据资产</h2><p>查看资产全貌，搜索具体定义，并沿关联追溯字段、业务对象及来源。</p></header>
     {controls&&<AssetOverview data={controls}/>}
     <div className="ai-data-filters">
      <label className="ai-asset-search">搜索资产<input type="search" maxLength={200} value={filters.q} placeholder="搜索名称、说明、字段、单位或来源路径；空格可组合关键词" onChange={event=>filter({q:event.target.value,page:1})}/></label>
      <label>资料来源<select value={filters.scope} onChange={event=>filter({scope:event.target.value,kind:'',status:'',page:1})}><option value="">全部来源</option>{controls?.scopes.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
      <label>结构或定义性质<select value={filters.kind} onChange={event=>filter({kind:event.target.value,page:1})}><option value="">全部性质</option>{[...new Set([...(controls?.kinds||[]),filters.kind].filter(Boolean))].map(kind=><option key={kind} value={kind}>{kind}</option>)}</select></label>
      <label>登记状态<select value={filters.status} onChange={event=>filter({status:event.target.value,page:1})}><option value="">全部状态</option>{[...new Set([...(controls?.statuses||[]),filters.status].filter(Boolean))].map(status=><option key={status} value={status}>{status}</option>)}</select></label>
     </div>
     <Loading {...listing}/>
     {data&&<AssetDirectory data={data} filters={filters} onFilter={filter} onChoose={choose}/>}
     <p className="ai-data-summary">不同来源或版本分别登记；“数据指标”是本体属性的便捷分类，分类数量不宜直接相加。完整图谱的内容与交互仍可从左侧打开。</p>
    </>:target.view==='graph'?<><header className="ai-record-header"><h2>完整生产排程知识图谱</h2><p>保留 v7 的全部内容与交互。可返回资产清单继续查询具体定义。</p></header><OntologyGraph/></>:target.view==='source'?<KnowledgeReader api={api} link={target.link} onOpen={source} onBack={()=>move('back')}/>:<><Loading {...detail}/>{detail.data&&<DataAssetDetail detail={detail.data} onChoose={choose} onSource={source}/>}</>}
   </article>
  </section>
 </div>;
}
