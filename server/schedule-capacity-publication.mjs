import {randomUUID} from 'node:crypto';
import {rows,hash,refreshDerived,validateWorkbook} from './workbook-model.mjs';
import {applyScheduleCapacity} from './schedule-capacity-input.mjs';

const fail=message=>{throw Object.assign(Error(message),{status:409,code:'CAPACITY_PUBLICATION_CONFLICT'});};
// Prepare everything on detached snapshots. The caller commits dataset metadata
// and the adopted plan together in its existing atomic state-file replacement.
export function prepareCapacityPublication(ctx,state,group,scene,run,body,actor){
 if(group.purpose!=='capacity-bottleneck')fail('仅产能瓶颈试算可以同步正式产能参数。');
 const frozen=ctx.snapshot(run.inputRef);if(frozen.parameterContext?.scope&&frozen.parameterContext.scope!=='dataset')fail('独立试算范围不能直接发布到共享参数，请使用共享基线重新模拟。');
 const live=ctx.dataset(state,group.datasetId);if(!live)fail('当前业务数据集不存在。');
 if(live.version!==run.version||body.expectedVersion!==live.version||body.expectedParameterRevision!==(live.parameterRevision||0))fail('正式数据版本或参数修订已变化，请刷新并重新模拟后发布。');
 live.parameterContext={scope:'dataset',effectiveDay:group.definition.selection.startDay};refreshDerived(live,group.definition.selection.startDay);
 const conditions=scene.conditions.filter(c=>c.type==='capacity'&&!c.withdrawn);if(conditions.length!==1||scene.conditions.some(c=>c.type!=='capacity'&&!c.withdrawn))fail('正式发布只支持本次明确的累计产能参数，不能混入其他情景条件。');
 let applied;try{applied=applyScheduleCapacity(live,conditions[0],group.definition.selection,{actor});}catch(e){fail('正式产能参数与模拟基线不一致：'+e.message+'；请采用当前正式参数重新模拟，或仅发布当前计划。');}
 const d=applied.input,at=new Date().toISOString(),revision=(live.parameterRevision||0)+1;
 // Additional physical entities must be exactly the entities used by the
 // verified candidate, rather than unverified copies of a changed template.
 for(const change of applied.changes.filter(c=>c.kind==='add'))for(const id of change.entityIds){
  const row=rows(d,'设备与工装').find(r=>r['资源编号']===id),verified=rows(frozen,'设备与工装').find(r=>r['资源编号']===id),fields=['资源类别','资源组编号','可用数量','标准日产能千克','单次批量上限千克','同时占位上限千克','资源占用方式','生产日历方式'];
  if(!verified||fields.some(f=>String(row[f]??'')!==String(verified[f]??'')))fail('新增实体的模板产能已变化，请重新模拟后发布。');
  row['资源名称']=row['资源名称'].replace('模拟新增','新增');row._publishedFromRunId=run.id;
  for(const member of rows(d,'工装资源池').filter(r=>r['实体工装编号']===id))member['工装名称']=row['资源名称'];
 }
 const issues=validateWorkbook(d,{completeness:false});if(issues.length)throw Object.assign(Error('正式参数校验未通过：'+issues.slice(0,5).map(i=>[i.sheet,i.field,i.message].filter(Boolean).join(' / ')).join('；')),{status:422,code:'CAPACITY_PUBLICATION_INVALID'});
 for(const change of applied.changes.filter(c=>c.kind==='add'))(d.parameterChangeLog??=[]).push({id:randomUUID(),at,actor,revision,datasetVersion:d.version,scope:'dataset',operation:'新增产能实体',table:'设备与工装',object:change.object,field:change.field,before:0,after:change.after,entityIds:change.entityIds,runId:run.id});
 d.parameterRevision=revision;d.parameterUpdatedAt=at;d.checkedAt=null;d.checksInvalidated=true;
 d.overlay=[...(d.overlay||[]),{version:d.version,parameterRevision:revision,actor,at,operation:'capacity-published',runId:run.id,reason:'确认发布产能参数与排程结果'}];
 const ref=ctx.persist(d),entry={...ctx.summary(d),ref,tableRefs:ctx.tableRefs(d,ref),parameterBindings:Object.fromEntries(Object.keys(d.tables).map(t=>[t,(d.bindings||[]).filter(b=>b.sheet===t)]))};
 return {dataset:state.datasets.find(s=>s.id===d.id),entry,receipt:{scope:'dataset',datasetId:d.id,version:d.version,parameterRevision:revision,fromDay:group.definition.selection.startDay,toDay:group.definition.selection.endDay,inputHash:hash(d),changes:applied.changes,at,actor}};
}
