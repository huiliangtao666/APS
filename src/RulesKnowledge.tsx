import {useEffect,useState,type ReactNode} from 'react';
import type {QueryApi} from './QueryReportsTypes';

type Snapshot={sha:string;ruleCount:number;sourceEntryCount:number;sourceFileCount:number;representedFileCount:number;method:string};
type Group={id:string;title:string;count:number};
type MaturityTag={level:string;label:string;provisional:boolean};
type Maturity=MaturityTag&{summary:string;gaps:string[];nextStep:string;confirmation:string;businessStatus:string;latestVerification:string;
 assessedAt:string;sourceSha:string;basis:string;framework:{title:string;version:string;slide:number};levels:{id:string;title:string;criterion:string}[];
 scenarios:{title:string;path:string;line:number;scope:string;url:string;evidenceType:string;executionStatus:string}[]};
type Item={id:string;number:number;title:string;summary:string;category:string;kind:string;sourceEntryCount:number;sourceCount:number;maturity:MaturityTag};
type Listing={snapshot:Snapshot;groups:Group[];kinds:Group[];items:Item[];total:number;page:number;pages:number};
type Source={path:string;line:number;symbol:string;url:string;sha256:string;excerpt:string};
type Detail=Item&{details:string[];example?:string;examples?:string[];tags?:string[];inputOrigins:string[];snapshot:Snapshot;sources:Source[];maturity:Maturity;
 scope?:string;approval?:{proposalId:string;confirmationId:string;confirmedAt:string;approvedBy:string;action:string;relatedRuleId?:string};
 revisions?:{title:string;description:string[];scope?:string;revision:string;replacedAt:string}[];conflictResolution?:string;
 impact?:string;acceptance?:string[];metrics?:{referenceCount:number|null;scenarioCount:number;sourceFileCount:number};
 originSummary:{kind:string;label:string;count:number;description:string}[];observations:{id:string;title:string;details:string[];kind:string}[]};
const endpoint='/collaboration/rules';

export function RulesKnowledge({api,navigation}:{api:QueryApi;navigation:ReactNode}){
 const [query,setQuery]=useState(''),[search,setSearch]=useState(''),[category,setCategory]=useState(''),[page,setPage]=useState(1);
 const [listing,setListing]=useState<Listing>(),[selection,setSelection]=useState(''),[detail,setDetail]=useState<Detail>();
 const [listError,setListError]=useState(''),[detailError,setDetailError]=useState(''),[loading,setLoading]=useState(true),[attempt,retry]=useState(0);
 useEffect(()=>{
  if(typeof window==='undefined')return;
  const refresh=()=>retry(n=>n+1);window.addEventListener('aps-rules-knowledge-updated',refresh);
  return()=>window.removeEventListener('aps-rules-knowledge-updated',refresh);
 },[]);
 useEffect(()=>{const timer=setTimeout(()=>{setSearch(query);setPage(1);},250);return()=>clearTimeout(timer);},[query]);
 useEffect(()=>{
  let active=true;setLoading(true);setListError('');
  const params=new URLSearchParams({q:search,category,page:String(page),order:'desc'});
  api(endpoint+'?'+params).then((result:Listing)=>{if(active){setListing(result);setSelection(previous=>result.items.some(item=>item.id===previous)?previous:result.items[0]?.id||'');setLoading(false);}})
   .catch(error=>{if(active){setListError(error.message);setLoading(false);}});
  return()=>{active=false;};
 },[api,search,category,page,attempt]);
 useEffect(()=>{
  let active=true;setDetail(undefined);setDetailError('');
  if(selection)api(endpoint+'/'+encodeURIComponent(selection)).then(result=>{if(active)setDetail(result);}).catch(error=>{if(active)setDetailError(error.message);});
  return()=>{active=false;};
 },[api,selection,attempt]);
 const label=(groups:Group[]|undefined,id:string)=>groups?.find(group=>group.id===id)?.title||id;
 const examples=detail?.examples?.length?detail.examples:detail?.example?[detail.example]:[];
 const renderSource=(source:Source,index:number)=><section key={source.path+':'+source.line+':'+index} className="ai-rule-source">
  <a href={source.url} target="_blank" rel="noreferrer">{source.path} · 第 {source.line} 行 ↗</a>
  <details><summary>核对该位置的原始实现</summary>{source.symbol&&<p>对应函数或配置为 <code>{source.symbol}</code>。</p>}<pre>{source.excerpt}</pre><p>文件校验值：<code>{source.sha256}</code></p></details>
 </section>;
 return <section className="ai-columns ai-rules-columns" aria-label="规则与约束">
  <aside className="ai-column-list" aria-label="规则与约束清单">{navigation}
   <div className="ai-rules-filters">
    <label>搜索业务规则<input type="search" value={query} placeholder="例如：待检、合批、人员、先到期先用" onChange={event=>setQuery(event.target.value)}/></label>
    <label>业务分类<select value={category} onChange={event=>{setCategory(event.target.value);setPage(1);}}><option value="">全部业务分类</option>{listing?.groups.map(group=><option key={group.id} value={group.id}>{group.title}（{group.count}）</option>)}</select></label>
   </div>
   {listError&&<p role="alert">{listError} <button type="button" onClick={()=>retry(n=>n+1)}>重试</button></p>}
   <p role="status">{loading?'正在读取业务规则…':`找到 ${listing?.total||0} 条 / 共 ${listing?.snapshot.ruleCount||0} 条业务规则`}</p>
   <div className="ai-record-list" aria-busy={loading}>{!loading&&listing?.items.map(item=><button key={item.id} type="button" aria-pressed={selection===item.id} onClick={()=>setSelection(item.id)}>
    <strong>{item.number}. {item.title}</strong><span className="ai-rule-list-meta"><small>{label(listing.groups,item.category)}</small><span className={'ai-maturity-badge is-'+item.maturity.level.toLowerCase()} title="依据PPT进行的AI初评，候选不代表业务已确认或本次验证通过。">{item.maturity.level}</span></span>
   </button>)}</div>
   {!loading&&!listError&&!listing?.items.length&&<p>未找到匹配规则，可调整关键词或筛选条件。</p>}
   {listing&&<div className="ai-rules-pagination"><button type="button" disabled={loading||listing.page<=1} onClick={()=>setPage(listing.page-1)}>上一页</button><span>{listing.page} / {listing.pages}</span><button type="button" disabled={loading||listing.page>=listing.pages} onClick={()=>setPage(listing.page+1)}>下一页</button></div>}
  </aside>
  <article className="ai-column-detail" aria-label="规则与约束说明及来源">
   {detailError&&<p role="alert">{detailError} <button type="button" onClick={()=>retry(n=>n+1)}>重试详情</button></p>}
   {!detail&&!detailError&&<p>{selection?'正在读取规则说明…':'从左侧选择规则查看详细说明和来源。'}</p>}
   {detail&&<><header className="ai-record-header ai-rule-header"><h2>{detail.title}</h2>
    <dl className="ai-rule-indicators" aria-label="本规则指标">
     <div title={detail.maturity.confirmation+'；成熟度不代表本次验证通过。'}><dt>成熟度</dt><dd><span className={'ai-maturity-badge is-'+detail.maturity.level.toLowerCase()}>{detail.maturity.level}</span></dd></div>
     <div title="已保存的已完成分析中明确关联本规则的次数，同一轮分析只计一次；确认入库、查看页面和重复回调不重复计数。仅统计结构化规则关联，未记录关联的自然语言提及不计入。"><dt>引用次数</dt><dd>{detail.metrics?.referenceCount==null?'—':detail.metrics.referenceCount+' 次'}</dd></div>
     <div title="已关联的独立验证场景定义数，按来源位置去重，不代表场景已执行或已通过。"><dt>验证场景</dt><dd>{detail.metrics?detail.metrics.scenarioCount+' 个':'—'}</dd></div>
     <div title="规则来源涉及的不同代码或配置文件数，同一文件的多处引用只计一份。"><dt>来源文件</dt><dd>{detail.metrics?detail.metrics.sourceFileCount+' 份':'—'}</dd></div>
    </dl>
   </header>
    <section className="ai-rule-explanation"><h3>业务说明</h3>{detail.details.map((line,index)=><p key={index}>{line}</p>)}</section>
    {detail.scope&&<p><strong>适用场景：</strong>{detail.scope}</p>}
    {detail.conflictResolution&&<p><strong>与已有规则的关系：</strong>{detail.conflictResolution}</p>}
    {detail.impact&&<p><strong>本次变更的预期影响：</strong>{detail.impact}</p>}
    {!!detail.acceptance?.length&&<section><h3>本次变更的验证计划</h3><ul>{detail.acceptance.map((line,index)=><li key={index}>{line}</li>)}</ul><p>以上为已确认提案中的验收办法，尚不代表已具备完整测试数据或已经验证通过。</p></section>}
    {!!examples.length&&<section className="ai-rule-example" aria-label="规则业务例子"><h3>举个例子</h3>{examples.map((example,index)=><p key={index}>{examples.length>1&&<strong>例 {index+1}：</strong>}{example}</p>)}<small>示意场景，用于帮助理解规则。</small></section>}
    <h3>规则源头</h3><p>这条业务描述归并了 {detail.sourceEntryCount} 项原始记录，对应 {detail.sourceCount} 处实现或配置位置；同一含义的参数、策略和检查不再分散列出。</p>
    <div className="ai-rule-origins">{detail.originSummary.map(origin=><p key={origin.kind}><strong>{origin.label}（{origin.count} 项）：</strong>{origin.description}</p>)}</div>
    {!!detail.inputOrigins.length&&<p>部分源码还记载了原始输入或设计依据：{detail.inputOrigins.map((url,index)=><a key={url} href={url} target="_blank" rel="noreferrer">依据 {index+1} ↗ </a>)}</p>}
    {detail.approval&&<section className="ai-rule-example"><h3>本版本的确认来源</h3><p>{detail.approval.approvedBy} 于 {detail.approval.confirmedAt.slice(0,19).replace('T',' ')} 确认规则库提案。</p>
     <p>提案记录：{detail.approval.proposalId}{detail.approval.relatedRuleId&&<> · 关联原规则：{detail.approval.relatedRuleId}</>}</p>
     {!!detail.revisions?.length&&<details><summary>查看此前规则文字（{detail.revisions.length} 版）</summary>{detail.revisions.map((version,index)=><section key={index}><h4>{version.title}</h4>{version.description.map((line,i)=><p key={i}>{line}</p>)}</section>)}</details>}
    </section>}
    <section className="ai-rule-maturity" aria-label="规则成熟度现状">
     <div className="ai-rule-maturity-heading"><h3>成熟度现状</h3><span className={'ai-maturity-badge is-'+detail.maturity.level.toLowerCase()}>{detail.maturity.level}</span><small>AI 初评 · {detail.maturity.confirmation}</small></div>
     <p>{detail.maturity.summary}</p>
     <p className="ai-maturity-candidate-note">{detail.maturity.provisional?'候选表示已具备相应的准备证据，尚未认定正式达标。':'该版本的文字已由用户确认入库，尚未因此完成工程场景与执行验证。'}成熟度与业务是否生效、最近一次验证是否通过分别判断。</p>
     <div className="ai-maturity-levels" aria-label="成熟度分级">{detail.maturity.levels.map(level=><span key={level.id} className={level.id===detail.maturity.level?'is-current':''} title={level.criterion}>{level.id}</span>)}</div>
     {!!detail.maturity.scenarios.length&&<><h4>已有考题依据</h4><ul>{detail.maturity.scenarios.map((scenario,index)=><li key={scenario.path+':'+scenario.line+':'+index}><p>{scenario.scope}</p><a href={scenario.url} target="_blank" rel="noreferrer">{scenario.path} · 第 {scenario.line} 行 ↗</a></li>)}</ul></>}
     <h4>还缺什么</h4><ul>{detail.maturity.gaps.map((gap,index)=><li key={index}>{gap}</li>)}</ul>
     <p><strong>下一步：</strong>{detail.maturity.nextStep}</p>
     <p className="ai-maturity-footnote">{detail.maturity.latestVerification}<br/>{detail.maturity.businessStatus}<br/>依据：《{detail.maturity.framework.title}》{detail.maturity.framework.version}，第 {detail.maturity.framework.slide} 页。评估记录：{detail.maturity.assessedAt.slice(0,10)}。</p>
    </section>
    <details className="ai-rule-evidence"><summary>查看来源文件、行号和版本（{detail.sourceCount} 处）</summary>
     <p>以下链接固定在来源版本 <code>{detail.snapshot.sha}</code>，不是会随 main 更新的浮动页面。</p>
     {detail.sources.map(renderSource)}
    </details>
    <details className="ai-rule-evidence"><summary>核对归并前的原始记录（{detail.sourceEntryCount} 项）</summary>
     <p>这里保留原始摘录，便于核对差异，不把候选、样例和不同入口的定义改成统一生效结论。</p>
     {detail.observations.map(observation=><section className="ai-rule-observation" key={observation.id}><h4>{observation.title}</h4>{observation.details.map((line,index)=><p key={index}>{line}</p>)}<small>原始记录 {observation.id} · {label(listing?.kinds,observation.kind)}</small></section>)}
    </details>
    <p className="ai-rule-reference">规则引用：{detail.id}{!!detail.tags?.length&&<> · 关联参数：{detail.tags.join('、')}</>}</p>
   </>}
  </article>
 </section>;
}
