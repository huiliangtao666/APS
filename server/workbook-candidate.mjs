import {hash} from './workbook-model.mjs';
export function assignCapacityPlanRevision(p,r,version,{scope='plan',actor}={}){
 if(r.planRevision)return r.planRevision;
 const previous=(p.planVersions||[]).filter(v=>v.runId!==r.id&&v.planRevision?.baseVersion===r.version).map(v=>v.planRevision.number);
 const number=Math.max(0,...previous)+1;
 const revision={contract:'workbook-plan-change-v1',baseVersion:r.version,number,label:'V'+r.version+' CR'+number,planId:p.id,rootRunId:p.baseRunId,previousRunId:version.previousRunId,runId:r.id,scope,reason:'产能参数调整生效',at:version.at,actor};
 r.planRevision=revision;version.planRevision={...revision};p.currentPlanRevision={...revision};
 return revision;
}
// Shared explicit plan-version operation. Callers must first establish current
// input/facts/condition identity and independently verify the frozen candidate.
export function appendWorkbookPlanVersion(p,r,d,identity,{actor}={}){
 p.planVersions??=[];
 const prior=p.planVersions.find(v=>v.runId===r.id);if(prior)return prior;
 const version={version:p.planVersions.length+1,previousRunId:p.headRunId,runId:r.id,inputHash:r.inputHash,resultHash:r.resultHash,workspaceIdentity:r.workspaceIdentity,scenarioIdentity:identity,...(actor?{actor}:{}),...(d.urgentOrder?{batchIds:[...d.urgentOrder.batchIds]}:{}),at:new Date().toISOString()};
 p.planVersions.push(version);p.headRunId=r.id;
 for(const batch of p.batches||[])if(d.urgentOrder?.batchIds.includes(batch.id))batch.adoptedRunId=r.id;
 if(identity){p.scenarioBusinessBaseRef??=p.baseInputRef;p.inputHistory??=[];p.inputHistory.push({ref:p.baseInputRef,inputHash:p.inputHash,revision:p.revision});p.baseInputRef=r.inputRef;p.inputHash=r.inputHash;}
 p.facts={...p.facts,sourceResultHash:hash(r.result),tasks:r.result.tasks.map(t=>({id:t.id,status:t.executionStatus||d.urgentOrder?.seedTasks.find(s=>s.id===t.id)?.executionStatus||'not_started',...(r.result.timeUnit==='day'?{startDay:t.start,endDay:t.end,executedQuantity:t.executionPrefix?t.quantity:p.facts.tasks.find(f=>f.id===t.id)?.executedQuantity??0}:{startMinute:t.start,endMinute:t.end}),quantity:t.quantity,cleaning:t.cleaning,laborIntervals:t.laborIntervals,toolEndMinute:t.toolEndMinute})),allocations:r.result.allocations.map((a,index)=>({index,sourceHash:hash(a),quantity:a.urgentProtected&&!a.statusReservation?a.quantity:0,kind:a.urgentProtected&&!a.statusReservation?a.protectionKind:'none',...(r.result.timeUnit==='day'?{feedDay:a.feedDay}:{feedMinute:a.feedMinute})})),completed:Object.fromEntries(r.result.demandResults.map(x=>[x.id,p.facts.completed[x.id]||0]))};
 if(p.workspace)p.workspace.seedTaskIds=p.workspace.seedTaskIds.filter(id=>r.result.tasks.some(t=>t.id===id));
 p.replacementHistory??=[];p.replacementHistory.push(...(p.replacements||[]));p.replacements=[];p.factsRevision++;p.revision++;
 return version;
}
