import test from 'node:test';import assert from 'node:assert/strict';
import {equipmentDomain} from '../server/workbook-equipment.mjs';import {hash} from '../server/workbook-model.mjs';import {materialIndicatorsFixture,materialRiskQuery as q} from './material-indicators-fixture.mjs';
const get=(v,id,query=q)=>equipmentDomain.query(v,query).records.find(r=>r.values.materialId===id);
const card=(v,id,metric,extra={})=>{const page=equipmentDomain.query(v,q),r=get(v,id);return equipmentDomain.detail(v,{query:q,queryFingerprint:page.queryFingerprint,id:r.id,table:'risk-card',node:{id:r.id,kind:'risk',resource:id},metric,...extra});};
test('six business columns include stock in all states, confirmed transit and its arrival interval',()=>{
 const v=materialIndicatorsFixture(),before=hash(v),page=equipmentDomain.query(v,q),r=get(v,'RM');assert.deepEqual(page.columns.map(c=>c.label),['物料编号/名称','需求数量','期初库存','待补货/在途','待生产/生产中','净补货','风险与建议']);assert.deepEqual([r.metrics.stock,r.metrics.available],[200,80]);assert.equal(r.values.stock,'80 千克 / 200 千克');assert.equal(r.metrics.confirmedInTransit,60);assert.equal(r.values.transit,'999 千克 / 60 千克');assert.ok(!('_indicators' in r));assert.equal(hash(v),before);
});
test('pending nets time-qualified supply once, excludes unconfirmed plans and preserves other demands reservations',()=>{
 const v=materialIndicatorsFixture(),r=get(v,'RM');assert.equal(r.metrics.pending,10);assert.equal(r.values.transit,'999 千克 / 60 千克');const c=card(v,'RM','pending'),needs=c.groups.find(g=>g.id==='needs').records;assert.deepEqual(needs.map(r=>r.values.pending),['0 千克','10 千克']);assert.ok(c.steps.some(s=>s.description.includes('未确认补料')));assert.ok(r.values.riskAdvice.includes('优先协调采购提前到货'));
 const restricted={...q,filters:{orderId:{mode:'VALUES',values:['D2']}}};assert.equal(get(v,'RM',restricted).metrics.pending,10,'filter must not free D1 stock');
});
test('explicit remaining WIP BOM is netted again; a failed historical 334 gap is not ordered again',()=>{
 const v=materialIndicatorsFixture(),r=get(v,'PK');assert.equal(r.metrics.gap,334);assert.equal(r.metrics.pending,10,'20 remaining package units less 10 usable');const c=card(v,'PK','pending');assert.equal(c.groups.find(g=>g.id==='needs').records[0].values.quantity,'20 个');assert.equal(c.groups.find(g=>g.id==='needs').records[0].values.extra,'10 个');assert.ok(card(v,'PK','risk').summary.includes('续作'));assert.ok(r.values.riskAdvice.includes('建议：'));
});
test('manufacturing splits confirmed unstarted and actual WIP; missing QC is not reported as zero',()=>{
 const v=materialIndicatorsFixture(),r=get(v,'FG');assert.equal(r.metrics.productionConfirmedUnstarted,30);assert.equal(r.metrics.inProduction,10);assert.equal(r.metrics.produced,null);assert.equal(r.metrics.awaitingProduction,null,'finished batch without QC leaves uncovered net need unknown');const c=card(v,'FG','production');assert.equal(c.groups[0].total,1);assert.ok(c.summary.includes('已确认未开工30 千克'));
 v.run.result.findings=[];v.run.result.tasks.push({id:'W-FINAL',productionId:'WP1',productId:'FG',routeStepId:'R2',orderId:'WP1',start:6,end:7,quantity:10,machine:'E',crew:'C',tools:[]});assert.equal(get(v,'FG').metrics.productionConfirmedUnstarted,30);assert.equal(get(v,'FG').metrics.inProduction,10,'same WIP and continuation must not double count');
});
test('partially started batch splits its unstarted remainder from unfinished output, without inferring a finish date',()=>{
 const v=materialIndicatorsFixture();v.input.urgentOrder={baseGroups:[{id:'STARTED',quantity:50}]};v.run.result.tasks.push({id:'S-PREFIX',productionId:'STARTED',productId:'FG',routeStepId:'R1',orderId:'D2',start:1,end:2,quantity:20,executionPrefix:true,executionStatus:'completed',machine:'E',crew:'C',tools:[]});const r=get(v,'FG');assert.equal(r.metrics.productionConfirmedUnstarted,60);assert.equal(r.metrics.inProduction,30);assert.equal(r.metrics.productionFrom,null);const f=card(v,'FG','inProduction').groups[0].records.find(r=>r.values.id==='STARTED');assert.equal(f.values.progress,'20 千克');assert.equal(f.values.unstarted,'30 千克');assert.equal(f.values.finish,'-？');
});
test('metric cards isolate relevant details and expose conclusion, calculations and frozen sources',()=>{
 const v=materialIndicatorsFixture();for(const metric of ['demand','replenishmentQty','stockTotal','stockAvailable','transit','pending','production','risk','overview']){const c=card(v,'RM',metric);assert.equal(c.metric,metric);assert.ok(c.summary);assert.ok(c.steps.length>=3);assert.ok(c.sourceNote.includes('冻结'));for(const g of c.groups)assert.equal(new Set(g.records.map(r=>r.id)).size,g.records.length,'multiple supplies for a consumer need unique row identities');}
 assert.deepEqual(card(v,'RM','stockTotal').groups.map(g=>g.id),['inventory']);assert.deepEqual(card(v,'RM','transit').groups.map(g=>g.id),['transit','excluded-transit']);assert.deepEqual(card(v,'FG','production').groups.map(g=>g.id),['production','production-net']);assert.ok(!card(v,'RM','stockTotal').replenishmentPlanIds.length);assert.throws(()=>card(v,'RM','invented'),/INVALID_MATERIAL_METRIC/);
});
test('missing units/date/quantity are not converted to zero or a misleading date range',()=>{
 const v=materialIndicatorsFixture();delete v.input.tables['既有采购在途'][1]['约定到货日'];assert.equal(get(v,'RM').values.transit,'999 千克 / 60 千克');assert.equal(get(v,'RM').metrics.pending,null,'missing confirmed supply timing makes net coverage uncertain');
 const other=materialIndicatorsFixture();other.input.tables['期初库存'][0]['数量单位']='个';assert.equal(get(other,'RM').metrics.stock,null);assert.equal(get(other,'RM').metrics.available,null);
});
test('six-field export and identity rejection preserve the same grouped scope',()=>{
 const v=materialIndicatorsFixture(),page=equipmentDomain.query(v,q),lines=[...equipmentDomain.export(v,{...q,queryFingerprint:page.queryFingerprint})].map(JSON.parse);assert.equal(lines[0].columns.length,7);assert.equal(lines.find(r=>r.id===get(v,'RM').id).values.transit,'999 千克 / 60 千克');assert.ok(!lines[0].columns.includes('shelf'));assert.throws(()=>card(v,'RM','pending',{queryFingerprint:'changed'}),/QUERY_CHANGED/);assert.throws(()=>card(v,'RM','pending',{node:{id:get(v,'RM').id,kind:'risk',resource:'PK'}}),/NODE_NOT_IN_QUERY/);
});
