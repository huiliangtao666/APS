import {workbookPlanId} from '../src/lib/workbook-run-status.mjs';
export {workbookPlanId};
const pick=(value,keys)=>Object.fromEntries(keys.filter(k=>value?.[k]!==undefined).map(k=>[k,value[k]]));
export function currentWorkbookRuns(runs){
 const plans=new Map();
 for(const run of runs){
  const key=workbookPlanId(run),current=plans.get(key);
  if(!current||(run.assistantAppliedAt||'')>(current.assistantAppliedAt||''))plans.set(key,run);
 }
 const created=new Map(runs.filter(r=>!r.assistantSourceRunId).map(r=>[r.id,r.createdAt]));
 return [...plans.values()].filter(run=>!run.deletedAt).map(run=>run.assistantSourceRunId&&!run.assistantPlanCreatedAt?
  {...run,assistantPlanCreatedAt:created.get(workbookPlanId(run))??run.createdAt}:run);
}
export function workbookRunSummary(run){
 const result=pick(run,['id','model','datasetId','version','createdAt','status','inputHash','resultHash','failure','deletedAt',
  'assistantAppliedAt','assistantSourceRunId','assistantParentRunId','assistantJobId','assistantPlanCreatedAt']);
 if(run.solver)result.solver=pick(run.solver,['requested','actual','status','durationMs']);
 if(run.planRevision)result.planRevision=pick(run.planRevision,['baseVersion','number','label','planId','rootRunId','previousRunId','runId','scope','reason','at','actor']);
 return result;
}
const meta=value=>{const {parameterBindings,...rest}=value;return rest;};
/** Cache only navigation metadata. Neither results, preview contents nor audit
 * history are needed to select the current workbook or populate run pickers. */
export function workbookReadMetadata(state){
 return {
  datasets:state.datasets.map(set=>({id:set.id,versions:set.versions.map(meta),...(set.parameterWorkspaces?{parameterWorkspaces:Object.fromEntries(Object.entries(set.parameterWorkspaces).map(([version,value])=>[version,meta(value)]))}:{})})),
  runs:state.runs.map(workbookRunSummary),
  ...(state.optimizations ? {optimizations:state.optimizations} : {})
 };
}
