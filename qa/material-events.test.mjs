import test from 'node:test';import assert from 'node:assert/strict';
import {equipmentDomain} from '../server/workbook-equipment.mjs';import {hash} from '../server/workbook-model.mjs';import {materialIndicatorsFixture,materialRiskQuery as q} from './material-indicators-fixture.mjs';
const get=(v,id,query=q)=>equipmentDomain.query(v,query).records.find(r=>r.values.materialId===id),events=(v,id)=>get(v,id).timeline.events;
const card=(v,id,metric)=>{const page=equipmentDomain.query(v,q),r=page.records.find(r=>r.values.materialId===id);return equipmentDomain.detail(v,{query:q,queryFingerprint:page.queryFingerprint,id:r.id,table:'risk-card',node:{id:r.id,kind:'risk',resource:id},metric});};
function suggested(){const v=materialIndicatorsFixture();v.run.result.suggestions=[{id:'BUY',need:'WP1',materialId:'PK',quantity:500,netGap:334,unit:'个',orderDay:1,availableDay:9,needDay:3,relationId:'SUP-PK'}];v.input.tables['供应商与供货条件'].push({'供货关系编号':'SUP-PK','采购导期天数':'7','检验天数':'1'});return v;}
test('unconfirmed procurement has a dated initiation and quantity and a provisional arrival after the minimum cycle, never a multi-day interval',()=>{
 const v=suggested(),before=hash(v),es=events(v,'PK'),start=es.find(e=>e.key==='purchase-start:BUY');assert.equal(start.quantity,500);assert.equal(start.at,1440);assert.equal(start.unknownEnd,undefined);assert.equal(es.find(e=>e.key==='purchase-arrival:BUY').at,8*1440);assert.equal(es.find(e=>e.key==='purchase-arrival:BUY').provisional,true);assert.ok(es.every(e=>e.end===null));assert.equal(get(v,'PK').metrics.pending,10);assert.equal(hash(v),before);
 const c=card(v,'PK','replenishmentQty'),row=c.groups.find(g=>g.id==='purchase-milestones').records.find(r=>r.values.id==='BUY').values;assert.equal(row.order,'2026-11-01');assert.equal(row.arrival,'2026-11-08？');assert.ok(!('_indicators' in get(v,'PK')));
});
test('confirmed simulation creates one arrival from procurement lead, excludes inspection and never becomes actual inventory',()=>{
 const v=suggested();v.input.drafts=[{id:'DRAFT',suggestionId:'BUY',sourceRun:v.run.id,status:'adopted',materialId:'PK',unit:'个',quantity:500,orderDay:1,availableDay:9,expiryDay:40,relationId:'SUP-PK',need:'WP1'}];
 const es=events(v,'PK');assert.equal(es.filter(e=>e.key==='purchase-start:BUY').length,1);assert.equal(es.find(e=>e.key==='purchase-arrival:BUY').at,8*1440);assert.equal(get(v,'PK').metrics.confirmedInTransit,0);assert.equal(get(v,'PK').metrics.pending,10);
});
test('expected arrival uses actual confirmed transit arrival, not its later inspection release; feed allocations are not production',()=>{
 const v=materialIndicatorsFixture(),es=events(v,'RM');assert.equal(es.find(e=>e.key==='transit:T1').at,3*1440);assert.ok(es.find(e=>e.key==='transit:T1').label.includes('预计到货'));assert.ok(!es.some(e=>e.tone==='supply'));assert.ok(!es.some(e=>e.label==='供给分配'));
});
test('confirmed manufacturing shows start and final output once; failed WIP has a provisional minimum-cycle end and retains the original reference date',()=>{
 const v=materialIndicatorsFixture(),es=events(v,'FG');assert.equal(es.find(e=>e.key==='production-start:NEW').at,2*1440);assert.equal(es.find(e=>e.key==='production-start:NEW').quantity,30);assert.equal(es.find(e=>e.key==='production-end:NEW').at,4*1440);assert.equal(es.find(e=>e.key==='production-end:NEW').quantity,30);
 const wip=es.find(e=>e.key==='production-start:WP1');assert.equal(wip.quantity,10);assert.equal(wip.carry,true);assert.equal(wip.unknownEnd,undefined);assert.equal(es.find(e=>e.key==='production-end:WP1').at,7*1440);assert.equal(es.find(e=>e.key==='production-end:WP1').provisional,true);assert.equal(get(v,'FG').metrics.productionConfirmedUnstarted,30);assert.equal(get(v,'FG').metrics.inProduction,10);
 const rows=card(v,'FG','inProduction').groups[0].records.map(r=>r.values),w=rows.find(r=>r.id==='WP1');assert.equal(w.finish,'2026-11-07？');assert.equal(w.source,'期初在制');
});
test('unplanned manufactured demand uses a clearly provisional minimum-cycle finish, without becoming confirmed output',()=>{
 const v=materialIndicatorsFixture(),r=v.run.result.demandResults[0];r.unplannedQuantity=50;const es=events(v,'FG'),e=es.find(e=>e.key==='production-start:unplanned:'+r.id);assert.equal(e.quantity,50);assert.equal(e.unknownAt,undefined);assert.equal(e.unknownEnd,undefined);const end=es.find(e=>e.key==='production-end:unplanned:'+r.id);assert.equal(end.at,4*1440);assert.equal(end.provisional,true);
});
test('WIP runtime failures explain the component net shortage, rather than mislabelling the WIP output quantity as purchase quantity',()=>{
 const v=materialIndicatorsFixture(),risk=card(v,'FG','risk'),issue=risk.groups.find(g=>g.id==='issue-replenishment').records[0].values;assert.equal(issue.quantity,'10 千克');assert.ok(issue.assessment.includes('需采购 PK 10 个'));assert.ok(!issue.assessment.includes('334'));assert.ok(get(v,'FG').values.riskAdvice.includes('需采购 PK 10 个'));
});
test('a pure sequencing/resource failure does not imply procurement just because a marker exists',()=>{
 const v=materialIndicatorsFixture();v.run.result.findings.push({need:'OTHER',routeStepId:'R1',code:'MAX_WAIT',message:'工序衔接等待超限',evidence:{kind:'max-wait',predecessorEnd:2,candidateStart:3,timeUnit:'day'}});const risk=card(v,'FG','risk'),issue=risk.groups.find(g=>g.id==='issue-replenishment').records.find(r=>r.values.need==='OTHER').values;assert.ok(issue.assessment.includes('未记录明确物料缺口'));assert.ok(!events(v,'FG').some(e=>e.key==='purchase-start:issue:OTHER'));
});
test('explicit rejected material gaps remain numeric and deduplicate repeat candidates; an authoritative recalculation takes precedence',()=>{
 const v=materialIndicatorsFixture();v.run.result.findings.push(...[1,2].map(()=>({need:'X',code:'URGENT_REMAINING',evidence:{rejectedCandidate:{shortages:[{need:'X',materialId:'RM',quantity:77,unit:'千克',needDay:4}],findings:[]}}})));const es=events(v,'RM'),buy=es.find(e=>e.key==='purchase-start:issue:X');assert.equal(buy.quantity,77);assert.equal(buy.unknownEnd,undefined);assert.ok(card(v,'RM','replenishmentQty').groups.find(g=>g.id==='purchase-milestones').records.some(r=>r.values.id==='issue:X'&&r.values.quantity==='77 千克'&&r.values.arrival.endsWith('？')));assert.equal(es.filter(e=>e.key==='purchase-start:issue:X').length,1);assert.ok(!events(v,'PK').some(e=>e.quantity===334&&e.phase==='start'));
});
test('continuous bars also omit unconfirmed WIP completion dates and keep their balance unchanged',()=>{
 const v=materialIndicatorsFixture(),row=get(v,'FG',{...q,materialContinuous:true});assert.equal(row.continuous.days.find(d=>d.day===7).completion,0);assert.ok(row.continuous.notes.some(n=>n.includes('不计入已确认完工量')));
});

test('unconfirmed production remains visible in the default risk scope after existing WIP becomes feasible',()=>{
 const v=materialIndicatorsFixture();v.run.result.findings=[];v.run.result.tasks.push({id:'W-FINAL',productionId:'WP1',productId:'FG',routeStepId:'R2',orderId:'WP1',start:6,end:7,quantity:10});
 assert.ok(get(v,'FG',{...q,riskScope:'risk'}).timeline.events.some(e=>e.key.startsWith('production-start:unplanned:')));
 assert.ok(get(v,'FG').values.riskAdvice.includes('未排生产需求'));
});

test('a confirmed draft from an older run cannot confirm a new suggestion that reuses its short ID',()=>{
 const v=suggested();v.input.drafts=[{id:'OLD-DRAFT',suggestionId:'BUY',sourceRun:'OLDER-RUN',status:'adopted',materialId:'PK',unit:'个',quantity:500,orderDay:1,availableDay:9,expiryDay:40,relationId:'SUP-PK',need:'WP1'}];
 const es=events(v,'PK');assert.equal(es.find(e=>e.key==='purchase-start:BUY').unknownEnd,undefined);assert.equal(es.find(e=>e.key==='purchase-arrival:BUY').provisional,true);assert.equal(es.find(e=>e.key==='purchase-arrival:draft:OLD-DRAFT').quantity,500);
});

test('same-date procurement milestones preserve both record identities and quantities for start/finish pairing',()=>{
 const es=events(materialIndicatorsFixture(),'RM'),starts=es.filter(e=>e.key.startsWith('purchase-start:'));
 assert.ok(starts.length>=2);
 for(const start of starts){const finish=es.find(e=>e.key==='purchase-arrival:'+start.sourceId);assert.ok(finish,start.sourceId);assert.equal(finish.sourceId,start.sourceId);assert.equal(finish.quantity,start.quantity);}
});
