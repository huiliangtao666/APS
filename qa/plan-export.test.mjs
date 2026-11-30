import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {once} from 'node:events';
import {unzipSync,strFromU8} from 'fflate';
import {buildPlanExport,registerPlanExport} from '../server/workbook-plan-export.mjs';
import {planExportFixture} from './plan-export-fixture.mjs';

test('plan export preserves full seven-view source and styled Excel without changing the input or result',()=>{
 const f=planExportFixture(),before=JSON.stringify(f.value),out=buildPlanExport(f.value);
 assert.equal(JSON.stringify(f.value),before);assert.equal(out.contract,'aps-plan-export:v1');assert.equal(out.identity.runId,f.run.id);
 assert.deepEqual(out.views.map(v=>v.id),['E2','E1','E3','E4','E5','E6','E7']);
 assert.equal(out.views[0].windows[0].records.length,f.run.result.demandResults.length);assert.equal(out.views.find(v=>v.id==='E6').windows[0].records.length,f.run.result.tasks.length);
 const zip=unzipSync(Buffer.from(out.workbookBase64,'base64')),book=strFromU8(zip['xl/workbook.xml']);
 for(const view of out.views)assert.ok(book.includes(view.label),view.label);
 assert.ok(book.includes('activeTab="1"'));assert.ok(strFromU8(zip['xl/styles.xml']).includes('FF194E77'));
 assert.ok(strFromU8(zip['xl/worksheets/sheet2.xml']).includes('state="frozen"'));assert.ok(strFromU8(zip['xl/worksheets/sheet2.xml']).includes(f.run.result.demandResults[0].id));
 const taskView=out.views.find(v=>v.id==='E6'),start=taskView.windows[0].records[0].values.start;
 // Day-model chart coordinates are minutes from dayZero, even if inherited
 // input metadata also contains an unrelated legacy minuteOrigin.
 const expected=new Date(Date.parse(out.identity.dayZero+'T00:00:00Z')+start*60000).toISOString().slice(0,19).replace('T',' ');
 assert.ok(strFromU8(zip['xl/worksheets/sheet7.xml']).includes(expected));
});
test('full windows split at 28 days and retain later dates and records beyond the first 500',()=>{
 const f=planExportFixture();f.value.run.selection={...f.run.selection,endDay:44};
 const out=buildPlanExport(f.value);assert.equal(out.views[0].windows.length,2);assert.equal(out.range.toDateInclusive,'2026-12-13');assert.equal(out.views[0].windows[1].query.fromDate,'2026-11-29');
 const many=planExportFixture(),original=many.d.tables['每日需求'][0],outcome=many.run.result.demandResults[0];
 many.value.input.tables['每日需求']=Array.from({length:501},(_,i)=>({...original,'需求编号':'SYN-'+i}));many.value.run.result.demandResults=Array.from({length:501},(_,i)=>({...outcome,id:'SYN-'+i}));
 const exported=buildPlanExport(many.value);assert.equal(exported.views[0].windows[0].total,501);assert.equal(exported.views[0].windows[0].records.at(-1).id,'SYN-500');assert.ok(exported.views[0].windows[0].records.some(r=>r.id==='SYN-500'));
});
test('export endpoint enforces export permission and exact hashes, rejects removed/corrupt sources, and never writes state',async t=>{
 const f=planExportFixture(),app=express();const router=express.Router();registerPlanExport(router,{...f.ctx,permission:()=> (req,res,next)=>req.headers['x-deny']?res.sendStatus(403):next()});app.use(router);
 const server=app.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base='http://127.0.0.1:'+server.address().port+'/runs/'+f.run.id+'/plan-export',params=new URLSearchParams({inputHash:f.run.inputHash,resultHash:f.run.resultHash}),before=JSON.stringify(f.state);
 assert.equal((await fetch(base+'?'+params,{headers:{'x-deny':'1'}})).status,403);assert.equal((await fetch(base)).status,409);
 const good=await fetch(base+'?'+params);assert.equal(good.status,200);assert.equal((await good.json()).identity.runId,f.run.id);assert.equal(JSON.stringify(f.state),before);
 f.run.resultHash='changed';assert.equal((await fetch(base+'?'+params)).status,409);f.run.resultHash=params.get('resultHash');f.run.result.demandResults[0].quantity=99999;assert.equal((await fetch(base+'?'+params)).status,409);
 f.run.deletedAt='SYN';assert.equal((await fetch(base+'?'+params)).status,404);
});
