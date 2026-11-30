import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {resolveAppId,assistantFailure,AssistantSignIn} from './AssistantPanel';
import {isCompanionSignIn,sessionRecoverySlot,canAutomaticallyRecover} from './session-recovery';

test('assistant config returns the published id and preserves same-origin credentials',async t=>{
 t.mock.method(globalThis,'fetch',async(url:string,options:RequestInit)=>{
  assert.equal(url,'/api/assistant');assert.equal(options.credentials,'same-origin');assert.equal(options.cache,'no-store');
  return new Response(JSON.stringify({appId:'SYN-ASSISTANT'}));
 });
 assert.equal(await resolveAppId('/api/assistant'),'SYN-ASSISTANT');
});

test('only an explicit missing assistant id is classified as unpublished',async t=>{
 t.mock.method(globalThis,'fetch',async()=>new Response(JSON.stringify({appId:null})));
 assert.equal(await resolveAppId('/api/assistant'),null);
});

test('HTTP, network and invalid config errors stay connection failures and can be retried',async t=>{
 const replies=[new Response('{"error":"unsupported_action"}',{status:404}),new Response('{}'),new Response('<html>')];
 t.mock.method(globalThis,'fetch',async()=>{const response=replies.shift();if(response)return response;throw Error('NETWORK_FAILED');});
 await assert.rejects(resolveAppId('/api/assistant'),/ASSISTANT_CONFIG_HTTP_404/);
 await assert.rejects(resolveAppId('/api/assistant'),/ASSISTANT_CONFIG_INVALID/);
 await assert.rejects(resolveAppId('/api/assistant'),SyntaxError);
 await assert.rejects(resolveAppId('/api/assistant'),/NETWORK_FAILED/);
});

test('only explicit authentication or access refusals produce sign-in states',()=>{
 assert.deepEqual(assistantFailure('AUTH_REQUIRED'),{kind:'auth-required',code:'AUTH_REQUIRED'});
 for(const code of ['FORBIDDEN','COMPANION_UNAVAILABLE','ENTRY_UNSUPPORTED','SSO_UNSUPPORTED'])assert.equal(assistantFailure(code).kind,'auth-required');
 for(const code of ['TICKET_UNAVAILABLE','NETWORK_ERROR','TIMEOUT','TOKEN_UNAVAILABLE','SESSION_RENEW_FAILED'])assert.deepEqual(assistantFailure(code),{kind:'error',code});
});

test('sign-in opens the official round trip in a new browsing context and retains a reconnect action',()=>{
 const href='/praetor-app/18420/_praetor/login?return=%2Fpraetor-app%2F18420%2F';
 const html=renderToStaticMarkup(<AssistantSignIn href={href} label="在新窗口登录" retryLabel="重试连接" onRetry={()=>{}}/>);
 assert.ok(html.includes(`href="${href}"`));assert.ok(html.includes('target="_blank"'));assert.ok(html.includes('rel="noopener noreferrer"'));
 assert.ok(html.includes('type="button"'));assert.ok(html.includes('重试连接'));
});

test('automatic recovery is bounded and permits another attempt after the recovery window',()=>{
 const first=sessionRecoverySlot([],1000);assert.equal(first.delay,1000);
 const second=sessionRecoverySlot(first.attempts,5000);assert.equal(second.delay,3000);
 const third=sessionRecoverySlot(second.attempts,10000);assert.equal(third.delay,null);
 assert.equal(sessionRecoverySlot(third.attempts,65000).delay,1000);
});

test('navigation guard recognizes platform sign-in without treating chat or another origin as sign-in',()=>{
 const chat='https://platform.example/praetor/copilot-chat?instanceId=SYN';
 for(const page of ['login?next=%2Fcopilot-chat','sso-expired','portal-sso?auto=1'])assert.equal(isCompanionSignIn('https://platform.example/praetor/'+page,chat),true);
 for(const page of [chat,'https://different.example/praetor/login','https://platform.example/praetor/copilot-chat?next=/login','about:blank','invalid'])assert.equal(isCompanionSignIn(page,chat),false);
});

test('config diagnostics report HTTP and safe runtime fields without retaining ticket or other response data',async t=>{
 const events:any[]=[];
 t.mock.method(globalThis,'fetch',async()=>new Response(JSON.stringify({appId:'SYN',mode:'prod',ticket:'SECRET',diagnostics:{deploymentGeneration:122,appInstanceId:'lai_SYN',serverTime:'2026-11-10T10:40:00Z',token:'SECRET'}})));
 assert.equal(await resolveAppId('/api/assistant',undefined,e=>events.push(e)),'SYN');assert.equal(events[0].httpStatus,200);assert.equal(events[1].deploymentGeneration,122);assert.ok(!JSON.stringify(events).includes('SECRET'));
 assert.equal(await resolveAppId('/api/assistant',undefined,()=>{throw Error('observer');}),'SYN');
});

test('an established chat or submitted prompt requires an explicit recovery; an approval connection is never silently replaced',()=>{
 assert.equal(canAutomaticallyRecover(false,false),true);
 for(const [ready,sent] of [[true,false],[false,true],[true,true]])assert.equal(canAutomaticallyRecover(ready,sent),false);
});

test('HTTP quota error produces a dedicated state, preserving a plain429 as a connection error',()=>{
 const phase=assistantFailure('HTTP 429: '+JSON.stringify({error:'BUDGET_EXCEEDED',kind:'tokensPerDay',limit:5000000,resetAt:'2026-11-11T00:00:00Z'}));assert.equal(phase.kind,'quota');if(phase.kind==='quota')assert.equal(phase.quota.limit,5000000);
 assert.equal(assistantFailure('HTTP 429: too many requests').kind,'error');
});
