export function materialRiskFixture(){
 const stock=(id,material,quantity,quality='合格',expiry=20)=>({'库存批次编号':id,'物料编号':material,'当前数量':String(quantity),'期初已占用量':'0','数量单位':material==='PK'?'个':'千克','质量状态':quality,'放行日':'0','到期日':String(expiry),'快照日':'0'});
 const d={id:'MATERIAL-RISK',version:10,fileHash:'SYNTHETIC',tables:{
 '物料主数据':[['RM','原料肉','千克'],['PK','包装袋','个'],['FG','成品','千克'],['SF','混合半成品','千克'],['HEALTHY','无风险存量','千克']].map(([id,name,u])=>({'物料编号':id,'物料名称':name,'基础单位':u})),
 '期初库存':[{...stock('L1','RM',100,'合格',6),'期初已占用量':'10'},stock('L2','RM',20,'待检',9),stock('L3','RM',10,'合格',1),stock('L4','RM',5),stock('LP','PK',100,'合格',40),stock('LH','HEALTHY',50,'合格',40)],
 '既有采购在途':[{'在途记录编号':'PO1','物料编号':'RM','数量单位':'千克','订购数量':'50','在途状态':'已确认','约定到货日':'5','预计放行日':'6','预计到期日':'12','供货关系编号':'SUP'},{'在途记录编号':'PO-CANCEL','物料编号':'RM','数量单位':'千克','订购数量':'999','在途状态':'取消'}],
 '供应商与供货条件':[{'供货关系编号':'SUP','检验天数':'2'}],
 '物料清单':[], '每日需求':['D1','D2'].map(id=>({'需求编号':id,'成品编号':'FG','客户编号':'C','需求日':'4'})),
 '期初在制':[{'在制批次编号':'WP1','成品编号':'FG','预计合格产出':'500','数量单位':'千克'}],
 '工艺路线':[{'路线工序编号':'RS-SF','成品编号':'SF','工序名称':'混合暂存','最大等待天数':'0'}],
 '设备与工装':[],'配置参数':[]
 },mapping:{wip_remaining:[],sfRoutes:[]},drafts:[{id:'SIM1',status:'adopted',materialId:'RM',quantity:8,availableDay:5,expiryDay:10}]};
 const result={dayZero:'2026-10-31',timeUnit:'day',status:'partial',tasks:[],demandResults:[{id:'D1',productId:'FG',status:'unplanned',quantity:1000,unit:'千克',scheduledQuantity:500,unplannedQuantity:500},{id:'D2',productId:'FG',status:'scheduled',quantity:1000,unit:'千克',lateDays:0,arrivalDay:6}],
 shortages:[{id:'S1',need:'D1',materialId:'RM',quantity:12,unit:'千克',needDay:4},{id:'S2',need:'D2',materialId:'RM',quantity:8,unit:'千克',needDay:4},{id:'SP',need:'D1',materialId:'PK',quantity:5,unit:'个',needDay:4},{id:'UNPLANNED',need:'D1',materialId:'FG',quantity:500,unit:'千克',needDay:4,classification:'search_unplanned'}],
 allocations:[{need:'D1',materialId:'RM',quantity:30,unit:'千克',feedDay:3,supplyId:'inventory:L1',conditional:false},{need:'D2',materialId:'RM',quantity:5,unit:'千克',feedDay:4,supplyId:'inventory:L4',conditional:false},{need:'D2',materialId:'FG',quantity:3,unit:'千克',feedDay:4,supplyId:'wip:WP1',conditional:true}],
 suggestions:[{id:'S1',materialId:'RM',quantity:40,netGap:20,unit:'千克',need:'D1',needDay:4,orderDay:3,availableDay:6}],
 findings:[{need:'WP1',code:'WIP_REMAINING',message:'在制续作失败',evidence:{quantity:500}},{need:'D1',routeStepId:'RS-SF',code:'MAX_WAIT',evidence:{kind:'max-wait',timeUnit:'day',predecessorEnd:2,candidateStart:2.5,comparedWait:.5,maxWait:0,effectiveMaxWaitMinutes:240,comparison:'实际时点差'}}],verification:{status:'pass',issues:[]}};
 return {input:d,identity:{datasetId:d.id,version:10,runId:'R',fingerprint:'SYNTHETIC',dayZero:'2026-10-31',minuteOrigin:'2026-10-31T00:00:00+08:00'},run:{id:'R',datasetId:d.id,version:10,status:'partial',selection:{startDay:1,endDay:15,currentDay:1},result}};
}
export const materialRiskQuery={view:'E5',materialSummary:true,riskScope:'all',fromDate:'2026-11-01',toDateInclusive:'2026-11-14',q:'',filters:{},includeBom:false,pageSize:100,offset:0,sort:'id',direction:'asc'};
