import test from 'node:test';import assert from 'node:assert/strict';
import {equipmentDomain} from '../server/workbook-equipment.mjs';
import {hash} from '../server/workbook-model.mjs';
import {materialIndicatorsFixture,materialRiskQuery as q} from './material-indicators-fixture.mjs';
import {netReplenishment} from '../server/workbook-net-replenishment.mjs';
import {purchaseBalance} from '../src/lib/material-status.mjs';
const row=(v,id)=>equipmentDomain.query(v,q).records.find(r=>r.values.materialId===id);
const card=(v,id,metric)=>{const p=equipmentDomain.query(v,q),r=p.records.find(r=>r.values.materialId===id);return equipmentDomain.detail(v,{query:q,queryFingerprint:p.queryFingerprint,id:r.id,table:'risk-card',metric,node:{id:r.id,kind:'risk',resource:id}});};
const supplier={物料编号:'RM',数量单位:'千克',供货关系编号:'S',采购优先级:'1',采购导期天数:'2',检验天数:'1',最小订货量:'500',订货倍数:'100'};
test('paired columns retain units, left/right semantics, and frozen input without mutation',()=>{
 const v=materialIndicatorsFixture(),before=hash(v),r=row(v,'RM');assert.equal(r.values.stock,'80 千克 / 200 千克');assert.equal(r.values.transit,'999 千克 / 60 千克');assert.equal(r.values.production,'0 千克 / 0 千克');assert.equal(r.values.replenishmentQty,'10 千克 / -');assert.equal(hash(v),before);
 for(const metric of ['stockAvailable','stockTotal','purchaseUnconfirmed','transit','production','inProduction','netReplenishment','replenishmentQty']){const c=card(v,'RM',metric);assert.ok(c.summary);assert.ok(c.steps.length>=3);assert.ok(c.sourceNote.includes('冻结'));}
});
test('only actual order identifiers plus unconfirmed order state count; receipts and cancellations are removed once',()=>{
 const base={采购订单编号:'PO',在途状态:'已下单未确认',订购数量:100,已收数量:20,已取消数量:10};assert.equal(purchaseBalance(base).quantity,70);assert.equal(purchaseBalance(base).unconfirmedOrder,true);
 for(const status of ['草稿','建议','未下单','拟下单','已取消','已收货','已关闭'])assert.equal(purchaseBalance({...base,在途状态:status}).unconfirmedOrder,false,status);
 assert.equal(purchaseBalance({...base,采购订单编号:''}).unconfirmedOrder,false);
 assert.equal(purchaseBalance({...base,在途状态:'已下单'}).confirmed,true,'retain existing explicit confirmed vocabulary');
 const v=materialIndicatorsFixture(),purchase=v.input.tables['既有采购在途'];Object.assign(purchase[2],base);Object.assign(purchase[0],{已收数量:10});assert.equal(row(v,'RM').values.transit,'70 千克 / 50 千克');
 purchase.push({...purchase[2],在途记录编号:'DRAFT',在途状态:'草稿',订购数量:10000,已收数量:0,已取消数量:0});assert.equal(row(v,'RM').metrics.purchaseUnconfirmed,70);
});
test('purchase recommendation follows MOQ and multiples rather than old saved suggestion; zero/missing are distinct',()=>{
 const v=materialIndicatorsFixture();v.input.tables['供应商与供货条件']=[supplier];const state={unconfirmed:334,facts:[],netFacts:[]};let f=netReplenishment(v,'RM','千克',state);assert.equal(f.net,334);assert.equal(f.suggested,500);
 assert.equal(netReplenishment(v,'RM','千克',{...state,unconfirmed:5000}).suggested,5000);
 assert.equal(netReplenishment(v,'RM','千克',{...state,unconfirmed:501}).suggested,600);
 v.input.tables['供应商与供货条件']=[];assert.equal(netReplenishment(v,'RM','千克',state).suggested,null);assert.equal(netReplenishment(v,'RM','千克',{...state,unconfirmed:0}).suggested,0);assert.equal(netReplenishment(v,'RM','千克',{...state,unconfirmed:null}).suggested,null);
});
test('production splitting cap never becomes invented manufacturing MOQ',()=>{
 const v=materialIndicatorsFixture();v.input.effectiveParameters={values:[{object:'GLOBAL',field:'标准生产批量千克',value:'1000'}]};const f=netReplenishment(v,'FG','千克',{unconfirmed:1010.417,facts:[{id:'B'}],netFacts:[]});assert.equal(f.suggested,1010.417);assert.ok(f.reason.includes('拆批上限'));
});
test('net quantity includes authoritative related demand and protects reservations across filtering',()=>{
 const v=materialIndicatorsFixture();v.input.tables['物料需求来源']=[{物料需求编号:'M1',所需物料编号:'RM',父项编号:'FG',需求数量:'150',数量单位:'千克',需料日:'4'}];v.input.tables['供应商与供货条件']=[{...supplier,供货关系编号:'SUP'}];const r=row(v,'RM');assert.equal(r.metrics.netReplenishment,30,'150 - available80 - ontime confirmed40; late20 not usable');assert.equal(r.metrics.recommendedReplenishment,500);assert.equal(r.values.replenishmentQty,'30 千克 / 500 千克');const c=card(v,'RM','netReplenishment');assert.equal(c.groups.find(g=>g.id==='net-needs').records[0].values.pending,'30 千克');
});
