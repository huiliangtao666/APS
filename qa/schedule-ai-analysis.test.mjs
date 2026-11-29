import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {randomUUID} from 'node:crypto';
import express from 'express';
import {createScheduleAnalysisStore,readAnalysisSource,registerScheduleAnalysis} from '../server/schedule-ai-analysis.mjs';
import {materialIndicatorsFixture} from './material-indicators-fixture.mjs';
import {hash,rows} from '../server/workbook-model.mjs';
import {workbookQueryContext} from '../server/workbook-query-report-context.mjs';
import {scheduleAnalysisPrompt,confirmScheduleAnalysisHost,scheduleAnalysisProgress} from '../src/lib/schedule-analysis-request.mjs';
const row=id=>({demandId:id,headline:'未排：衔接等待超过上限',bottleneck:'已试候选等待超过上限，尚不能证明全局无解',evidence:'工序R：前序结束2、后序开始2.5，差0.5天=720分钟；0天对应240分钟',suggestion:'尝试延后前序或释放下游时段，再模拟排程',verification:'对比任务与WIP占用，验证实际工序衔接和原交期',confidence:'confirmed'});
function fixture(){const v=materialIndicatorsFixture(),d=v.input,r=v.run;r.inputHash=hash(d);Object.assign(r.result,{conditions:{...r.selection,interval:'[start,end)'},source:{datasetId:d.id,version:d.version,fileHash:d.fileHash,mappingHash:hash(d.mapping),parameterHash:hash(rows(d,'配置参数'))}});r.resultHash=hash(r.result);const ctx={read:()=>({runs:[r]}),snapshot:()=>d,dataset:()=>d,actorKey:()=> 'ANALYSIS-TEST'};return {ctx,v:workbookQueryContext(ctx,{datasetId:d.id,version:d.version,runId:r.id},'ANALYSIS-TEST')};}
function scope(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aps-ai-analysis-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;}
test('全量需求覆盖、逐批结果、重开、修订隔离、补充说明累计，原冻结数据不变',t=>{
 const dir=scope(t),{v}=fixture(),before=hash(v),store=createScheduleAnalysisStore(dir),id=randomUUID();
 const created=store.create(v,{id,note:'重点检查未排需求',actor:v.actor});assert.equal(created.expected,2);assert.equal(created.status,'pending');assert.equal(store.create(v,{id,note:'重点检查未排需求',actor:v.actor}).revision,1);
 const base={id,producer:'APS-Test2'};store.update(v,{...base,action:'append',rows:[row('D1')]});
 assert.throws(()=>store.update(v,{...base,action:'complete',rows:[],overview:'过早完成'}),/尚未覆盖全部/);assert.equal(store.load(id).rows.length,1);
 assert.throws(()=>store.update(v,{...base,action:'append',rows:[row('FOREIGN')]}),/不属于/);
 assert.throws(()=>store.update(v,{...base,producer:'APS-QA',action:'append',rows:[]}),/本工作区/);
 assert.throws(()=>store.update({...v,identity:{...v.identity,fingerprint:'WRONG'}},{...base,action:'append',rows:[]}),/不一致/);
 assert.throws(()=>store.update(v,{...base,action:'append',rows:[{...row('D1'),confidence:'guessed'}]}),/区分/);
 assert.throws(()=>store.update(v,{...base,action:'append',rows:[{...row('D1'),headline:'覆盖旧结论'}]}),/已存在/);
 store.update(v,{...base,action:'complete',rows:[row('D2')],overview:'两项需求均需核查衔接与条件供给。'});
 assert.equal(createScheduleAnalysisStore(dir).load(id).status,'completed');
 assert.equal(store.update(v,{...base,action:'complete',rows:[],overview:'两项需求均需核查衔接与条件供给。'}).status,'completed');
 const b=store.create(v,{id:randomUUID(),note:'补充检查并行资源',actor:v.actor});const c=store.create(v,{id:randomUUID(),note:'更正：优先核对冻结参数',actor:v.actor});
 assert.equal(store.load(b.id).status,'superseded');assert.throws(()=>store.update(v,{...base,id:b.id,action:'append',rows:[]}),/已结束或被新请求替代/);
 assert.deepEqual(store.load(c.id).notes,['重点检查未排需求','补充检查并行资源','更正：优先核对冻结参数']);
 store.update(v,{id:c.id,action:'fail',message:'工作区AI未能获取工装实际编号'});assert.equal(store.list(v.identity).find(r=>r.status==='completed').id,id);
 assert.equal(hash(v),before);assert.ok(!Object.hasOwn(created,'rows'));assert.ok(!Object.hasOwn(created,'demandIds'));
});
test('超过100项需求不能因页面分页丢失；全量结果可按批次完成',t=>{
 const {v}=fixture();v.run.result.demandResults=Array.from({length:132},(_,i)=>({id:'DE'+i}));
 const store=createScheduleAnalysisStore(scope(t)),r=store.create(v,{id:randomUUID(),note:'完整分析132项',actor:v.actor});assert.equal(r.expected,132);
 for(let i=0;i<132;i+=100)store.update(v,{id:r.id,producer:'APS-Test2',action:'append',rows:v.run.result.demandResults.slice(i,i+100).map(r=>row(r.id))});
 const done=store.update(v,{id:r.id,producer:'APS-Test2',action:'complete',rows:[],overview:'完整覆盖132项'});assert.equal(done.received,132);assert.equal(done.status,'completed');
 assert.equal(readAnalysisSource(v,{source:'manifest'}).demandIds.length,132);
});
test('冻结输入、所有视图与路径读取，不将未知/限制静默截断',()=>{
 const {v}=fixture(),before=hash(v);
 for(const view of ['E1','E2','E3','E4','E5','E6'])assert.equal(readAnalysisSource(v,{source:'view',view}).view,view);
 const keys=readAnalysisSource(v,{source:'input'});assert.ok(keys.keys.some(k=>k.key==='tables'));
 const stock=readAnalysisSource(v,{source:'input',path:['tables','期初库存'],offset:0,limit:2});assert.equal(stock.records.length,2);assert.equal(stock.nextOffset,2);assert.equal(stock.total,5);
 assert.throws(()=>readAnalysisSource(v,{source:'input',path:['__proto__']}),/路径无效/);assert.throws(()=>readAnalysisSource(v,{source:'input',limit:101}),/分页/);assert.equal(hash(v),before);
 const capacity=readAnalysisSource(v,{source:'capacity',path:['summary']});assert.ok(capacity.keys.some(k=>k.key==='total'));
 const prompt=scheduleAnalysisPrompt({id:'TEST',identity:v.identity,revision:1,note:'核查等待'});assert.match(prompt,/当前工作区 APS-Test2 直接/);assert.match(prompt,/全部需求覆盖/);assert.ok(!prompt.includes('agent call'));
});
test('真实HTTP：权限、冻结身份、回填、分页重开、失败和旧请求隔离',async t=>{
 const dir=scope(t),{ctx,v}=fixture();let editable=true;const permission=action=>(req,res,next)=>action==='calculate'&&!editable?res.status(403).json({error:'forbidden'}):next();
 const app=express();app.use(express.json());const router=express.Router();registerScheduleAnalysis(router,{...ctx,permission},dir);app.use('/workbooks',router);const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 const origin='http://127.0.0.1:'+server.address().port+'/workbooks';
 const req=async(route,body,status=200)=>{const r=await fetch(origin+route,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});const value=await r.json();assert.match(r.headers.get('x-aps-request-id')||'',/^[a-f0-9-]{36}$/);assert.equal(r.headers.get('cache-control'),'no-store');if(r.ok){assert.ok(r.headers.has('x-aps-elapsed-ms'));assert.ok(Number(r.headers.get('x-aps-elapsed-ms'))>=0);}assert.equal(r.status,status,JSON.stringify(value));return value;};
 const identity=v.identity,id=randomUUID(),base={identity,id};const pathQuery='?identity='+encodeURIComponent(JSON.stringify(identity));
 assert.equal((await req('/schedule-analysis'+pathQuery)).completed,null);editable=false;await req('/schedule-analysis',{...base,note:'测试权限'},403);editable=true;
 await req('/schedule-analysis',{...base,note:'分析全部需求'});const source=await req('/schedule-analysis/source',{...base,source:'manifest'});assert.deepEqual(source.instructions,['分析全部需求']);assert.deepEqual(source.data.demandIds,['D1','D2']);
 await req('/schedule-analysis/result',{...base,producer:'APS-Test2',action:'complete',rows:[row('D1')],overview:'不能完成'},409);
 await req('/schedule-analysis/result',{...base,producer:'APS-Test2',action:'complete',rows:[row('D1'),row('D2')],overview:'两个需求需处理衔接与条件供给。'});
 const index=await req('/schedule-analysis'+pathQuery),saved=await req('/schedule-analysis/'+id+pathQuery);assert.equal(index.completed.id,id);assert.equal(saved.rows.length,2);assert.equal(saved.executionRef,'analysis:'+id);
 await req('/schedule-analysis/'+id+'?identity='+encodeURIComponent(JSON.stringify({...identity,inputHash:'stale'})),undefined,409);
 await req('/schedule-analysis/source',{...base,source:'input',path:['not-there']},404);
});

test('消息通道未接通时拒绝发送；等待状态不会冒充AI已开工',async()=>{
 await assert.rejects(()=>confirmScheduleAnalysisHost({getViewer:async()=>null}),/尚未连接工作区消息通道/);
 let options;assert.equal((await confirmScheduleAnalysisHost({getViewer:async o=>{options=o;return {id:'viewer',name:'测试'};}})).id,'viewer');assert.equal(options.timeoutMs,3000);
 const now=Date.now(),a={status:'pending',createdAt:new Date(now).toISOString(),received:0,expected:6};
 assert.equal(scheduleAnalysisProgress(a,now),'等待工作区接收 · 0/6');assert.match(scheduleAnalysisProgress(a,now+61000),/未收到工作区接收确认/);
 const running={...a,status:'running',startedAt:a.createdAt};assert.equal(scheduleAnalysisProgress(running,now),'正在分析 · 0/6');assert.match(scheduleAnalysisProgress(running,now+301000),/暂未更新结果/);
});
test('显式接收确认、重复ACK以及执行中修订替代均保存准确状态',t=>{
 const {v}=fixture(),store=createScheduleAnalysisStore(scope(t)),r=store.create(v,{id:randomUUID(),note:'等候接收',actor:v.actor});
 const command={id:r.id,producer:'APS-Test2',action:'start'};const ack=store.update(v,command);assert.equal(ack.status,'running');assert.equal(ack.received,0);assert.equal(ack.alreadyStarted,false);assert.ok(ack.startedAt);assert.equal(store.update(v,command).alreadyStarted,true);
 store.create(v,{id:randomUUID(),note:'追加信息后重做',actor:v.actor});assert.equal(store.load(r.id).status,'superseded');assert.throws(()=>store.update(v,command),/已结束或被新请求替代/);
});

test('30-day analysis covers both date windows and every record page, including late-window demands and tasks',()=>{
 const {v}=fixture();v.run.selection={...v.run.selection,startDay:1,endDay:31};
 v.input.tables['班组资源']=[{'班组编号':'C','班组名称':'测试班组','每班可用人数':'5'}];
 rows(v.input,'每日需求').find(r=>r['需求编号']==='D1')['需求日']='30';
 v.run.result.tasks.push({...v.run.result.tasks[0],id:'LAST-DAY-TASK',start:30,end:31});
 const manifest=readAnalysisSource(v,{source:'manifest'});
 assert.deepEqual(manifest.viewWindows.map(w=>[w.fromDay,w.toDayExclusive]),[[1,29],[29,31]]);
 assert.deepEqual(manifest.demandIds,['D1','D2']);
 const collected={};
 for(const view of ['E1','E2','E3','E4','E5','E6']){
  let windowIndex=0;const all=[];
  while(windowIndex!==null){let offset=0,nextWindowIndex=null;do{
   const page=readAnalysisSource(v,{source:'view',view,windowIndex,offset,limit:1});
   assert.equal(page.windowIndex,windowIndex);assert.equal(page.windowCount,2);assert.ok(page.records.length<=1);
   all.push(...page.records);assert.ok(page.nextOffset===null||page.nextOffset>offset);
   nextWindowIndex=page.nextWindowIndex;offset=page.nextOffset;
  }while(offset!==null);windowIndex=nextWindowIndex;}
  collected[view]=all;
 }
 assert.deepEqual(collected.E2.map(r=>r.id).sort(),['D1','D2']);
 assert.ok(collected.E6.some(r=>r.id==='LAST-DAY-TASK'));
 assert.ok(collected.E4.some(r=>r.values.day===30));
 assert.throws(()=>readAnalysisSource(v,{source:'view',view:'E2',windowIndex:2}),/分段不存在/);
 assert.throws(()=>readAnalysisSource(v,{source:'view',view:'E2',windowIndex:-1}),/分页参数/);
});

test('date-window boundaries remain explicit without silently truncating unsupported runs',()=>{
 const {v}=fixture();
 for(const [from,to,count] of [[0,28,1],[1,30,2],[0,44,2],[43,44,1]]){
  v.run.selection={...v.run.selection,startDay:from,endDay:to};
  const windows=readAnalysisSource(v,{source:'manifest'}).viewWindows;assert.equal(windows.length,count);
  assert.equal(windows[0].fromDay,from);assert.equal(windows.at(-1).toDayExclusive,to);
  assert.ok(windows.every(w=>w.toDayExclusive-w.fromDay<=28));
 }
 v.run.selection.endDay=45;assert.throws(()=>readAnalysisSource(v,{source:'manifest'}),/未截断资料/);
});

test('analysis HTTP uses the projected saved-run reader while checking permission and frozen identity on every read',async t=>{
 const {ctx,v}=fixture();let reads=0,allowed=true;
 const state=ctx.read(),readAnalysis=()=>{reads++;return state;};
 const app=express();app.use(express.json());const router=express.Router();
 const store=registerScheduleAnalysis(router,{...ctx,read:()=>assert.fail('full preview state must not be loaded'),readAnalysis,permission:()=> (req,res,next)=>allowed?next():res.status(403).json({error:'forbidden'})},scope(t));
 const id=randomUUID();store.create(v,{id,note:'projected source test',actor:v.actor});
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>new Promise(r=>server.close(r)));
 app.use(router);
 // Router is mounted at root for this test.
 const call=body=>fetch('http://127.0.0.1:'+server.address().port+'/schedule-analysis/source',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 assert.equal((await call({id,identity:v.identity,source:'input'})).status,200);
 assert.equal((await call({id,identity:v.identity,source:'result'})).status,200);assert.equal(reads,2);
 allowed=false;assert.equal((await call({id,identity:v.identity,source:'input'})).status,403);assert.equal(reads,2);
 allowed=true;assert.equal((await call({id,identity:{...v.identity,inputHash:'stale'},source:'input'})).status,409);
 state.runs[0].deletedAt='2026-11-10';assert.equal((await call({id,identity:v.identity,source:'input'})).status,404);
});
