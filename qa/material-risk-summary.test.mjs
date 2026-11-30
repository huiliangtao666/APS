import test from 'node:test';
import assert from 'node:assert/strict';
import {equipmentDomain} from '../server/workbook-equipment.mjs';
import {materialRiskFixture,materialRiskQuery as q} from './material-risk-summary-fixture.mjs';
import {hash} from '../server/workbook-model.mjs';
const get=(v,id,query=q)=>equipmentDomain.query(v,query).records.find(r=>r.values.materialId===id);
const card=(v,id,extra={})=>{const page=equipmentDomain.query(v,q),r=page.records.find(r=>r.values.materialId===id);return equipmentDomain.detail(v,{query:q,queryFingerprint:page.queryFingerprint,id:r.id,table:'risk-card',node:{id:r.id,kind:'risk',resource:r.values.materialId||r.id},...extra});};
test('one row per material, seven concise columns; separate stock, net gap, transit and recommendations',()=>{
 const v=materialRiskFixture(),before=hash(v),page=equipmentDomain.query(v,q),r=get(v,'RM');
 assert.equal(page.total,5);assert.equal(new Set(page.records.map(r=>r.values.materialId)).size,5);
 assert.deepEqual(page.columns.map(c=>c.label),['物料编号/名称','需求数量','期初库存','待补货/在途','待生产/生产中','净补货','风险与建议']);
 assert.deepEqual([r.metrics.stock,r.metrics.available,r.metrics.expired,r.metrics.held],[135,95,10,20]);
 assert.deepEqual([r.metrics.allocated,r.metrics.gap,r.metrics.inTransit,r.metrics.suggested,r.metrics.simulated],[35,20,50,40,8]);
 assert.ok(r.values.reason.includes('采购预计可用晚于最早缺口需料日'));assert.ok(r.values.reason.includes('采购建议未采用，不抵扣缺口'));
 assert.equal(r.values.material,'RM\n原料肉');assert.ok(!('_members' in r));assert.equal(hash(v),before);
});
test('unit isolation, production unplanned and scheduling constraints never become raw material gaps',()=>{
 const v=materialRiskFixture(),pack=get(v,'PK'),fg=get(v,'FG'),sf=get(v,'SF');
 assert.equal(pack.metrics.gap,5);assert.equal(pack.values.unit,'个');assert.ok(pack.values.demandGap.includes('5 个'));
 assert.equal(fg.metrics.gap,0);assert.equal(fg.metrics.searchUnplanned,500);assert.ok(fg.values.reason.includes('不计作原料缺口'));
 assert.equal(sf.metrics.gap,0);assert.ok(sf.values.reason.includes('属于排程约束'));assert.equal(fg.values.related,'需求 2 笔\n在制 1 笔');
 assert.ok(!sf.values.demandGap.includes('720'));
});
test('quality/date missing fields and mismatching units remain unknown; expiry equality is unavailable',()=>{
 const v=materialRiskFixture();delete v.input.tables['期初库存'][0]['放行日'];let r=get(v,'RM');assert.equal(r.metrics.available,null);assert.ok(r.values.stock.startsWith('- / '));
 v.input.tables['期初库存'][0]['放行日']='0';v.input.tables['期初库存'][0]['数量单位']='个';r=get(v,'RM');assert.equal(r.metrics.stock,null);assert.equal(r.metrics.available,null);assert.ok(r.values.reason.includes('单位不一致'));
 const detail=card(v,'RM');assert.ok(detail.groups.find(g=>g.id==='inventory').records[0].values.quantity.includes('个'));
 const original=materialRiskFixture();assert.equal(get(original,'RM').metrics.expired,10,'day1 expiry equals day1 opening: not usable');
});
test('frozen minute release boundaries apply; events keep exact recorded minutes and four bounded lanes',()=>{
 const v=materialRiskFixture();v.input.productionContract='workbook-minute-v2';v.run.result.timeUnit='minute';v.input.tables['期初库存'][0]['放行日']='1';
 v.input.effectiveParameters={values:[{object:'CAL',field:'日粒度放行时点分钟',value:'480',from:0,to:44},{object:'CAL',field:'日粒度到货时点分钟',value:'480',from:0,to:44},{object:'GLOBAL',field:'批次到期日内失效分钟',value:'0',from:0,to:44}]};
 v.run.result.allocations[0].feedMinute=1927;
 const r=get(v,'RM');assert.equal(r.metrics.available,5);assert.ok(r.timeline.events.some(e=>e.label==='期初库存预计放行'&&e.at===1920));assert.ok(!r.timeline.events.some(e=>e.label==='供给分配')); assert.ok(r.timeline.events.every(e=>e.lane>=0&&e.lane<=3));
 const detail=card(v,'RM');assert.equal(detail.groups.find(g=>g.id==='inventory').records[0].values.ready,'2026-11-01 08:00');assert.ok(detail.groups.find(g=>g.id==='records').records.some(x=>x.values.at==='2026-11-01 08:07'));
 v.input.tables['期初库存'][0]['快照日']='';v.input.tables['期初库存'][0]['放行日']='0';assert.equal(get(v,'RM').metrics.available,95,'blank snapshot must not invent a special release boundary');
});
test('single page floating detail has an overview and supporting inventory, gaps, replenishments, suggestions and explicit relations',()=>{
 const v=materialRiskFixture(),before=hash(v),c=card(v,'RM');assert.equal(c.materialSummary,true);assert.ok(c.summary.includes('记录缺口20 千克'));assert.equal(c.analysis,undefined);
 assert.deepEqual(c.groups.map(g=>g.id),['inventory','records','replenishments','suggestions','demands']);
 const transit=c.groups.find(g=>g.id==='replenishments').records.find(r=>r.values.id==='PO1');assert.equal(transit.values.ready,'2026-11-07');
 assert.equal(c.groups.find(g=>g.id==='demands').total,2);assert.equal(hash(v),before);
 const page=equipmentDomain.query(v,q),r=get(v,'RM');assert.throws(()=>card(v,'RM',{node:{id:r.id,kind:'risk',resource:'PK'}}),/NODE_NOT_IN_QUERY/);assert.throws(()=>card(v,'RM',{section:'demands'}),/INVALID_DETAIL_SECTION/);
 assert.throws(()=>equipmentDomain.detail(v,{query:q,queryFingerprint:'wrong',id:r.id,table:'risk-card',node:{id:r.id,kind:'risk',resource:'RM'}}),/QUERY_CHANGED/);
});
test('risk/supply/material/demand filters, paging and exports use the same grouped scope',()=>{
 const v=materialRiskFixture(),page=equipmentDomain.query(v,q);
 assert.ok(!equipmentDomain.query(v,{...q,riskScope:'risk'}).records.some(r=>r.values.materialId==='HEALTHY'));
 assert.deepEqual(equipmentDomain.query(v,{...q,riskScope:'supply'}).records.map(r=>r.values.materialId),['RM']);
 const restricted={...q,filters:{orderId:{mode:'VALUES',values:['D1']}}};assert.ok(!equipmentDomain.query(v,restricted).records.some(r=>r.values.materialId==='HEALTHY'));assert.equal(get(v,'RM',restricted).metrics.gap,12);
 assert.equal(equipmentDomain.query(v,{...q,offset:1}).records.length,4);
 const exported=[...equipmentDomain.export(v,{...q,queryFingerprint:page.queryFingerprint})].map(s=>JSON.parse(s));assert.equal(exported.length,page.total+1);assert.deepEqual(exported[0].columns,page.columns.map(c=>c.key));assert.equal(exported.find(x=>x.id===get(v,'RM').id).values.riskAdvice,get(v,'RM').values.riskAdvice);
});
test('nested whole-candidate evidence is retained without double-counting a final shortage',()=>{
 const v=materialRiskFixture();v.run.result.findings.push({need:'D1',code:'URGENT_REMAINING',evidence:{rejectedCandidate:{shortages:[{need:'D1',materialId:'RM',quantity:77,unit:'千克',needDay:4}],findings:[]}}});
 const r=get(v,'RM');assert.equal(r.metrics.gap,20);assert.ok(r.values.reason.includes('整量候选'));
 v.run.result.shortages=v.run.result.shortages.filter(s=>s.materialId!=='RM');assert.equal(get(v,'RM').metrics.gap,null,'candidate-only gap is not a confirmed final net gap');
});
test('large material chains keep bounded summary payload and paginate complete supporting records',()=>{
 const v=materialRiskFixture();v.run.result.allocations.push(...Array.from({length:500},(_,i)=>({need:'D1',materialId:'RM',quantity:1,unit:'千克',feedMinute:1500+i,feedDay:1,supplyId:'inventory:L1',conditional:false})));
 const page=equipmentDomain.query(v,q),r=get(v,'RM');assert.ok(JSON.stringify(page).length<180000);assert.ok(r.timeline.events.length<200);
 let offset=0,count=0;do{const c=card(v,'RM',{offset});count+=c.groups.reduce((n,g)=>n+g.records.length,0);offset=c.nextOffset;}while(offset!==null);assert.ok(count>500);
});

test('empty summary exports retain seven headers and reject unknown columns',()=>{
 const v=materialRiskFixture(),empty={...q,q:'NO-MATCHING-MATERIAL'};const page=equipmentDomain.query(v,empty);assert.equal(page.total,0);const data=[...equipmentDomain.export(v,{...empty,queryFingerprint:page.queryFingerprint})].map(JSON.parse);assert.equal(data.length,1);assert.deepEqual(data[0].columns,page.columns.map(c=>c.key));assert.throws(()=>equipmentDomain.export(v,{...empty,columns:['invented']}),/INVALID_COLUMNS/);
});
