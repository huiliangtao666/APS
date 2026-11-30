import test from 'node:test';import assert from 'node:assert/strict';import {renderToStaticMarkup} from 'react-dom/server';
import {AssistantDiagnosticsContent} from './AssistantDiagnostics';import {createDiagnosticLog} from './lib/assistant-diagnostics.mjs';
import {AssistantReplyStats,ScheduleAssistantDiagnostics} from './ScheduleAnalysis';
test('screenshot panel distinguishes known runtime, saved analysis, operation ids, HTTP and unavailable platform details',()=>{
 const log=createDiagnosticLog();log.add({event:'assistant.runtime',mode:'prod',deploymentGeneration:122,appId:'SYN-ASSISTANT',appInstanceId:'lai_SYN',serverTime:'2026-11-10T10:40:00Z'});log.add({event:'assistant.connected',status:'ready',pageConnectionId:'SYN-PC',threadId:'SYN-THREAD'});log.add({event:'page.operation',kind:'error',operationId:'schedule-analysis.read',requestId:'PLATFORM-1',traceId:'API-1',httpStatus:422,code:'INVALID_DATE_WINDOW',message:'读取日期受限'});
 log.add({event:'page.operation',operationId:'schedule-analysis.result',kind:'success',requestId:'WRITE-REQ',action:'start'});
 const html=renderToStaticMarkup(<AssistantDiagnosticsContent log={log} identity={{version:10,runId:'RUN-1',inputHash:'I',resultHash:'H'}} analysis={{id:'ANALYSIS-1',revision:4,status:'running',received:0,expected:16,startedAt:'2026-11-10T10:40:02Z'}} busy={false} onRefresh={()=>{}} onMark={()=>{}}/>);
 for(const text of ['AD-20261110-5','ANALYSIS-1','0/16','122','SYN-PC','SYN-THREAD','PLATFORM-1','WRITE-REQ','API-1','422','INVALID_DATE_WINDOW','记录助手报错','内部 HTTP','未由 SDK 提供'])assert.ok(html.includes(text),text);
 assert.ok(!html.includes('确认已成功'));
});
test('unknown HTTP is not displayed as success and raw error credentials are hidden',()=>{
 const log=createDiagnosticLog();log.add({event:'user.confirmation.failure',kind:'error',code:'CONFIRMATION_CARD_REPORTED'});
 const html=renderToStaticMarkup(<AssistantDiagnosticsContent log={log} identity={{version:10}} analysis={null} error="Bearer DO-NOT-SHOW" busy={false} onRefresh={()=>{}} onMark={()=>{}}/>);
 assert.ok(!html.includes('DO-NOT-SHOW'));assert.ok(!html.includes('HTTP 200'));assert.ok(html.includes('尚无分析请求'));assert.ok(html.includes('CONFIRMATION_CARD_REPORTED'));
});

test('source-read detection shows measured server and page time while retaining unknown transport status',()=>{
 const log=createDiagnosticLog();log.add({event:'diagnostics.read.probe',probeName:'E1',kind:'success',httpStatus:200,durationMs:321,serverDurationMs:123,traceId:'TRACE-SYN'});log.add({event:'diagnostics.read.probe',probeName:'E2',kind:'error',code:'ANALYSIS_READ_TIMEOUT',durationMs:8000});
 const html=renderToStaticMarkup(<AssistantDiagnosticsContent log={log} identity={{version:10}} analysis={{id:'SYN'}} busy={false} onRefresh={()=>{}} onMark={()=>{}} onProbe={()=>{}}/>);
 for(const word of ['检测冻结资料读取','321','123','TRACE-SYN','8000','ANALYSIS_READ_TIMEOUT','未检测','未取得'])assert.ok(html.includes(word),word);
});
test('workbench diagnostics expose request and transport metadata without conversation content',()=>{
 const at='2026-11-28T15:35:35.744Z';
 const html=renderToStaticMarkup(<ScheduleAssistantDiagnostics identity={{version:3,runId:'RUN-SYN',datasetId:'DATASET-SYN',resultHash:'abcdef1234567890'}} pageLabel="排程结果 · 需求交付" historyCheck="passed" stream="已连接"
  connection={{available:true,code:'READY',message:'已配置',workspace:{id:'APS-Test2'},runtime:{mode:'prod',deploymentGeneration:150,appInstanceId:'lai_FIXTURE',serverTime:at}}}
  streamTiming={{openedAt:at,receivedAt:at,reconnects:2}}
  apiChecks={[{phase:'通道配置',at,httpStatus:200,durationMs:310,serverDurationMs:17,traceId:'APP-REQ'},
   {phase:'成员与历史',at,durationMs:210,code:'TypeError'}]}
  turn={{id:'TURN-404',mode:'consult',status:'failed',text:'PRIVATE QUESTION',code:'WORKSPACE_HTTP_404',createdAt:at,updatedAt:at,
   dispatchInfo:{at,durationMs:460},replyStats:{model:'vendor/model-synthetic',totalTokens:10,durationMs:1400,elapsedMs:2345},
   reply:{state:'answer',summary:'PRIVATE ANSWER',findings:[],recommendations:[]},imageFiles:['PRIVATE IMAGE']}}
  failure={{phase:'成员与历史',at,code:'praetor_identity',reason:'missing',httpStatus:401,traceId:'TRACE-401'}} onRefresh={()=>{}}/>);
 for(const word of ['正式应用 · 150','成员与历史','已通过','RUN-SYN','HTTP 404','TURN-404','HTTP 401','TRACE-401','尚未收到','WORKSPACE_HTTP_404',at,
  '排程结果 · 需求交付','DATASET-SYN','abcdef123456','Agent Inbox','续连 2 次','460 ms','vendor/model-synthetic','消耗 10 Token',
  '2345 ms','HTTP 200','APP-REQ','未收到 HTTP 响应','页面 310 ms','服务端 17 ms'])assert.ok(html.includes(word),word);
 assert.doesNotMatch(html,/PRIVATE QUESTION|PRIVATE ANSWER|PRIVATE IMAGE|abcdef1234567890/);
});
test('reply footer identifies measured duration, explicit zero credit, and elapsed time with waiting',()=>{
 const reported=renderToStaticMarkup(<AssistantReplyStats stats={{durationMs:75377,elapsedMs:102345,creditsUsed:0}}/>);
 assert.match(reported,/思考时间 75\.4 秒/);
 assert.match(reported,/消耗 0 Credit/);
 assert.doesNotMatch(reported,/总用时/);
 const missing=renderToStaticMarkup(<AssistantReplyStats stats={{elapsedMs:102345}}/>);
 assert.doesNotMatch(missing,/思考时间/);
 assert.match(missing,/总用时 102\.3 秒（含等待）/);
 assert.match(missing,/Credit 和 Token 均未上报/);
 assert.match(renderToStaticMarkup(<AssistantReplyStats stats={{totalTokens:5120}}/>),/消耗 5,120 Token/);
 assert.match(renderToStaticMarkup(<AssistantReplyStats stats={{inputTokens:1230,outputTokens:33}}/>),/输入 1,230 Token · 输出 33 Token/);
 assert.doesNotMatch(renderToStaticMarkup(<AssistantReplyStats stats={{totalTokens:5120,creditsUsed:0}}/>),/Token/);
});
