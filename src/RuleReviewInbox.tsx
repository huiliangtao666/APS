import {useEffect,useRef,useState} from 'react';
import {RuleChangeProposal,type RuleChange,type RuleImpact} from './RuleChangeProposal';
import type {QueryApi} from './QueryReportsTypes';

type Item={id:string;updatedAt:string;createdAt:string;submittedBy:string;question:string;workspaceId:string;datasetId:string;version:number;ruleChanges:RuleChange[];ruleImpacts?:RuleImpact[];lastError?:string};
type Outcome={id:string;success:boolean;message?:string;sessionId?:string;status?:string};
export function RuleReviewInbox({api,onReviewed,onConversation}:{api:QueryApi;onReviewed:()=>void;onConversation:(id:string)=>void}){
 const [items,setItems]=useState<Item[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[results,setResults]=useState<Outcome[]>([]);
 const request=useRef<{key:string;id:string}>();
 async function load(){setLoading(true);setError('');try{setItems((await api('/workbooks/assistant/rule-reviews')).items);}catch(error){setError((error as Error).message);}finally{setLoading(false);}}
 useEffect(()=>{void load();},[api]);
 async function decide(selected:Item[],decision:'approve'|'cancel'){
  if(busy||!selected.length)return;setBusy(true);setError('');setResults([]);
  const key=JSON.stringify([decision,selected.map(item=>[item.id,item.updatedAt])]);if(request.current?.key!==key)request.current={key,id:crypto.randomUUID()};
  try{const output:Outcome[]=[];
   for(let offset=0;offset<selected.length;offset+=100){const chunk=selected.slice(offset,offset+100);const reply=await api('/workbooks/assistant/rule-reviews/decide',{decision,requestId:request.current.id,ids:chunk.map(item=>item.id),versions:Object.fromEntries(chunk.map(item=>[item.id,item.updatedAt]))});output.push(...reply.results);setResults([...output]);}
   await load();onReviewed();if(output.some(item=>item.success&&decision==='approve'))window.dispatchEvent(new Event('aps-rules-knowledge-updated'));
  }catch(error){setError((error as Error).message);}finally{setBusy(false);}
 }
 return <section className="rule-review-inbox" aria-label="规则优化审核待办">
  <header><h2>规则优化待办（{items.length}）</h2><button type="button" disabled={busy||loading} onClick={()=>void load()}>刷新待办</button></header>
  <p>汇总所有用户提交的新增或修改规则建议。确认结果将保存在您的 AI 助手中，并同步回提交者的原对话。</p>
  {error&&<p role="alert">{error}</p>}{loading&&<p role="status">正在读取待办…</p>}
  {!!items.length&&<div className="rule-review-actions"><button type="button" disabled={busy||loading} onClick={()=>void decide(items,'approve')}>一键确认全部（{items.length}）</button><button type="button" disabled={busy||loading} onClick={()=>void decide(items,'cancel')}>一键取消全部（{items.length}）</button></div>}
  {!items.length&&!loading&&!error&&<p>暂无待审核的规则建议。</p>}
  {!!results.length&&<div role="status"><p>已处理 {results.filter(item=>item.success).length} 条，未完成 {results.filter(item=>!item.success).length} 条。</p>{results.map(item=><p key={item.id}>{item.message||'已处理。'}{item.sessionId&&<button type="button" onClick={()=>onConversation(item.sessionId!)}>查看我的审核对话</button>}</p>)}</div>}
  {items.map(item=><article key={item.id} className="rule-review-item"><h3>{item.submittedBy} · {item.question}</h3><p>{item.workspaceId} · V{item.version} · {new Date(item.createdAt).toLocaleString('zh-CN')}</p>
   {item.lastError&&<p role="alert">上次未完成：{item.lastError}</p>}
   <RuleChangeProposal changes={item.ruleChanges} impacts={item.ruleImpacts}/>
   <div className="rule-review-actions"><button type="button" disabled={busy} onClick={()=>void decide([item],'approve')}>确认修改规则</button><button type="button" disabled={busy} onClick={()=>void decide([item],'cancel')}>取消此建议</button></div>
  </article>)}
 </section>;
}
