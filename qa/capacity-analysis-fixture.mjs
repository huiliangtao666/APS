import {PROFILE,workbookSchema,refreshDerived,dayDate} from '../server/workbook-model.mjs';
export function capacityFixture(){
 const tables=Object.fromEntries(Object.keys(workbookSchema.tables).map(t=>[t,[]]));
 tables['物料主数据']=['A','B','S'].map(id=>({'物料编号':id,'物料名称':'合成物料 '+id,'物料来源':'制造','物料类别':'成品','基础单位':'千克','每箱净重千克':'2','每件净重千克':'.5','生产提前期天数':'0','检验提前期天数':'0','保质天数':'30'}));
 tables['设备与工装']=[...['1','2'].map(id=>({'资源编号':'E'+id,'资源名称':'设备'+id,'资源类别':'设备','资源组编号':'G'+id,'资源组名称':'设备组'+id,'可用数量':'1','标准日产能千克':'100','单次批量上限千克':'100'})),{'资源编号':'TL','资源名称':'共享工装','资源类别':'工装','资源组编号':'T','资源组名称':'共享池','可用数量':'1','单次批量上限千克':'100'}];
 tables['工厂日历']=[1,2,3].map(day=>({'日序':String(day),'公历日期':dayDate(day).replaceAll('-',''),'生产班次数':'2','日产能分子':'2','日产能分母':'2'}));
 tables['班组资源']=[{'班组编号':'C','班组名称':'共享班组','每班可用人数':'1','标准日班次数':'2','周日班次数':'2'}];
 tables['工艺路线']=[['A','1'],['A','2'],['B','1'],['S','1']].map(([id,g],i)=>({'路线工序编号':'RT'+i,'路线编号':'R-'+id,'成品编号':id,'工序名称':'工序'+i,'工序顺序':String(i+1),'设备组编号':'G'+g,'班组编号':'C','需求人数':'1','每批工装套数':'1','所需工装类型':'共享池','跨日历时天数':'0','最小等待天数':'0','最大等待天数':'43',_row:i+3}));
 const d={id:'CAPACITY-FIXTURE',version:1,name:'隔离产能夹具',profile:PROFILE,fileHash:'synthetic-capacity-only',tables,bindings:[],mapping:{version:'SYNTHETIC',tool_pools:{共享池:['TL']},resources:[],sfRoutes:[],feed_mappings:[],wip_remaining:[],line:{id:'L'}}};
 return refreshDerived(d,1);
}
export const capacityIdentity=d=>({datasetId:d.id,version:d.version,dayZero:'2026-10-31',scope:'dataset',fingerprint:'offline'});
export const capacityBody=(changes={})=>({products:[{id:'A',share:100}],mode:'fixed',fromDate:'2026-11-01',toDateInclusive:'2026-11-03',knownAsOfDate:'2026-11-01',detailDay:'2026-11-02',scenario:{},thresholdPct:20,...changes});
