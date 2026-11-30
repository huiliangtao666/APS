import test from 'node:test';import assert from 'node:assert/strict';
import {assistantQuota,quotaIsActive,quotaDescription} from '../src/companion/assistant-quota.mjs';
import {createDiagnosticLog} from '../src/lib/assistant-diagnostics.mjs';
const body={error:'BUDGET_EXCEEDED',kind:'tokensPerDay',status:429,limit:5000000,resetAt:'2026-11-11T00:00:00.000Z',message:'private platform message'};
test('known quota errors normalize SDK HTTP text, structured responses and event payloads without retaining raw response',()=>{
 for(const input of [body,{detail:body},{payload:body},Error('HTTP 429: '+JSON.stringify(body)),{code:'HTTP 429: '+JSON.stringify(body)}]){
  const q=assistantQuota(input);assert.equal(q.code,'BUDGET_EXCEEDED');assert.equal(q.httpStatus,429);assert.equal(q.limit,5000000);assert.equal(q.resetAt,body.resetAt);assert.ok(!JSON.stringify(q).includes('private'));
 }
 for(const input of [Error('HTTP 429 rate limit'),{error:'forbidden',status:403},null,Error('TIMEOUT'),'HTTP 429: {broken}'])assert.equal(assistantQuota(input),null);
});
test('quota cutoff is explicit and no reset timestamp is invented',()=>{
 const q=assistantQuota(body);assert.equal(quotaIsActive(q,Date.parse(body.resetAt)-1),true);assert.equal(quotaIsActive(q,Date.parse(body.resetAt)),false);assert.equal(quotaIsActive(null),false);
 const unknown=assistantQuota({error:'BUDGET_EXCEEDED',limit:'SECRET',resetAt:'invalid'});assert.equal(unknown.httpStatus,undefined);assert.equal(unknown.resetAt,null);assert.equal(unknown.limit,null);assert.equal(quotaIsActive(unknown),true);assert.match(quotaDescription(unknown),/尚未提供/);
 assert.match(quotaDescription(q),/重新登录不能恢复额度/);
});
test('quota facts remain pinned after later authentication/error events and exclude credentials',()=>{
 const log=createDiagnosticLog(1);log.add({event:'assistant.quota',kind:'error',...assistantQuota(body),ticket:'SECRET'});log.add({event:'assistant.recovery',kind:'error',code:'FRAME_AUTH_REDIRECT'});
 const q=log.getContext().quota;assert.equal(q.code,'BUDGET_EXCEEDED');assert.equal(q.resetAt,body.resetAt);assert.equal(q.httpStatus,429);assert.ok(!JSON.stringify(q).includes('SECRET'));
});
