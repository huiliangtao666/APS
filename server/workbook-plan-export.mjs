import {workbookQueryContext} from './workbook-query-report-context.mjs';
import {equipmentDomain} from './workbook-equipment.mjs';
import {scheduleCapacityAnalysis} from './schedule-capacity-analysis.mjs';
import {workbookTables} from './parameter-workbook-export.mjs';
import {planViews} from '../src/lib/plan-views.mjs';
import {workbookPlanLabel} from '../src/lib/workbook-run-status.mjs';

const date=(zero,day)=>new Date(Date.parse(zero+'T00:00:00Z')+day*86400000).toISOString().slice(0,10);
const cell=(value,column,identity)=>{
 if(value===null||value===undefined)return '';
 if(typeof value==='number'&&['date','instant'].includes(column.format)){
  if(column.timeUnit!=='minute')return date(identity.dayZero,value);
  const origin=identity.timeUnit==='minute'?identity.minuteOrigin:identity.dayZero+'T00:00:00+08:00';
  if(!origin)return String(value)+'（分钟原点未提供）';
  const parts=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Singapore',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  return parts.format(new Date(Date.parse(origin)+value*60000));
 }
 return typeof value==='object'?JSON.stringify(value):value;
};
export function buildPlanExport(value){
 const {run,identity}=value;
 if(!run?.result)throw Object.assign(Error('该排程尚无可导出的结果'),{status:409});
 const planLabel=workbookPlanLabel(run),windows=[],views=[],tables=[];
 const range={fromDate:date(identity.dayZero,run.selection.startDay),toDateInclusive:date(identity.dayZero,run.selection.endDay-1)};
 for(let day=run.selection.startDay;day<run.selection.endDay;day+=28)windows.push({fromDate:date(identity.dayZero,day),toDateInclusive:date(identity.dayZero,Math.min(day+28,run.selection.endDay)-1)});
 for(const [id,label] of planViews.filter(([id])=>id!=='E7')){
  const blocks=[];
  for(const window of windows){
   const query={view:id,...window,q:'',filters:{},includeBom:false,pageSize:500,offset:0,sort:'id',direction:'asc',...(id==='E5'?{riskScope:'all',materialSummary:true,materialContinuous:true}:{})};
   let first,offset=0;const records=[];
   do{const page=equipmentDomain.query(value,{...query,chunkOffset:offset,...(first?{queryFingerprint:first.queryFingerprint}:{})});first??=page;records.push(...page.records);
    if(page.nextOffset===null)break;
    if(!page.records.length||page.nextOffset<=offset)throw Error('导出分页未前进');offset=page.nextOffset;
   }while(true);
   if(records.length!==first.total)throw Error('导出记录不完整');
   blocks.push({query,columns:first.columns,records,total:first.total,queryFingerprint:first.queryFingerprint});
  }
  views.push({id,label,windows:blocks});
  const columns=[...new Map(blocks.flatMap(b=>b.columns).map(c=>[c.key,c])).values()];
  tables.push([label,['窗口开始','窗口结束',...columns.map(c=>c.label)],blocks.flatMap(b=>b.records.map(r=>[b.query.fromDate,b.query.toDateInclusive,...columns.map(c=>cell(r.values[c.key],c,identity))])),planLabel+'｜'+label+'｜'+range.fromDate+' 至 '+range.toDateInclusive]);
 }
 let capacity,capacityError;
 try{capacity=scheduleCapacityAnalysis(value,{day:run.selection.startDay});}catch(e){capacityError=e.message;}
 views.push({id:'E7',label:planViews.at(-1)[1],windows:[],...(capacityError?{unavailable:capacityError}:{})});
 tables.push(['产能排产瓶颈分析',['日期','开工任务数','资源压力项','峰值负荷比','理论上限（千克）','说明'],capacity?capacity.days.map(d=>[d.date,d.taskCount,d.pressure,d.peakLoad,d.capacityKg,d.capacityError||'']):[['','','','','',capacityError]],planLabel+'｜产能排产瓶颈分析']);
 if(capacity)tables.push(['瓶颈资源明细',['查看日期','资源编号','资源名称','类型','已用','可用','单位','负荷比','说明'],capacity.resources.map(r=>[capacity.date,r.id,r.name,r.kind,r.used,r.available,r.unit,r.load,r.explanation])]);
 tables.unshift(['排程说明',['项目','内容'],[['计划',planLabel],['数据版本',run.version],['运行编号',run.id],['排程日期',range.fromDate+' 至 '+range.toDateInclusive],['数据范围','全部需求、全部字段、完整排程日期；长窗口分段，窗口占用跨段可重复，不能相加。'],['展示与截图','离线页面及PNG保留实际七视图配色和布局；大表分页/分幅。Excel保留原值、中文字段和样式。'],['第七视图',capacityError||'冻结基线分析；资源明细为排程首日，逐日趋势覆盖完整窗口。'],['独立检查',run.result.verification?.status||'未记录']],planLabel+'｜排程计划']);
 const data={contract:'aps-plan-export:v1',identity,planLabel,range,views,capacity:capacity||null,run:{id:run.id,datasetId:run.datasetId,version:run.version,status:run.status,selection:run.selection,result:run.result,provenance:run.provenance,planRevision:run.planRevision}};
 if(Buffer.byteLength(JSON.stringify(data))>32*1024*1024)throw Object.assign(Error('排程计划数据超过本次导出容量，未生成不完整文件。'),{status:413});
 return {...data,workbookBase64:workbookTables(tables,{activeSheet:'需求交付'}).toString('base64')};
}
export function registerPlanExport(router,ctx){
 router.get('/runs/:id/plan-export',ctx.permission('export'),(req,res)=>{try{
  const run=ctx.read().runs.find(r=>r.id===req.params.id&&!r.deletedAt);
  if(!run)return res.status(404).json({error:'run_not_found'});
  if(req.query.inputHash!==run.inputHash||req.query.resultHash!==run.resultHash)return res.status(409).json({error:'frozen_export_changed',message:'排程来源已变化，请重新打开结果后导出。'});
  const value=workbookQueryContext(ctx,{datasetId:run.datasetId,version:run.version,runId:run.id},ctx.actorKey(req));
  res.json(buildPlanExport(value));
 }catch(e){res.status(e.status||422).json({error:e.code||'PLAN_EXPORT_FAILED',message:e.message});}});
}
