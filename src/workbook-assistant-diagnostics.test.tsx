import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {AssistantReplyStats,ScheduleAssistantDiagnostics} from './ScheduleAnalysis';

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
