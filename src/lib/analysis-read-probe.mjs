import {apiResponseMetadata,diagnosticError} from './assistant-diagnostics.mjs';
/** A read deadline only: never abort or replay a write with unknown outcome. */
export async function withAnalysisReadDeadline(produce,timeoutMs=8000){
 const controller=new AbortController();let timer;
 const timeout=()=>Object.assign(Error('冻结资料读取超过8秒，已停止本次读取；请在诊断信息中检测读取。'),{code:'ANALYSIS_READ_TIMEOUT'});
 try{return await Promise.race([Promise.resolve().then(()=>produce(controller.signal)),new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(timeout());},timeoutMs);})]);}
 catch(error){if(controller.signal.aborted)throw timeout();throw error;}
 finally{clearTimeout(timer);}
}
/** Exercise precisely the authenticated source API, with small deterministic
 * probes and one realistic E1–E3 batch. No model, business mutation or polling. */
export async function probeAnalysisReads(api,analysis,report,checkCurrent=()=>true){
 if(!analysis?.id||!analysis.identity?.fingerprint)throw Error('请先选择已有分析请求');
 const requests=[{name:'manifest',source:'manifest'},...['E1','E2','E3'].map(view=>({name:view,source:'view',view,offset:0,limit:1})),{name:'batch',source:'batch',requests:['E1','E2','E3'].map(view=>({source:'view',view,windowIndex:0,offset:0,limit:25}))}];
 const emit=value=>{try{report(value);}catch{/* A diagnostic observer never changes a read. */}};
 emit({event:'diagnostics.read.probe.begin',kind:'start',analysisId:analysis.id});
 for(const {name,...query} of requests){
  if(!checkCurrent())throw Object.assign(Error('分析页面已切换，停止检测'),{code:'navigated'});
  const started=Date.now(),base={event:'diagnostics.read.probe',probeName:name,analysisId:analysis.id,source:query.source,view:query.view};emit({...base,kind:'start'});
  try{
   const response=await api('/workbooks/schedule-analysis/source',{id:analysis.id,identity:analysis.identity,...query});
   if(!checkCurrent())throw Object.assign(Error('分析页面已切换，忽略检测结果'),{code:'navigated'});
   emit({...base,kind:'success',durationMs:Date.now()-started,...apiResponseMetadata(response),message:'此项样本已返回；不代表整项分析完成。'});
  }catch(error){emit({...base,kind:'error',durationMs:Date.now()-started,...diagnosticError(error)});throw error;}
 }
}
