import test from 'node:test';import assert from 'node:assert/strict';
import {probeAnalysisReads,withAnalysisReadDeadline} from '../src/lib/analysis-read-probe.mjs';
import {createDiagnosticLog,recordApiResponse} from '../src/lib/assistant-diagnostics.mjs';
const analysis={id:'SYN',identity:{fingerprint:'SYN-F'}};
test('read deadline aborts a hung read once, returns a distinct error and never retries',async()=>{
 let signal,calls=0;
 await assert.rejects(withAnalysisReadDeadline(s=>{signal=s;calls++;return new Promise(()=>{});},10),e=>e.code==='ANALYSIS_READ_TIMEOUT'&&e.status===undefined);
 assert.equal(signal.aborted,true);assert.equal(calls,1);
 const value={ok:true};assert.equal(await withAnalysisReadDeadline(async()=>value),value);
 const error=Object.assign(Error('403'),{status:403});await assert.rejects(withAnalysisReadDeadline(async()=>{throw error;}),e=>e===error);
});
test('read detection executes five finite queries sequentially with original frozen identity and records only real metadata',async()=>{
 const calls=[],log=createDiagnosticLog();let inFlight=0;
 await probeAnalysisReads(async(path,body)=>{assert.equal(inFlight++,0);calls.push({path,body});await Promise.resolve();inFlight--;return recordApiResponse({privatePayload:'DO-NOT-LOG'},{httpStatus:200,traceId:'TRACE-'+calls.length,serverDurationMs:3});},analysis,e=>log.add(e));
 assert.equal(calls.length,5);assert.ok(calls.every(c=>c.path==='/workbooks/schedule-analysis/source'&&c.body.id===analysis.id&&c.body.identity===analysis.identity));
 assert.deepEqual(calls.map(c=>c.body.source),['manifest','view','view','view','batch']);assert.deepEqual(calls.slice(1,4).map(c=>c.body.view),['E1','E2','E3']);
 assert.equal(log.getContext().probe_batch.kind,'success');assert.equal(log.getContext().probe_batch.httpStatus,200);assert.equal(log.getContext().probe_batch.serverDurationMs,3);assert.ok(!JSON.stringify(log.getSnapshot()).includes('DO-NOT-LOG'));
});
test('detection stops on the exact failing source, preserves unknown HTTP and stops if the selected analysis changes',async()=>{
 let calls=0;const log=createDiagnosticLog(),error=Object.assign(Error('source timed out'),{code:'ANALYSIS_READ_TIMEOUT'});
 await assert.rejects(probeAnalysisReads(async()=>{if(++calls===2)throw error;return {};},analysis,e=>log.add(e)),e=>e===error);
 assert.equal(calls,2);assert.equal(log.getContext().probe_E1.code,'ANALYSIS_READ_TIMEOUT');assert.equal(log.getContext().probe_E1.httpStatus,undefined);assert.equal(log.getContext().probe_E2,undefined);
 await assert.rejects(probeAnalysisReads(()=>assert.fail('stale request must not start'),analysis,()=>{},()=>false),e=>e.code==='navigated');
});
test('last platform/source reads and probes survive journal eviction without claiming a transport acknowledgement',()=>{
 const log=createDiagnosticLog(1);log.add({event:'page.operation',operationId:'schedule-analysis.read',kind:'success',requestId:'PLATFORM',durationMs:42});log.add({event:'analysis.api',operationId:'/workbooks/schedule-analysis/source',kind:'success',traceId:'API',durationMs:40,serverDurationMs:22});log.add({event:'diagnostics.read.probe',probeName:'E1',kind:'success',httpStatus:200,durationMs:40,serverDurationMs:22});
 for(let i=0;i<10;i++)log.add({event:'other'});
 const ctx=log.getContext();assert.equal(ctx.lastRead.requestId,'PLATFORM');assert.equal(ctx.lastSourceRead.traceId,'API');assert.equal(ctx.probe_E1.serverDurationMs,22);assert.equal(ctx.lastRead.httpStatus,undefined);
});

test('a new probe run clears old successes so a later failure cannot imply untested stages passed',()=>{
 const log=createDiagnosticLog();log.add({event:'diagnostics.read.probe',probeName:'E3',kind:'success',httpStatus:200});assert.ok(log.getContext().probe_E3);
 log.add({event:'diagnostics.read.probe.begin',kind:'start'});log.add({event:'diagnostics.read.probe',probeName:'E1',kind:'error',code:'ANALYSIS_READ_TIMEOUT'});
 assert.equal(log.getContext().probe_E3,undefined);assert.equal(log.getContext().probe_E1.kind,'error');
});
