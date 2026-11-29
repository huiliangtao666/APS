export const ASSISTANT_DIAGNOSTIC_VERSION='AD-20261110-5';
const responseMetadata=new WeakMap();
export function recordApiResponse(value,metadata){if(value&&typeof value==='object')responseMetadata.set(value,sanitizeDiagnostic(metadata));return value;}
export function apiResponseMetadata(value){return value&&typeof value==='object'?responseMetadata.get(value)||{}:{};}
const strings=['event','kind','operationId','requestId','traceId','pageConnectionId','previousPageConnectionId','threadId','analysisId','action','source','view','code','message','phase','mode','appInstanceId','appId','status','serverTime','observedAt','method','probeName','budgetKind','resetAt'];
const numbers=['httpStatus','durationMs','windowIndex','offset','limit','contractVersion','deploymentGeneration','received','expected','attempt','serverDurationMs'];
const clean=value=>{
 const text=String(value).replace(/https?:\/\/[^\s"']+/gi,url=>url.split(/[?#]/)[0]);
 if(/\bBearer\s|\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b|(?:token|ticket|authorization|password|secret|cookie|access[_-]?key)["']?\s*[=:]/i.test(text))return '[含登录凭证的详情已隐藏]';
 return text.replace(/\b(?:ak|sk)_[A-Za-z0-9_-]+\b/g,'[密钥已隐藏]').slice(0,300);
};
/** Strict allowlist: never retain a payload, prompt, result rows, headers or credentials. */
export function sanitizeDiagnostic(value={}){
 if(!value||typeof value!=='object')return {};
 const result={};for(const key of strings)if(['string','number'].includes(typeof value[key]))result[key]=clean(value[key]);
 for(const key of numbers)if(typeof value[key]==='number'&&Number.isFinite(value[key]))result[key]=value[key];
 return result;
}
export function diagnosticError(error){return sanitizeDiagnostic({code:error?.detail?.error||error?.code||error?.name||'ERROR',message:error?.message||'操作失败',httpStatus:error?.status,serverDurationMs:error?.serverDurationMs,traceId:error?.traceId||error?.detail?.traceId||error?.requestId});}
export function createDiagnosticLog(limit=30){
 let events=Object.freeze([]),sequence=0,context={};const subscribers=new Set();
 return {add(event){const safe=sanitizeDiagnostic(event);const entry=Object.freeze({...safe,id:++sequence,at:new Date().toISOString()});events=Object.freeze([entry,...events].slice(0,limit));if(safe.event==='assistant.runtime')context.runtime=entry;if(safe.event==='assistant.quota')context.quota=entry;if(safe.event==='assistant.ui.phase')context.phase=entry;if(safe.event==='page.operation'&&safe.operationId==='schedule-analysis.result')context.lastWrite=entry;if(safe.event==='page.operation'&&safe.operationId==='schedule-analysis.read')context.lastRead=entry;if(safe.event==='analysis.api'&&safe.operationId==='/workbooks/schedule-analysis/source')context.lastSourceRead=entry;if(safe.event==='diagnostics.read.probe.begin')for(const name of ['manifest','E1','E2','E3','batch'])delete context['probe_'+name];if(safe.event==='diagnostics.read.probe'&&['manifest','E1','E2','E3','batch'].includes(safe.probeName))context['probe_'+safe.probeName]=entry;if(safe.event==='assistant.connected'&&safe.pageConnectionId&&context.connection?.pageConnectionId&&safe.pageConnectionId!==context.connection.pageConnectionId)context.connectionChange=Object.freeze({...entry,previousPageConnectionId:context.connection.pageConnectionId});if(safe.pageConnectionId||safe.threadId)context.connection=Object.freeze({...context.connection,...entry});if(safe.kind==='error')context.failure=entry;if(safe.kind==='error'&&(safe.code==='FRAME_AUTH_REDIRECT'||safe.event==='assistant.authRequired'||safe.event==='copilot.session.renew.failed'))context.authFailure=entry;if(safe.event==='analysis.api'&&safe.kind==='success'&&safe.method==='GET'&&safe.operationId==='/workbooks/schedule-analysis')context.statusRead=entry;for(const fn of subscribers){try{fn();}catch{/* Read-only observers cannot break requests. */}}},getSnapshot:()=>events,getContext:()=>({...context}),subscribe(fn){subscribers.add(fn);return()=>subscribers.delete(fn);}};
}
export function traceAnalysisApi(api,log){return async(path,body)=>{
 const start=Date.now(),base={event:'analysis.api',method:body?'POST':'GET',operationId:path.split('?')[0],analysisId:body?.id,action:body?.action,source:body?.source,view:body?.view,windowIndex:body?.windowIndex,offset:body?.offset,limit:body?.limit};
 log.add({...base,kind:'start'});
 try{const value=await api(path,body);log.add({...base,kind:'success',durationMs:Date.now()-start,...apiResponseMetadata(value)});return value;}
 catch(error){log.add({...base,kind:'error',durationMs:Date.now()-start,...diagnosticError(error)});throw error;}
};}
