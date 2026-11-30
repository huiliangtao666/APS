// Page operations use the exact authenticated APIs used by the page/bridge.
// Keep the request bound to the screen; no arbitrary API proxy or mutable data.
export function scheduleAnalysisOperations(api,active,onSaved,diagnostic=()=>{}){
 const check=payload=>{
  const current=active();
  if(!current||payload?.id!==current.id||!current.identity?.fingerprint||payload?.identity?.fingerprint!==current.identity.fingerprint)throw Object.assign(Error('分析请求已切换，请在当前运行重新提交；不能操作其他运行或旧修订。'),{code:'navigated'});
 };
 const report=event=>{try{diagnostic(event);}catch{/* Diagnostics never change operation outcome. */}};
 const observe=(operationId,handler)=>async(payload,context={})=>{const started=Date.now(),base={event:'page.operation',operationId,requestId:context.requestId,contractVersion:context.contractVersion,analysisId:payload?.id,action:payload?.action,source:payload?.source,view:payload?.view,windowIndex:payload?.windowIndex};report({...base,kind:'start'});try{const value=await handler(payload);report({...base,kind:'success',durationMs:Date.now()-started});return value;}catch(error){report({...base,kind:'error',durationMs:Date.now()-started,code:error.code||error.detail?.error||error.name,message:error.message,httpStatus:error.status,traceId:error.traceId||error.detail?.traceId});throw error;}};
 return {
  'schedule-analysis.read':observe('schedule-analysis.read',async payload=>{check(payload);return {json:JSON.stringify(await api('/workbooks/schedule-analysis/source',payload))};}),
  'schedule-analysis.result':observe('schedule-analysis.result',async payload=>{check(payload);const saved=await api('/workbooks/schedule-analysis/result',payload);onSaved(saved.analysis);return {json:JSON.stringify(saved)};}),
 };
}
