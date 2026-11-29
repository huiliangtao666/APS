import {urgentFixture} from './urgent-order-fixture.mjs';
import {refreshDerived,hash} from '../server/workbook-model.mjs';
import {calculateWorkbook} from '../server/workbook-plan.mjs';
import {executionLedger} from '../server/urgent-order-input.mjs';
export const daySelection={startDay:1,endDay:4,currentDay:1};
export function dayFixture(){
 const d=urgentFixture();delete d.productionContract;delete d.minuteOrigin;delete d.mapping;
 d.tables['期初在制']=[];d.tables['在制剩余映射']=[];
 for(const r of d.tables['工艺路线'])Object.assign(r,{'跨日历时天数':'0','最小等待天数':'0','最大等待天数':'43'});
 d.tables['工厂日历']=[1,2,3].map(day=>({...d.tables['工厂日历'][0],'日序':String(day),'公历日期':'2026110'+day}));
 refreshDerived(d,1);
 d.mapping={version:'SYNTHETIC-DAY',line:{id:'LN01'},resources:[],sfRoutes:[],tool_pools:{T:['TL']},wip_remaining:[],feed_mappings:d.tables['工序投料'].map(r=>({bom_id:r['用量关系编号'],route_step_id:r['路线工序编号']}))};
 return d;
}
export function dayBaseline(){const d=dayFixture(),result=calculateWorkbook(d,daySelection);return {d,result};}
export function dayFacts(result,date='2026-11-01'){
 return {observationDate:date,tasks:result.tasks.map(t=>({id:t.id,status:'not_started'})),completed:Object.fromEntries(result.demandResults.map(r=>[r.id,0]))};
}
export function dayWorkspace(observationDay=1,strategy='delay'){return {timeUnit:'day',freezeDay:observationDay,semiFreezeDay:observationDay,strategy,scope:'full',priorityDirection:'数值小优先',seedTaskIds:[],events:[],exceptions:[],overtime:[]};}
export function dayPlan(d,result){return {id:'DAY-PLAN',timeUnit:'day',headRunId:'BASE',baseRunId:'BASE',inputHash:hash(d),revision:1,factsRevision:1,selection:daySelection,originalDemandIds:result.demandResults.map(r=>r.id),facts:executionLedger(result,dayFacts(result)),batches:[],workspace:dayWorkspace()};}
export const dayRow=(id='DAY-U1')=>({'需求编号':id,'需求日':'1','客户编号':'C','成品编号':'PU','需求箱数':'1'});
