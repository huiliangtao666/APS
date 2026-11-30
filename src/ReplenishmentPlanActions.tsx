import {useEffect,useState} from 'react';
import type {QueryApi} from './QueryReportsTypes';
type Review={runId:string;datasetId:string;version:number;currentDay:number;plans:{id:string;status:string;draftId?:string}[]};
export async function confirmReplenishment(api:QueryApi,review:Review,id:string){
 if(!review.plans.some(p=>p.id===id))throw Error('补料计划不属于当前运行');
 return api('/workbooks/datasets/'+encodeURIComponent(review.datasetId)+'/draft',{expectedVersion:review.version,sourceRun:review.runId,suggestionId:id,action:'confirm-replenishment',currentDay:review.currentDay,reason:'确认排程已提交补料计划 '+id});
}
export function ReplenishmentPlanActions({api,runId,ids,canWrite}:{api:QueryApi;runId:string;ids:string[];canWrite:boolean}){
 const [review,setReview]=useState<Review>(),[busy,setBusy]=useState(''),[error,setError]=useState(''),[message,setMessage]=useState('');
 const path='/workbooks/runs/'+encodeURIComponent(runId)+'/replenishment-plans';
 useEffect(()=>{let live=true;setReview(undefined);setError('');api(path).then(r=>{if(r.runId!==runId)throw Error('补料运行身份不一致');if(live)setReview(r);}).catch(e=>{if(live)setError(e.message);});return()=>{live=false;};},[api,path]);
 async function confirm(id:string){setBusy(id);setError('');setMessage('');try{const result=await confirmReplenishment(api,review!,id);setReview(await api(path));setMessage('补料计划已确认，记入输入 V'+result.version+'；仍需实际到货及放行。当前冻结排程保留原始补料假设。');}catch(e){setError((e as Error).message);}finally{setBusy('');}}
 return <section className="task-detail-group" aria-label="补料计划确认"><h4>补料计划确认</h4><p className="risk-relation-note">上方为运行时冻结假设，以下为当前确认状态。确认后记入业务输入版本，不对外下单，也不改写库存实绩。</p>{error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}{!review&&!error&&<p>正在读取确认记录…</p>}{review?.plans.filter(p=>ids.includes(p.id)).map(p=><div key={p.id} className="replenishment-confirm-row"><span>{p.id}</span><b>{p.status==='confirmed'?'已确认（模拟补料）':p.status==='void'?'已作废，需重新排程':'已提交，待确认'}</b>{p.status==='submitted_pending_confirmation'&&<button disabled={!canWrite||!!busy} onClick={()=>confirm(p.id)}>{busy===p.id?'正在确认…':'确认补料计划'}</button>}</div>)}</section>;
}
