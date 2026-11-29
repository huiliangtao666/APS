import {rows,PROFILE,dayDate} from './workbook-model.mjs';
import {sourceHash as hash,copyReportSource} from './query-reports/source-copy.mjs';
import {scopeFor} from './parameter-contract.mjs';
import {sourceIdentity} from './workbook-workbench.mjs';

export class WorkbookQueryContextError extends Error {
  constructor(code,status=422){super(code);this.code=code;this.status=status;}
}
const reject=(code,status)=>{throw new WorkbookQueryContextError(code,status);};
const object=v=>v&&typeof v==='object'&&!Array.isArray(v);

/** Read only the explicitly selected authoritative workbook snapshot.
 * No state write, recovery, parameter mutation, worker, cache, or latest fallback.
 * Report-domain projection/filtering remains owned by server/query-reports.
 */
export function workbookQueryContext(ctx,ref,actor=''){
  if(!object(ref)||Object.keys(ref).some(k=>!['datasetId','version','runId'].includes(k))||
    typeof ref.datasetId!=='string'||!ref.datasetId||ref.datasetId.length>100||
    !Number.isSafeInteger(ref.version)||ref.version<1||
    (ref.runId!==undefined&&(typeof ref.runId!=='string'||!ref.runId||ref.runId.length>100)))reject('CONTEXT_INVALID');
  let input,run,inputHash;
  if(ref.runId!==undefined){
    run=ctx.readRun?ctx.readRun(ref.runId):ctx.read().runs.find(r=>r.id===ref.runId);
    if(!run||run.deletedAt)reject('RUN_NOT_FOUND',404);
    if(run.datasetId!==ref.datasetId||run.version!==ref.version)reject('CONTEXT_MISMATCH',409);
    try{input=ctx.snapshot(run.inputRef);}catch{reject('FROZEN_INPUT_UNAVAILABLE',409);}
    if(!input||(inputHash=hash(input))!==run.inputHash)reject('FROZEN_INPUT_CORRUPT',409);
    if(run.result){
      if(!run.resultHash||hash(run.result)!==run.resultHash)reject('FROZEN_RESULT_CORRUPT',409);
      const p=run.result;
      if(!['completed','partial'].includes(run.status)||p.status!==run.status||
        p.source?.datasetId!==input.id||p.source?.version!==input.version||p.source?.fileHash!==input.fileHash||
        p.source?.mappingHash!==hash(input.mapping)||p.source?.parameterHash!==hash(rows(input,'配置参数'))||
        hash(p.conditions)!==hash({...run.selection,interval:'[start,end)'}))reject('FROZEN_RESULT_SOURCE_MISMATCH',409);
    }
  }else{
    try{input=ctx.dataset((ctx.readMetadata||ctx.read)(),ref.datasetId,ref.version);}catch{reject('DATASET_SOURCE_UNAVAILABLE',409);}
    if(!input)reject('DATASET_NOT_FOUND',404);
  }
  if(input.id!==ref.datasetId||input.version!==ref.version||!object(input.tables))reject('CONTEXT_MISMATCH',409);
  const origin=run?.provenance?.dayZero||run?.result?.dayZero||input.dayZero||(input.profile===PROFILE?dayDate(0):undefined);
  if(typeof origin!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(origin)||!Number.isFinite(Date.parse(origin))||new Date(origin).toISOString().slice(0,10)!==origin)reject('DAY_ZERO_NOT_PROVIDED');
  let scope;try{
    const requested=run?.provenance?.parameterScope||'dataset';
    // Frozen runtime inputs intentionally omit mutable trial catalogues. Their
    // scope and actor were frozen on the run; never consult today's catalogue.
    if(run&&requested!=='dataset'){if(run.actor!==actor||input.parameterContext?.scope!==requested)reject('FORBIDDEN',403);scope=requested;}
    else scope=scopeFor(input,requested,actor);
  }catch{reject('FORBIDDEN',403);}
  const sources=sourceIdentity(input);
  const identity={scope,datasetId:input.id,version:input.version,...(run?{runId:run.id}:{}),
    inputHash:inputHash??hash(input),fileHash:input.fileHash,parameterHash:sources.parameterHash,mappingHash:sources.mappingHash,
    ...(run?.resultHash?{resultHash:run.resultHash}:{}),dayZero:origin,
    ...(run?.provenance?.minuteOrigin||run?.result?.minuteOrigin||input.minuteOrigin?{minuteOrigin:run?.provenance?.minuteOrigin||run?.result?.minuteOrigin||input.minuteOrigin}:{}),
    timeUnit:run?.provenance?.timeUnit||run?.result?.timeUnit||input.timeUnit||(input.profile===PROFILE?'day':undefined)};
  identity.fingerprint=hash(identity);
  // Clones prevent a projection from mutating the shared in-memory authority.
  return {identity,actor,input:copyReportSource(input),run:run?copyReportSource(run):undefined,sources:copyReportSource(sources)};
}

// Only reporting routes reuse a validated, immutable context. Both the
// authoritative state file and referenced snapshot are checked on every hit.
export function createWorkbookQueryReader(ctx){
  const cache=new Map();
  const freeze=value=>{
    if(value&&typeof value==='object'&&!Object.isFrozen(value)){
      for(const child of Object.values(value))freeze(child);
      Object.freeze(value);
    }
    return value;
  };
  return (ref,actor)=>{
    if(!object(ref)||!ctx.sourceRevision)return workbookQueryContext(ctx,ref,actor);
    const revision=ctx.sourceRevision(ref);
    if(!revision)return workbookQueryContext(ctx,ref,actor);
    const key=JSON.stringify([ref,actor]),saved=cache.get(key);
    if(saved?.revision===revision)return saved.value;
    const value=freeze(workbookQueryContext(ctx,ref,actor));
    if(cache.has(key))cache.delete(key);
    while(cache.size>=2)cache.delete(cache.keys().next().value);
    cache.set(key,{revision,value});
    return value;
  };
}

export function workbookQueryBoundContext(ctx,identity,actor='',get=(ref,actor)=>workbookQueryContext(ctx,ref,actor)){
  if(!object(identity)||typeof identity.fingerprint!=='string')reject('FINGERPRINT_REQUIRED',409);
  const value=get({datasetId:identity.datasetId,version:identity.version,...(identity.runId!==undefined?{runId:identity.runId}:{})},actor);
  for(const key of ['scope','fingerprint','inputHash','parameterHash','mappingHash','resultHash','fileHash','dayZero','timeUnit','minuteOrigin'])
    if(value.identity[key]!==identity[key])reject('CONTEXT_MISMATCH',409);
  return value;
}
