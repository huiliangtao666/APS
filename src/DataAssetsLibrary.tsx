import {useEffect,useReducer,useRef,useState,type ReactNode,type RefObject} from 'react';
import type {QueryApi} from './QueryReportsTypes';
import {OntologyGraph} from './OntologyGraph';
import {KnowledgeReader,type KnowledgeLink} from './KnowledgeReader';
import {assetNavigation,initialAssetHistory,type AssetFilters,type AssetView} from './data-asset-navigation';

type Link={id:string;label:string;group:string;category?:string;scope?:string};
type Row={id:string;title:string;summary:string;category:string;scope:string;kind:string;status:string};
type AssetFacet={key:string;label:string;options:{value:string;label:string;count:number}[]};
export type AssetListing={category:string;filters:AssetFacet[];items:Row[];total:number;page:number;pages:number;categories:{id:string;label:string;count:number}[];scopes:{id:string;label:string}[];kinds:string[];statuses:string[];totals:{assets:number;currentTables:number;currentFields:number;graphTables:number;graphFields:number;entities:number;properties:number;sourceMappings:number}};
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
// Compact query and directory components keep the result area available for browsing.
type DirectoryProps={data:AssetListing;filters:AssetFilters;onFilter:(patch:Partial<AssetFilters>)=>void;onChoose:(id:string)=>void;scrollRef?:RefObject<HTMLDivElement>};
export function AssetQuery({data,filters,onFilter}:{data?:AssetListing;filters:AssetFilters;onFilter:DirectoryProps['onFilter']}){
 const active=!!(filters.q||filters.scope||filters.kind||filters.status||Object.values(filters.facets).some(Boolean));
 return <div className="ai-asset-query">
  <input aria-label="搜索资产" type="search" maxLength={200} value={filters.q} placeholder="搜索资产名称、说明或字段…" onChange={event=>onFilter({q:event.target.value,page:1})}/>
  {data?.filters.map(facet=><label key={facet.key}><span>{facet.label}</span><select aria-label={facet.label} value={filters.facets[facet.key]||''} onChange={event=>onFilter({facets:{...filters.facets,[facet.key]:event.target.value},page:1})}><option value="">全部</option>{facet.options.map(item=><option key={item.value} value={item.value}>{item.label}（{count(item.count)}）</option>)}</select></label>)}
  {active&&<button type="button" className="ai-inline-link" onClick={()=>onFilter({q:'',scope:'',kind:'',status:'',facets:{},page:1})}>清除查询条件</button>}
 </div>;
}

export function AssetPagination({data,filters,onFilter}:Pick<DirectoryProps,'data'|'filters'|'onFilter'>){
 return <nav className="ai-asset-pagination" aria-label="资产清单分页">
  <label>每页<select aria-label="每页条数" value={filters.limit} onChange={event=>onFilter({limit:Number(event.target.value),page:1})}>{[25,50,100].map(size=><option key={size} value={size}>{size}</option>)}</select></label>
  <button type="button" disabled={data.page<=1} onClick={()=>onFilter({page:1})}>首页</button>
  <button type="button" disabled={data.page<=1} onClick={()=>onFilter({page:data.page-1})}>上一页</button>
  <select aria-label="跳转页码" value={data.page} onChange={event=>onFilter({page:Number(event.target.value)})}>{Array.from({length:data.pages},(_,index)=><option key={index+1} value={index+1}>{index+1} / {data.pages}</option>)}</select>
  <button type="button" disabled={data.page>=data.pages} onClick={()=>onFilter({page:data.page+1})}>下一页</button>
  <button type="button" disabled={data.page>=data.pages} onClick={()=>onFilter({page:data.pages})}>末页</button>
 </nav>;
}

export function AssetDirectory({data,filters,onFilter,onChoose,scrollRef}:DirectoryProps){
 return <section className="ai-asset-directory-section" aria-label="资产清单">
  <div className="ai-asset-results-bar"><p role="status">共 {count(data.total)} 项{data.total>0&&` · 显示第 ${count((data.page-1)*filters.limit+1)}–${count(Math.min(data.page*filters.limit,data.total))} 项`}</p><AssetPagination data={data} filters={filters} onFilter={onFilter}/></div>
  {!data.items.length?<p className="ai-notice">没有符合条件的资产，请调整搜索词或筛选条件。</p>:<div ref={scrollRef} className="ai-asset-table-wrap"><table className="ai-asset-directory"><thead><tr><th scope="col">资产名称与简要说明</th><th scope="col">分类</th><th scope="col">来源</th><th scope="col">性质与登记状态</th></tr></thead><tbody>{data.items.map(item=><tr key={item.id}><td><button type="button" className="ai-inline-link" onClick={()=>onChoose(item.id)}>{item.title}</button><p title={item.summary}>{item.summary}</p></td><td>{data.categories.find(category=>category.id===item.category)?.label}</td><td>{data.scopes.find(scope=>scope.id===item.scope)?.label}</td><td>{item.kind}<small>{item.status}</small></td></tr>)}</tbody></table></div>}
 </section>;
}

export function DataAssetsLibrary({api,navigation}:{api:QueryApi;navigation:ReactNode}){
 const [history,dispatch]=useReducer(assetNavigation,initialAssetHistory),pane=useRef<HTMLElement>(null),listPane=useRef<HTMLDivElement>(null);
 const current=history.entries[history.index],filters=current.filters,target=current.target;
 const url='/collaboration/data-assets?'+new URLSearchParams({...filters,facets:JSON.stringify(filters.facets),page:String(filters.page),limit:String(filters.limit)});
 const listing=useRead<AssetListing>(api,url),detail=useRead<Detail>(api,target.view==='detail'?'/collaboration/data-assets/'+encodeURIComponent(target.id):undefined);
 const data=listing.data,controls=data||listing.previous;
 const scrollTop=()=>((target.view==='list'?listPane.current:pane.current)?.scrollTop)||0;
 const open=(next:AssetView)=>dispatch({type:'open',target:next,scrollTop:scrollTop()});
 const move=(type:'back'|'forward'|'list')=>dispatch({type,scrollTop:scrollTop()});
 const filter=(patch:Partial<AssetFilters>)=>dispatch({type:'filter',patch});
 const choose=(id:string)=>open({view:'detail',id});
 const source=(link:KnowledgeLink)=>open({view:'source',link});
 useEffect(()=>{
  if(target.view==='list'&&!listing.data||target.view==='detail'&&!detail.data)return;
  const element=target.view==='list'?listPane.current:pane.current;
  if(element)element.scrollTop=current.scrollTop;
 },[current,listing.data,detail.data,target.view]);
 return <div className="ai-data-library">
  <div className="ai-data-top-navigation">{navigation}</div>
  <section className="ai-columns ai-data-columns" aria-label="APS 数据资产">
   <aside className="ai-column-list" aria-label="数据资产分类">
    <h2>资产分类</h2>
    <nav className="ai-asset-categories" aria-label="按分类浏览资产">
     <button type="button" aria-current={target.view!=='graph'&&!filters.category?'page':undefined} onClick={()=>dispatch({type:'category',category:'',scrollTop:scrollTop()})}><span>全部资产</span><small>{controls?count(controls.totals.assets):'…'}</small></button>
     {(controls?.categories||[]).map(item=><button key={item.id} type="button" aria-current={target.view!=='graph'&&filters.category===item.id?'page':undefined} onClick={()=>dispatch({type:'category',category:item.id,scrollTop:scrollTop()})}><span>{item.label}</span><small>{count(item.count)}</small></button>)}
     <button type="button" className="ai-asset-graph-tab" aria-current={target.view==='graph'?'page':undefined} onClick={()=>open({view:'graph'})}>完整知识图谱 <span aria-hidden="true">→</span></button>
    </nav>
   </aside>
   <article ref={pane} className={`ai-column-detail ai-asset-browser${target.view==='list'?' is-list':''}`} aria-label="数据资产浏览">
    <div className="ai-asset-toolbar">
    <nav className="ai-asset-history" aria-label="资产浏览历史">
     <button type="button" disabled={history.index===0} onClick={()=>move('back')}>← 后退</button>
     <button type="button" disabled={history.index===history.entries.length-1} onClick={()=>move('forward')}>前进 →</button>
     {target.view!=='list'&&<button type="button" onClick={()=>move('list')}>返回资产清单</button>}
     {target.view!=='list'&&<span>{target.view==='detail'?'资产详情':target.view==='graph'?'完整知识图谱':'来源资料'}</span>}
    </nav>
    {target.view==='list'&&<AssetQuery data={controls?.category===filters.category?controls:undefined} filters={filters} onFilter={filter}/>}
    </div>
    {target.view==='list'?<>
     <Loading {...listing}/>
     {data&&<AssetDirectory data={data} filters={filters} onFilter={filter} onChoose={choose} scrollRef={listPane}/>}
    </>:target.view==='graph'?<><header className="ai-record-header"><h2>完整生产排程知识图谱</h2><p>保留 v7 的全部内容与交互。可返回资产清单继续查询具体定义。</p></header><OntologyGraph/></>:target.view==='source'?<KnowledgeReader api={api} link={target.link} onOpen={source} onBack={()=>move('back')}/>:<><Loading {...detail}/>{detail.data&&<DataAssetDetail detail={detail.data} onChoose={choose} onSource={source}/>}</>}
   </article>
  </section>
 </div>;
}
