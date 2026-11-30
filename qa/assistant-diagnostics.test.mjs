import test from 'node:test';import assert from 'node:assert/strict';
import {createDiagnosticLog,sanitizeDiagnostic,traceAnalysisApi,recordApiResponse,apiResponseMetadata} from '../src/lib/assistant-diagnostics.mjs';
import {scheduleAnalysisOperations} from '../src/lib/schedule-analysis-companion.mjs';
import {assistantConfig} from '../server/companion/operations.mjs';

test('diagnostics keep only safe metadata, redact credentials and exclude request/results',()=>{
 const safe=sanitizeDiagnostic({event:'SDK',httpStatus:403,requestId:'REQ-1',message:'request failed: Bearer SECRET',payload:{token:'SECRET'},prompt:'PRIVATE',headers:{cookie:'SECRET'},rows:['PRIVATE'],ticket:'SECRET',code:'TOKEN_UNAVAILABLE',durationMs:NaN});
 assert.equal(safe.httpStatus,403);assert.equal(safe.requestId,'REQ-1');assert.equal(safe.code,'TOKEN_UNAVAILABLE');assert.ok(!JSON.stringify(safe).includes('SECRET'));assert.ok(!JSON.stringify(safe).includes('PRIVATE'));assert.equal(safe.durationMs,undefined);
 for(const message of ['{"token":"DO-NOT-SHOW"}','Cookie: session=DO-NOT-SHOW','password="hello DO-NOT-SHOW"','eyJabc.eyJdef.abcdef','secret=DO-NOT-SHOW'])assert.ok(!JSON.stringify(sanitizeDiagnostic({message})).includes('DO-NOT-SHOW'));
 assert.equal(sanitizeDiagnostic({message:'https://example.test/login?ticket=DO-NOT-SHOW'}).message,'https://example.test/login');
 assert.deepEqual(sanitizeDiagnostic(null),{});assert.equal(sanitizeDiagnostic({message:'x'.repeat(1000)}).message.length,300);
});
test('bounded journal keeps runtime, connection, last error and snapshot independently of event eviction',()=>{
 const log=createDiagnosticLog(3);let notifications=0;const stop=log.subscribe(()=>notifications++);
 log.add({event:'assistant.runtime',mode:'prod',deploymentGeneration:122});log.add({event:'assistant.connected',status:'ready',pageConnectionId:'PC',threadId:'T'});log.add({event:'error',kind:'error',code:'SYN'});
 for(let i=0;i<30;i++)log.add({event:'read',kind:'success',durationMs:i});
 assert.equal(log.getSnapshot().length,3);assert.equal(log.getContext().runtime.deploymentGeneration,122);assert.equal(log.getContext().connection.threadId,'T');assert.equal(log.getContext().failure.code,'SYN');assert.equal(notifications,33);
 assert.throws(()=>log.getSnapshot().push({}));stop();log.add({event:'last'});assert.equal(notifications,33);
});
test('API traces preserve payload/result, actual HTTP status and trace id; errors retain original semantics',async()=>{
 const log=createDiagnosticLog(),body={id:'A',source:'input',identity:{fingerprint:'PRIVATE'},path:['tables']},result=Object.freeze({data:{keys:[]}});
 recordApiResponse(result,{httpStatus:200,traceId:'API-1',authorization:'SECRET'});const before=JSON.stringify(result);let captured;
 const api=traceAnalysisApi(async(...args)=>{captured=args;return result;},log);
 assert.equal(await api('/workbooks/schedule-analysis/source',body),result);assert.equal(captured[1],body);assert.equal(JSON.stringify(result),before);assert.deepEqual(apiResponseMetadata(result),{traceId:'API-1',httpStatus:200});
 const last=log.getSnapshot()[0];assert.equal(last.httpStatus,200);assert.equal(last.traceId,'API-1');assert.equal(last.source,'input');assert.ok(!JSON.stringify(log.getSnapshot()).includes('PRIVATE'));
 const error=Object.assign(Error('权限不足'),{status:403,traceId:'API-403',detail:{error:'forbidden',token:'SECRET'}});
 await assert.rejects(traceAnalysisApi(async()=>{throw error;},log)('/workbooks/schedule-analysis',body),e=>e===error);
 assert.equal(log.getContext().failure.httpStatus,403);assert.equal(log.getContext().failure.code,'forbidden');assert.equal(log.getContext().failure.traceId,'API-403');
});
test('SDK operation request id is separate from API trace and no operation is claimed before dispatch',async()=>{
 const active={id:'A',identity:{fingerprint:'F'}},log=createDiagnosticLog(),calls=[];
 const operations=scheduleAnalysisOperations(async(...args)=>{calls.push(args);return {data:{keys:[]}};},()=>active,()=>{},event=>log.add(event));
 assert.equal(log.getSnapshot().length,0);
 await operations['schedule-analysis.read']({...active,source:'input'},{requestId:'PLATFORM-1',contractVersion:1});
 assert.equal(log.getSnapshot()[0].requestId,'PLATFORM-1');assert.equal(log.getSnapshot()[0].contractVersion,1);assert.equal(log.getSnapshot()[0].traceId,undefined);assert.equal(calls.length,1);
 await assert.rejects(operations['schedule-analysis.read']({...active,id:'OLD'},{requestId:'PLATFORM-2'}),/切换/);assert.equal(calls.length,1);assert.equal(log.getContext().failure.code,'navigated');
 const safe=scheduleAnalysisOperations(async()=>({data:{keys:[]}}),()=>active,()=>{},()=>{throw Error('observer failed');});await safe['schedule-analysis.read']({...active,source:'input'});
});
test('server runtime configuration exposes an explicit allowlist and never issuer credentials',()=>{
 const config=assistantConfig({COMPANION_APP_ID:'assistant',PRAETOR_APP_MODE:'prod',PRAETOR_APP_DEPLOYMENT_GENERATION:'122',PRAETOR_APP_INSTANCE_ID:'lai_SYN',COMPANION_ISSUER_KEY:'SECRET',PRAETOR_TOKEN:'SECRET'});
 assert.equal(config.diagnostics.deploymentGeneration,122);assert.equal(config.diagnostics.appInstanceId,'lai_SYN');assert.ok(!JSON.stringify(config).includes('SECRET'));
 assert.equal(assistantConfig({PRAETOR_APP_INSTANCE_ID:'Bearer SECRET'}).diagnostics.appInstanceId,null);
});

test('UI phase is retained separately from SDK connection state during recovery',()=>{
 const log=createDiagnosticLog(2);log.add({event:'assistant.connected',status:'ready',threadId:'T'});log.add({event:'assistant.ui.phase',kind:'info',phase:'auth-required',code:'AUTH_REQUIRED'});log.add({event:'read',kind:'success'});
 assert.equal(log.getContext().connection.status,'ready');assert.equal(log.getContext().phase.phase,'auth-required');assert.equal(log.getContext().phase.code,'AUTH_REQUIRED');
});

test('last dispatched save request remains visible after later reads, without inventing confirmation status',()=>{
 const log=createDiagnosticLog(2);log.add({event:'page.operation',operationId:'schedule-analysis.result',kind:'success',requestId:'WRITE-REQ',analysisId:'A',action:'start'});
 for(let i=0;i<40;i++)log.add({event:'analysis.api',kind:'success',source:'input'});
 assert.equal(log.getContext().lastWrite.requestId,'WRITE-REQ');assert.equal(log.getContext().lastWrite.action,'start');assert.equal(log.getContext().lastWrite.httpStatus,undefined);
});

test('connection changes and auth failures remain distinct and pinned after later ready events and event eviction',()=>{
 const log=createDiagnosticLog(2);
 log.add({event:'assistant.connected',pageConnectionId:'pc-old',threadId:'thread-SYN',status:'ready'});
 log.add({event:'assistant.recovery',kind:'error',code:'FRAME_AUTH_REDIRECT',pageConnectionId:'pc-old'});
 log.add({event:'assistant.connected',pageConnectionId:'pc-new',threadId:'thread-SYN',status:'ready'});
 for(let n=0;n<4;n++)log.add({event:'analysis.api',kind:'success'});
 const ctx=log.getContext();assert.equal(ctx.connection.pageConnectionId,'pc-new');assert.equal(ctx.connectionChange.previousPageConnectionId,'pc-old');assert.equal(ctx.connectionChange.pageConnectionId,'pc-new');assert.equal(ctx.authFailure.code,'FRAME_AUTH_REDIRECT');
});
