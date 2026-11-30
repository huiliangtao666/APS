import {materialRiskFixture,materialRiskQuery} from './material-risk-summary-fixture.mjs';
export {materialRiskQuery};
// Hand-computed projection fixture; no assertion of production feasibility.
export function materialIndicatorsFixture(){
 const v=materialRiskFixture(),d=v.input,p=v.run.result,lot=d.tables['期初库存'][0];
 d.tables['期初库存']=[{...lot,'库存批次编号':'A','当前数量':'100','期初已占用量':'20','到期日':'10'},{...lot,'库存批次编号':'FROZEN','当前数量':'50','期初已占用量':'0','质量状态':'冻结','到期日':'10'},{...lot,'库存批次编号':'QC','当前数量':'30','期初已占用量':'0','质量状态':'待检','到期日':'10'},{...lot,'库存批次编号':'EXP','当前数量':'20','期初已占用量':'0','到期日':'1'},{...lot,'库存批次编号':'PACK','物料编号':'PK','数量单位':'个','当前数量':'10','期初已占用量':'0','到期日':'40'}];
 const transit=(id,quantity,arrival,release,expiry,status)=>({'在途记录编号':id,'采购订单编号':'ORDER-'+id,'订单行号':'1','物料编号':'RM','数量单位':'千克','订购数量':String(quantity),'约定到货日':String(arrival),'预计放行日':String(release),'预计到期日':String(expiry),'供货关系编号':'SUP','在途状态':status});
 d.tables['既有采购在途']=[transit('T1',40,3,4,12,'已确认'),transit('T2',20,5,5,15,'已发货在途'),transit('UNCONFIRMED',999,2,2,20,'待确认在途'),transit('CANCEL',999,2,2,20,'取消')];d.tables['供应商与供货条件']=[{'供货关系编号':'SUP','检验天数':'1'}];
 d.tables['工艺路线']=[{路线工序编号:'R1',成品编号:'FG',工序顺序:'1',工序名称:'加工'},{路线工序编号:'R2',成品编号:'FG',工序顺序:'2',工序名称:'包装'}];
 d.tables['期初在制']=[{在制批次编号:'WP1',成品编号:'FG',预计合格产出:'10',数量单位:'千克',已开工日:'0',预计完工日:'7',预计放行日:'8'}];
 d.tables['物料清单']=[{用量关系编号:'WIP-PACK',父项编号:'FG',子项编号:'PK',父项基准产出千克:'1000',子项基准用量:'2000',数量单位:'个'}];
 d.mapping={...d.mapping,feed_mappings:[{bom_id:'WIP-PACK',route_step_id:'R2'}],wip_remaining:[{id:'WP1',product:'FG',remaining_material_bom_ids:['WIP-PACK'],current_occupancy_day_interval:[0,6],remaining_route_steps:['R2']}]};d.drafts=[];
 const task=(id,batch,route,start,end,quantity,extra={})=>({id,productionId:batch,productId:'FG',orderId:'D2',routeStepId:route,start,end,quantity,machine:'EQ',crew:'C',tools:[],source:{sheet:'工艺路线'},...extra});
 p.tasks=[task('G1','NEW','R1',2,3,30),task('G2','NEW','R2',3,4,30),task('DONE','FINISHED','R2',1,2,20,{executionStatus:'completed'})];
 p.findings=[{need:'WP1',code:'WIP_REMAINING',message:'在制续作未排入，保留原预计日期'}];
 p.shortages=[{id:'OLD-TRIAL',need:'WP1',materialId:'PK',quantity:334,unit:'个',needDay:6}];
 p.allocations=[{need:'D1',consumer:'B1|R',materialId:'RM',quantity:50,unit:'千克',feedDay:2,supplyId:'inventory:A'},{need:'D2',consumer:'B2|R',materialId:'RM',quantity:30,unit:'千克',feedDay:4,supplyId:'inventory:A'},{need:'D2',consumer:'B2|R',materialId:'RM',quantity:40,unit:'千克',feedDay:4,supplyId:'transit:T1',conditional:true},{need:'D2',consumer:'B2|R',materialId:'RM',quantity:10,unit:'千克',feedDay:4,supplyId:'replenishment:PENDING',conditional:true}];
 p.replenishmentPlans=[{id:'PENDING',need:'D2',materialId:'RM',quantity:12,netGap:10,unit:'千克',orderDay:1,needDay:4,availableDay:4,availableMinute:5760,expiryDay:14,expiryMinute:20160,status:'submitted_pending_confirmation'}];p.suggestions=[];
 for(const m of d.tables['物料主数据']){if(m['物料编号']==='FG')m['生产提前期天数']='3';else m['采购提前期天数']='7';}
 d.tables['工艺路线'].find(r=>r['路线工序编号']==='R2')['跨日历时天数']='1';
 return v;
}
