import {useEffect,useRef,useState} from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type {QueryApi} from './QueryReportsTypes';
import {KnowledgeAssetsView,type ValidationAsset} from './KnowledgeAssetsView';

export type KnowledgeLink={label:string;url:string};
type Reading={kind:string;title:string;url:string;text?:string|null;format?:string;state?:string;note?:string;asset?:ValidationAsset;items?:{title:string;url:string;state?:string}[];comments?:{id:number;at:string;text:string}[]};
export function resolveKnowledgeLink(href:string,base:string){
 try{const url=new URL(href,base);return ['https:','http:'].includes(url.protocol)?url.href:undefined;}catch{return undefined;}
}
function words(value:unknown):string{
 if(typeof value==='string'||typeof value==='number')return String(value);
 if(Array.isArray(value))return value.map(words).join('');
 return value&&typeof value==='object'&&'props' in value?words((value as {props:{children?:unknown}}).props.children):'';
}
export function KnowledgeMarkdown({text,base,onOpen}:{text:string;base:string;onOpen:(link:KnowledgeLink)=>void}){
 const ref=useRef<HTMLDivElement>(null);
 // Preserve the explicit chapter anchors used by the V2 baseline, without enabling HTML.
 const anchors=new Map(Array.from(text.matchAll(/<a\s+(?:id|name)=["']([\w.:-]+)["']\s*>\s*<\/a>\s*\n#{1,6}\s+([^\n]+)/gi),match=>[match[2].trim(),match[1]]));
 const markdown=text.replace(/<a\s+(?:id|name)=["']([\w.:-]+)["']\s*>\s*<\/a>/gi,'\n');
 // Assign anchors once per parsed document, independent of React's repeated rendering.
 function headingIds(){return (tree:unknown)=>{
  type Node={type:string;value?:string;children?:Node[];data?:{hProperties?:Record<string,unknown>}};
  const ids=new Map<string,number>(),plain=(node:Node):string=>node.value||node.children?.map(plain).join('')||'';
  function visit(node:Node){
   if(node.type==='heading'){
    const title=plain(node),slug=anchors.get(title)||title.toLowerCase().replace(/[^\p{L}\p{N}_\-\s]/gu,'').replace(/\s/g,'-');
    const count=ids.get(slug)||0;ids.set(slug,count+1);
    node.data={...node.data,hProperties:{...node.data?.hProperties,id:'knowledge-heading-'+slug+(count?'-'+count:'')}};
   }
   node.children?.forEach(visit);
  }
  visit(tree as Node);
 };}
 function open(href:string,label:string){
  const resolved=resolveKnowledgeLink(href,base);if(!resolved)return;
  const target=new URL(resolved),current=new URL(base);
  if(target.origin===current.origin&&target.pathname===current.pathname&&target.hash){
   let id;try{id=decodeURIComponent(target.hash.slice(1));}catch{return;}
   const node=Array.from(ref.current?.querySelectorAll('[id]')||[]).find(el=>el.id==='knowledge-heading-'+id||el.id===id);
   node?.scrollIntoView({block:'start'});return;
  }
  onOpen({url:resolved,label});
 }
 return <div ref={ref} className="ai-knowledge-markdown"><Markdown remarkPlugins={[remarkGfm,headingIds]} skipHtml components={{
  a:({href,children})=>href?<button type="button" className="ai-inline-link" onClick={()=>open(href,words(children))}>{children}</button>:<span>{children}</span>,
  img:({src,alt})=>src?<button type="button" className="ai-inline-link" onClick={()=>open(src,alt||'图片')}>查看图片：{alt||'文档图片'}</button>:null,
  table:({children})=><div className="ai-document-table"><table>{children}</table></div>,
 }}>{markdown}</Markdown></div>;
}
export function KnowledgeReader({api,link,onOpen,onBack}:{api:QueryApi;link:KnowledgeLink;onOpen:(link:KnowledgeLink)=>void;onBack:()=>void}){
 const [result,setResult]=useState<{url:string;data?:Reading;error?:string}>(),[attempt,setAttempt]=useState(0);
 const ref=useRef<HTMLElement>(null);
 useEffect(()=>{
  let active=true;setResult(undefined);
  ref.current?.closest('.ai-column-detail')?.scrollTo({top:0});
  const asset=/^aps-asset:([a-z0-9-]+)$/.exec(link.url),rule=/^aps-rule:(B-[a-f0-9]{14})$/.exec(link.url);
  const endpoint=asset?'/collaboration/assets/'+asset[1]:rule?'/collaboration/rules/'+rule[1]:'/collaboration/reader?url='+encodeURIComponent(link.url);
  api(endpoint).then(value=>{
   const data=asset?{...value,url:link.url,asset:value}:rule?{kind:'rule',title:value.title,url:'https://github.com/huiliangtao666/APS/blob/main/README.md',text:[...value.details,...(value.examples||[])].join('\n\n')}:value;
   if(active)setResult({url:link.url,data});
  }).catch(error=>{if(active)setResult({url:link.url,error:error.message});});
  return()=>{active=false;};
 },[api,link.url,attempt]);
 const data=result?.url===link.url?result.data:undefined,error=result?.url===link.url?result.error:undefined;
 return <section ref={ref} className="ai-knowledge-reader" aria-label="资料阅读">
  <div className="ai-reader-toolbar"><button type="button" onClick={()=>{ref.current?.closest('.ai-column-detail')?.scrollTo({top:0});onBack();}}>← 返回</button><span>{link.label}</span></div>
  <header className="ai-record-header"><h2>{data?.title||link.label}</h2>{data?.state&&<p>{data.state}</p>}</header>
  {error?<p role="alert">{error} <button type="button" onClick={()=>setAttempt(v=>v+1)}>重试</button></p>:!data&&<p role="status">正在读取资料…</p>}
  {data&&<>
   {data.note&&<p className="ai-notice">{data.note}</p>}
   {data.asset&&<KnowledgeAssetsView asset={data.asset}/>}
   {data.text!=null&&(data.format==='image-svg'?<img className="ai-validation-svg" alt={data.title} src={'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(data.text)}/>:data.format==='text'?<pre className="ai-document-code">{data.text}</pre>:<KnowledgeMarkdown text={data.text} base={data.url} onOpen={onOpen}/>)}
   {!!data.items?.length&&<ul className="ai-document-items">{data.items.map(item=><li key={item.url}><button type="button" className="ai-inline-link" onClick={()=>onOpen({label:item.title,url:item.url})}>{item.title}</button>{item.state&&<small> · {item.state}</small>}</li>)}</ul>}
   {data.kind==='directory'&&!data.items?.length&&<p>此处暂无可读取的资料。</p>}
   {!!data.comments?.length&&<section><h3>处理记录</h3>{data.comments.map((comment,index)=><details key={comment.id} open={index===0}><summary>{new Date(comment.at).toLocaleString('zh-CN',{timeZone:'Asia/Singapore',hour12:false})}</summary><KnowledgeMarkdown text={comment.text} base={data.url} onOpen={onOpen}/></details>)}</section>}
  </>}
 </section>;
}
