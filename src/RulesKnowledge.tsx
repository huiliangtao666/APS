import {useEffect,useState,type ReactNode} from 'react';
import type {QueryApi} from './QueryReportsTypes';

type Snapshot={sha:string;ruleCount:number;sourceFileCount:number;representedFileCount:number;method:string};
type Group={id:string;title:string;count:number};
type Item={id:string;number:number;title:string;summary:string;category:string;kind:string};
type Listing={snapshot:Snapshot;groups:Group[];kinds:Group[];items:Item[];total:number;page:number;pages:number};
type Detail=Item&{details:string[];tags?:string[];inputOrigin?:string;snapshot:Snapshot;sources:{path:string;line:number;symbol:string;url:string;sha256:string;excerpt:string}[]};
const endpoint='/collaboration/rules';

export function RulesKnowledge({api,navigation}:{api:QueryApi;navigation:ReactNode}){
 const [query,setQuery]=useState(''),[search,setSearch]=useState(''),[category,setCategory]=useState(''),[kind,setKind]=useState(''),[page,setPage]=useState(1);
 const [listing,setListing]=useState<Listing>(),[selection,setSelection]=useState(''),[detail,setDetail]=useState<Detail>();
 const [listError,setListError]=useState(''),[detailError,setDetailError]=useState(''),[loading,setLoading]=useState(true),[attempt,retry]=useState(0);
 useEffect(()=>{const timer=setTimeout(()=>{setSearch(query);setPage(1);},250);return()=>clearTimeout(timer);},[query]);
 useEffect(()=>{
  let active=true;setLoading(true);setListError('');
  const params=new URLSearchParams({q:search,category,kind,page:String(page)});
  api(endpoint+'?'+params).then((result:Listing)=>{if(active){setListing(result);setSelection(previous=>result.items.some(item=>item.id===previous)?previous:result.items[0]?.id||'');setLoading(false);}})
   .catch(error=>{if(active){setListError(error.message);setLoading(false);}});
  return()=>{active=false;};
 },[api,search,category,kind,page,attempt]);
 useEffect(()=>{
  let active=true;setDetail(undefined);setDetailError('');
  if(selection)api(endpoint+'/'+encodeURIComponent(selection)).then(result=>{if(active)setDetail(result);}).catch(error=>{if(active)setDetailError(error.message);});
  return()=>{active=false;};
 },[api,selection,attempt]);
 const label=(groups:Group[]|undefined,id:string)=>groups?.find(group=>group.id===id)?.title||id;
 return <section className="ai-columns ai-rules-columns" aria-label="规则与约束">
  <aside className="ai-column-list" aria-label="规则与约束清单">{navigation}
   <div className="ai-rules-filters">
    <label>搜索规则<input type="search" value={query} placeholder="规则、参数、业务词或来源文件" onChange={event=>setQuery(event.target.value)}/></label>
    <label>业务分类<select value={category} onChange={event=>{setCategory(event.target.value);setPage(1);}}><option value="">全部业务分类</option>{listing?.groups.map(group=><option key={group.id} value={group.id}>{group.title}（{group.count}）</option>)}</select></label>
    <label>条目类型<select value={kind} onChange={event=>{setKind(event.target.value);setPage(1);}}><option value="">全部条目类型</option>{listing?.kinds.map(group=><option key={group.id} value={group.id}>{group.title}（{group.count}）</option>)}</select></label>
   </div>
   {listError&&<p role="alert">{listError} <button type="button" onClick={()=>retry(n=>n+1)}>重试</button></p>}
   <p role="status">{loading?'正在读取规则清单…':`找到 ${listing?.total||0} 项 / 清单共 ${listing?.snapshot.ruleCount||0} 项`}</p>
   <div className="ai-record-list" aria-busy={loading}>{!loading&&listing?.items.map(item=><button key={item.id} type="button" aria-pressed={selection===item.id} onClick={()=>setSelection(item.id)}>
    <strong>{item.number}. {item.title}</strong><small>{label(listing.groups,item.category)} · {label(listing.kinds,item.kind)}</small>
   </button>)}</div>
   {!loading&&!listError&&!listing?.items.length&&<p>未找到匹配规则，可调整关键词或筛选条件。</p>}
   {listing&&<div className="ai-rules-pagination"><button type="button" disabled={loading||listing.page<=1} onClick={()=>setPage(listing.page-1)}>上一页</button><span>{listing.page} / {listing.pages}</span><button type="button" disabled={loading||listing.page>=listing.pages} onClick={()=>setPage(listing.page+1)}>下一页</button></div>}
  </aside>
  <article className="ai-column-detail" aria-label="规则与约束说明及来源">
   {listing&&<p className="ai-notice">{listing.snapshot.method}<br/>源码版本 {listing.snapshot.sha.slice(0,12)} · 扫描 {listing.snapshot.sourceFileCount} 项实现文件</p>}
   {detailError&&<p role="alert">{detailError} <button type="button" onClick={()=>retry(n=>n+1)}>重试详情</button></p>}
   {!detail&&!detailError&&<p>{selection?'正在读取规则说明…':'从左侧选择规则查看详细说明和来源。'}</p>}
   {detail&&<><header className="ai-record-header"><h2>{detail.number}. {detail.title}</h2><p>{label(listing?.groups,detail.category)} · {label(listing?.kinds,detail.kind)} · {detail.id}</p></header>
    <p className="ai-entry-lead">{detail.summary}</p><h3>业务说明</h3><ul>{detail.details.map((line,index)=><li key={index}>{line}</li>)}</ul>
    {!!detail.tags?.length&&<p>相关对象：{detail.tags.join('、')}</p>}
    <h3>实现来源</h3>{detail.sources.map((source,index)=><section key={source.path+':'+source.line+':'+index} className="ai-rule-source">
     <a href={source.url} target="_blank" rel="noreferrer">{source.path} · 第 {source.line} 行 ↗</a>
     {source.symbol&&<p>函数或配置：<code>{source.symbol}</code></p>}
     <p>来源版本 <code>{detail.snapshot.sha}</code></p>
     <details><summary>查看此处代码及文件校验值</summary><pre>{source.excerpt}</pre><p>文件 SHA256：<code>{source.sha256}</code></p></details>
    </section>)}
    {detail.inputOrigin?.startsWith('https://')&&<p><a href={detail.inputOrigin} target="_blank" rel="noreferrer">源码中记录的输入或设计依据 ↗</a></p>}
   </>}
  </article>
 </section>;
}
