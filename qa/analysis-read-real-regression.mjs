// Explicit task fixture only; never reads or mutates the live app's data.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {hash} from '../server/workbook-model.mjs';
import {workbookQueryContext} from '../server/workbook-query-report-context.mjs';
import {readAnalysisSource} from '../server/schedule-ai-analysis.mjs';
const {input,run}=JSON.parse(fs.readFileSync(new URL('./fixtures/task-analysis-selected.json',import.meta.url)));
const before=hash({input,run}),ctx={read:()=>({runs:[run]}),snapshot:()=>input};
const v=workbookQueryContext(ctx,{datasetId:run.datasetId,version:run.version,runId:run.id},run.actor);
const samples=[];
function read(q){const begin=performance.now(),answer=readAnalysisSource(v,q),ms=performance.now()-begin;samples.push({source:q.source,view:q.view,windowIndex:q.windowIndex,day:q.day,ms:Math.round(ms),bytes:Buffer.byteLength(JSON.stringify(answer))});assert.ok(ms<10000,JSON.stringify(samples.at(-1)));return answer;}
const manifest=read({source:'manifest'});assert.equal(manifest.demandIds.length,16);assert.equal(manifest.viewWindows.length,2);
const views=[];
for(const view of ['E1','E2','E3','E4','E5','E6']){
 let windowIndex=0,count=0;const ids=new Set();
 while(windowIndex!==null){let offset=0,nextWindowIndex=null;do{const page=read({source:'view',view,windowIndex,offset,limit:100});assert.ok(page.nextOffset===null||page.nextOffset>offset);count+=page.records.length;for(const r of page.records)ids.add(r.id);offset=page.nextOffset;nextWindowIndex=page.nextWindowIndex;}while(offset!==null);windowIndex=nextWindowIndex;}
 views.push({view,recordsAcrossWindows:count,uniqueIds:ids.size});
 if(view==='E2')assert.deepEqual([...ids].sort(),[...manifest.demandIds].sort());
 if(view==='E6')assert.ok(run.result.tasks.every(t=>ids.has(t.id)), 'every frozen task covered');
}
for(const source of ['input','result']){const root=read({source});assert.ok(root.keys?.length);}
for(const day of [run.selection.startDay,run.selection.endDay-1]){const answer=read({source:'capacity',day,path:['resources'],limit:100});assert.ok(answer.total>0);assert.ok(answer.records.length>0);}
assert.equal(hash({input,run}),before);
console.log(JSON.stringify({realRegression:'passed',frozenRunId:run.id,days:run.selection.endDay-run.selection.startDay,demands:manifest.demandIds.length,views,maxSourceMs:Math.max(...samples.map(x=>x.ms)),samples},null,2));
