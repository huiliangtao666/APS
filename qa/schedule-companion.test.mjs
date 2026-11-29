import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {scheduleAnalysisOperations} from '../src/lib/schedule-analysis-companion.mjs';
import {scheduleAnalysisPrompt} from '../src/lib/schedule-analysis-request.mjs';
const active={id:'A',identity:{fingerprint:'F'},revision:2};
test('page operations match declaration and reuse same authenticated read/result APIs, only saving analysis',async()=>{
 const calls=[],saved=[];const api=async(path,body)=>{calls.push({path,body});return {analysis:active,data:{records:[{id:'D1'}],nextOffset:1}};};const ops=scheduleAnalysisOperations(api,()=>active,x=>saved.push(x));const declared=JSON.parse(fs.readFileSync(new URL('../praetor-companion.json',import.meta.url))).operations;assert.deepEqual(declared.filter(o=>o.execution==='page').map(o=>o.id).sort(),Object.keys(ops).sort());assert.equal(declared.find(o=>o.id==='schedule-analysis.result').confirmation,'required');
 const read=await ops['schedule-analysis.read']({...active,source:'manifest'});assert.equal(JSON.parse(read.json).data.nextOffset,1);await ops['schedule-analysis.result']({...active,action:'start',producer:'APS-Test2'});assert.deepEqual(calls.map(c=>c.path),['/workbooks/schedule-analysis/source','/workbooks/schedule-analysis/result']);assert.deepEqual(saved,[active]);
});
test('navigated requests and API authorization failures do not produce results',async()=>{
 let calls=0;const ops=scheduleAnalysisOperations(async()=>{calls++;throw Error('403 forbidden');},()=>active,()=>assert.fail('no result on refusal'));await assert.rejects(ops['schedule-analysis.read']({...active,id:'OLD'}),/已切换/);await assert.rejects(ops['schedule-analysis.result']({...active,identity:{fingerprint:'OTHER'}}),/已切换/);assert.equal(calls,0);await assert.rejects(ops['schedule-analysis.read'](active),/403/);assert.equal(calls,1);
});
test('companion prompt uses declared operations and preserves full coverage and business-data boundaries',()=>{
 const prompt=scheduleAnalysisPrompt({...active,note:'重点检查'} ,true);for(const text of ['windowIndex','nextWindowIndex','nextOffset','顺序读取','只读取数超时','schedule-analysis.read','schedule-analysis.result','全部需求覆盖','不修改计划','未覆盖','不调用其他工作区'])assert.ok(prompt.includes(text),text);assert.ok(!prompt.includes('app-bridge命令'));assert.ok(!prompt.includes('操作约定：apps/'));assert.ok(scheduleAnalysisPrompt(active).includes('app-bridge命令 scheduleAnalysis.read'));
});

test('read contract exposes date segments and a bounded read timeout while writes still require confirmation',()=>{
 const ops=JSON.parse(fs.readFileSync(new URL('../praetor-companion.json',import.meta.url))).operations;
 const read=ops.find(o=>o.id==='schedule-analysis.read'),write=ops.find(o=>o.id==='schedule-analysis.result');
 assert.equal(read.input.properties.windowIndex.type,'integer');assert.equal(read.input.properties.windowIndex.minimum,0);
 assert.equal(read.risk,'read');assert.equal(read.confirmation,'none');assert.equal(read.idempotent,true);assert.equal(read.timeoutMs,10000);
 assert.equal(write.risk,'write');assert.equal(write.confirmation,'required');
});

test('confirmation recovery reads authoritative status first and does not instruct a duplicate start for an accepted run',()=>{
 const prompt=scheduleAnalysisPrompt({...active,status:'running',startedAt:'2026-11-10T10:40:02Z',received:0,expected:16,note:'继续'},true,true);
 assert.ok(prompt.indexOf('应用助手操作 schedule-analysis.read')<prompt.indexOf('应用助手操作 schedule-analysis.result'));
 for(const text of ['用户明确要求接续同一分析请求','仅当服务器状态为pending','不要重复调用start','确认卡报错不代表操作未执行','received','startedAt','failed或superseded'])assert.ok(prompt.includes(text),text);
 assert.ok(!prompt.includes('app-bridge命令'));
});

test('continuation refreshes the same accepted request using a GET only and keeps saved progress intact',async()=>{
 const {readScheduleAnalysisContinuation}=await import('../src/lib/schedule-analysis-request.mjs');
 const record={...active,status:'running',startedAt:'2026-11-10T10:40:02Z',received:4,expected:16},response={identity:active.identity,latest:record},before=JSON.stringify(response),calls=[];
 const result=await readScheduleAnalysisContinuation(async(...args)=>{calls.push(args);return response;},active.identity,active.id);
 assert.equal(result.latest,record);assert.equal(calls.length,1);assert.equal(calls[0].length,1);
 const path=calls[0][0];assert.ok(path.startsWith('/workbooks/schedule-analysis?identity='));assert.deepEqual(JSON.parse(decodeURIComponent(path.split('=')[1])),active.identity);
 assert.equal(JSON.stringify(response),before);
});

test('continuation refuses another request, stale identity, missing ACK, completed and ended analyses',async()=>{
 const {readScheduleAnalysisContinuation}=await import('../src/lib/schedule-analysis-request.mjs');
 const record={...active,status:'running',startedAt:'2026-11-10T10:40:02Z'};
 for(const latest of [{...record,id:'NEW'},{...record,identity:{fingerprint:'OTHER'}},{...record,status:'pending'},{...record,startedAt:undefined},{...record,status:'completed'},{...record,status:'failed'},{...record,status:'superseded'},null]){
  await assert.rejects(readScheduleAnalysisContinuation(async()=>({identity:active.identity,latest}),active.identity,active.id),/切换|已完成|尚未接收或已结束/);
 }
 await assert.rejects(readScheduleAnalysisContinuation(async()=>({identity:{fingerprint:'OTHER'},latest:record}),active.identity,active.id),/切换/);
 await assert.rejects(readScheduleAnalysisContinuation(async()=>{throw Error('403 forbidden');},active.identity,active.id),/403 forbidden/);
});

test('explicit pending-confirmation recovery verifies the same request with a GET and does not create or start an analysis',async()=>{
 const {readScheduleAnalysisContinuation}=await import('../src/lib/schedule-analysis-request.mjs');
 const calls=[],record={...active,status:'pending',received:0,expected:16};
 const response={identity:active.identity,latest:record};
 const result=await readScheduleAnalysisContinuation(async(...args)=>{calls.push(args);return response;},active.identity,active.id,true);
 assert.equal(result.latest,record);assert.equal(calls.length,1);assert.equal(calls[0].length,1);assert.equal(result.latest.status,'pending');
 await assert.rejects(readScheduleAnalysisContinuation(async()=>({...response,latest:{...record,id:'OTHER'}}),active.identity,active.id,true),/已切换/);
 await assert.rejects(readScheduleAnalysisContinuation(async()=>({...response,latest:{...record,status:'superseded'}}),active.identity,active.id,true),/已结束/);
 assert.match(scheduleAnalysisPrompt({...record,note:'合成测试'},true),/不要重试旧确认卡/);
});
