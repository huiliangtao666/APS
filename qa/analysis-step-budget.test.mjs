import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {randomUUID} from 'node:crypto';
import express from 'express';
import {createScheduleAnalysisStore,readAnalysisSource,registerScheduleAnalysis} from '../server/schedule-ai-analysis.mjs';
import {materialIndicatorsFixture} from './material-indicators-fixture.mjs';
import {hash,rows} from '../server/workbook-model.mjs';
import {workbookQueryContext} from '../server/workbook-query-report-context.mjs';
import {scheduleAnalysisPrompt,scheduleAnalysisProgress} from '../src/lib/schedule-analysis-request.mjs';
function fixture(){const v=materialIndicatorsFixture(),d=v.input,r=v.run;r.inputHash=hash(d);Object.assign(r.result,{conditions:{...r.selection,interval:'[start,end)'},source:{datasetId:d.id,version:d.version,fileHash:d.fileHash,mappingHash:hash(d.mapping),parameterHash:hash(rows(d,'配置参数'))}});r.resultHash=hash(r.result);const ctx={read:()=>({runs:[r]}),snapshot:()=>d,dataset:()=>d,actorKey:()=> 'STEP-TEST'};return {ctx,v:workbookQueryContext(ctx,{datasetId:d.id,version:d.version,runId:r.id},'STEP-TEST')};}
function scope(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aps-step-budget-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;}
const answer=demandId=>({demandId,headline:'合成测试',bottleneck:'待核查',evidence:'合成测试数据，不是实际分析',suggestion:'核查',verification:'未覆盖现场',confidence:'insufficient'});
test('read batches preserve individual paging, order and all windows, without mutating the source',()=>{
 const {v}=fixture(),before=hash(v),requests=[{source:'manifest'},{source:'input',path:['tables','期初库存'],limit:2},{source:'view',view:'E2',limit:1},{source:'result',path:['demandResults'],limit:1}];
 const batch=readAnalysisSource(v,{source:'batch',requests});assert.equal(batch.nextIndex,null);assert.equal(batch.items.length,4);
 for(const item of batch.items){assert.deepEqual(item.request,requests[item.index]);assert.deepEqual(item.data,readAnalysisSource(v,item.request));}
 assert.equal(batch.items[1].data.nextOffset,2);assert.equal(batch.items[3].data.nextOffset,1);
 assert.equal(hash(v),before);
});
test('byte-limited batch returns a prefix with exact nextIndex; no unread item is lost or silently marked read',()=>{
 const {v}=fixture();v.run.result.testData=['A'.repeat(100000),'B'.repeat(100000),'C'.repeat(100000)];
 const requests=[0,1,2].map(offset=>({source:'result',path:['testData'],offset,limit:1}));
 let offset=0;const all=[];
 do{const page=readAnalysisSource(v,{source:'batch',requests,offset});assert.equal(page.items.length,1);all.push(...page.items);offset=page.nextIndex;}while(offset!==null);
 assert.deepEqual(all.map(r=>r.index),[0,1,2]);assert.deepEqual(all.map(r=>r.data.records[0]),v.run.result.testData);
 v.run.result.testData=['Z'.repeat(180001)];assert.throws(()=>readAnalysisSource(v,{source:'batch',requests:[requests[0]]}),/减少该项limit/);
});
test('finite batch selectors reject nesting, arbitrary paths, foreign identity and expensive capacity queues',()=>{
 const {v}=fixture();
 for(const requests of [[],Array.from({length:9},()=>({source:'manifest'})),[{source:'batch'}],[{source:'input',path:['__proto__']}],[{source:'manifest',identity:v.identity}],[{source:'input',limit:101}],[{source:'view',view:'E99'}],[{source:'capacity',day:1},{source:'capacity',day:2}]])assert.throws(()=>readAnalysisSource(v,{source:'batch',requests}));
 assert.throws(()=>readAnalysisSource(v,{source:'batch',requests:[{source:'manifest'}],offset:1}),/起点不存在/);
 assert.equal(readAnalysisSource(v,{source:'batch',requests:[{source:'capacity',path:['summary']}]}).items.length,1);
});
test('checkpoint persists facts and exact next read, is idempotent and cannot overwrite newer progress or complete demands',t=>{
 const {v}=fixture(),before=hash(v),dir=scope(t),store=createScheduleAnalysisStore(dir),r=store.create(v,{id:randomUUID(),note:'合成核验',actor:v.actor});
 const first={id:r.id,producer:'APS-Test2',action:'checkpoint',checkpoint:{previousSequence:0,note:'D1资料已核对；D2未读。库存第0页为合成测试，后续仍需核查。',nextReads:[{source:'input',path:['tables','期初库存'],offset:2,limit:2}]}};
 const saved=store.update(v,first);assert.equal(saved.status,'running');assert.equal(saved.received,0);assert.equal(saved.checkpoint.sequence,1);assert.ok(saved.startedAt);
 assert.deepEqual(store.update(v,first),saved);assert.deepEqual(createScheduleAnalysisStore(dir).load(r.id).checkpoint,saved.checkpoint);
 assert.throws(()=>store.update(v,{id:r.id,producer:'APS-Test2',action:'complete',rows:[],overview:'错误宣称完成'}),/尚未覆盖全部需求/);
 const second=structuredClone(first);second.checkpoint.previousSequence=1;second.checkpoint.note='累计依据；继续核查剩余资料';store.update(v,second);
 assert.throws(()=>store.update(v,first),/不能覆盖新进度/);
 store.update(v,{id:r.id,producer:'APS-Test2',action:'append',rows:[answer('D1')]});assert.equal(store.load(r.id).rows.length,1);
 const done=store.update(v,{id:r.id,producer:'APS-Test2',action:'complete',rows:[answer('D2')],overview:'合成测试，完整覆盖但非业务结论'});assert.equal(done.received,2);assert.equal(done.checkpoint,null);
 assert.throws(()=>store.update(v,second),/已结束/);assert.equal(hash(v),before);
});
test('invalid checkpoint and superseded request cannot change persisted progress',t=>{
 const {v}=fixture(),store=createScheduleAnalysisStore(scope(t)),r=store.create(v,{id:randomUUID(),note:'旧请求',actor:v.actor}),base={id:r.id,producer:'APS-Test2',action:'checkpoint'};
 for(const checkpoint of [{previousSequence:0,note:'',nextReads:[]},{previousSequence:0,note:'a',nextReads:Array(13).fill({source:'manifest'})},{previousSequence:0,note:'a',nextReads:[{source:'input',url:'https://example.test'}]},{note:'a',nextReads:[]}])assert.throws(()=>store.update(v,{...base,checkpoint}));
 assert.equal(store.load(r.id).status,'pending');
 store.create(v,{id:randomUUID(),note:'新修订',actor:v.actor});assert.throws(()=>store.update(v,{...base,checkpoint:{previousSequence:0,note:'a',nextReads:[]}}),/已结束或被新请求替代/);
});
test('real HTTP: batch and resume manifest are read-only; checkpoint obeys permission and all frozen identity checks',async t=>{
 const {ctx,v}=fixture(),app=express(),router=express.Router();let editable=true;app.use(express.json());const store=registerScheduleAnalysis(router,{...ctx,permission:action=>(req,res,next)=>action==='calculate'&&!editable?res.status(403).json({error:'forbidden'}):next()},scope(t));app.use(router);
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>new Promise(r=>server.close(r)));
 const id=randomUUID(),base={id,identity:v.identity};store.create(v,{id,note:'HTTP测试',actor:v.actor});
 const call=async(route,body,status=200)=>{const r=await fetch('http://127.0.0.1:'+server.address().port+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const data=await r.json();assert.equal(r.status,status,JSON.stringify(data));assert.ok(r.headers.get('x-aps-request-id'));return data;};
 const write={...base,producer:'APS-Test2',action:'checkpoint',checkpoint:{previousSequence:0,note:'原始证据累计，未完成需求',nextReads:[{source:'view',view:'E2',offset:1,limit:1}]}};
 editable=false;await call('/schedule-analysis/result',write,403);const before=hash(store.load(id));
 const packet=await call('/schedule-analysis/source',{...base,source:'batch',requests:[{source:'manifest'},{source:'result',path:['demandResults'],limit:1}]});assert.equal(packet.data.items.length,2);assert.equal(hash(store.load(id)),before);
 editable=true;await call('/schedule-analysis/result',write);
 store.update(v,{id,producer:'APS-Test2',action:'append',rows:[answer('D1')]});
 const manifest=await call('/schedule-analysis/source',{...base,source:'manifest'});assert.equal(manifest.analysis.checkpoint.sequence,1);assert.deepEqual(manifest.savedDemandIds,['D1']);assert.deepEqual(manifest.remainingDemandIds,['D2']);assert.deepEqual(manifest.analysis.checkpoint.nextReads,write.checkpoint.nextReads);
 await call('/schedule-analysis/source',{...base,identity:{...v.identity,inputHash:'WRONG'},source:'batch',requests:[{source:'manifest'}]},409);
 ctx.read().runs[0].deletedAt='2026-11-10';await call('/schedule-analysis/source',{...base,source:'batch',requests:[{source:'manifest'}]},404);
});

test('bounded prompt leaves room for saves, resumes checkpoints, and a checkpoint is never counted as a completed demand',()=>{
 const prompt=scheduleAnalysisPrompt({id:'SYN',identity:{fingerprint:'SYN'},note:'合成测试'},true,true);
 for(const word of ['最多20步','最多12次','读取最多6次','action:"checkpoint"','previousSequence','savedDemandIds','remainingDemandIds','nextReads','source:"batch"','nextIndex','正常分段','继续当前分析'])assert.ok(prompt.includes(word),word);
 const a={status:'running',received:0,expected:16,checkpoint:{savedAt:'2026-11-10T11:00:00Z'},updatedAt:'2026-11-10T11:00:00Z'};assert.match(scheduleAnalysisProgress(a),/阶段进度已保存.*0\/16/);
});
