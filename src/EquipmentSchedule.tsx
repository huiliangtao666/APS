import {planViews} from './lib/plan-views.mjs';
import {MaterialStatusGuide} from './MaterialStatusGuide';
import {MaterialRiskLegend} from './MaterialRiskLegend';
import {ScheduleCapacity} from './ScheduleCapacity';
import {workbookPlanId,workbookPlanLabel} from './lib/workbook-run-status.mjs';
import { appPath } from './app-path';
import {useEffect,useId,useLayoutEffect,useMemo,useRef,useState,type MutableRefObject} from 'react';
import {QueryColumns,QueryMultiselect,QueryTable} from './QueryReportsControls';
import {equipmentContextUrl,sameQueryIdentity,queryValue,type QueryApi,type QueryIdentity,type QueryRecord,type QuerySelection} from './QueryReportsTypes';
import './QueryReports.css';
import './EquipmentSchedule.css';
import {type GanttNode} from './EquipmentNodeAnalysis';
import {WorkbookFindingExplanation,WorkbookRuleDetails} from './WorkbookFindingExplanation';
import {useChartColumns,EquipmentGanttAxis,ChartFieldCells,chartFieldLayout,type ChartField} from './EquipmentChartControls';
import {MaterialRiskGantt} from './MaterialRiskGantt';
import {MaterialRiskDetails} from './MaterialRiskDetails';
import {PersonnelToolChart} from './PersonnelToolHeatmap';
import {EquipmentLoadChart} from './EquipmentLoadMatrix';
export {PersonnelToolHeatmap} from './PersonnelToolHeatmap';
import {DemandTaskDetails} from './DemandTaskDetails';
import {EquipmentLayerDetails} from './EquipmentLayerDetails';
import {DemandTaskHover,type HoverAnchor} from './DemandTaskHover';
import {ganttTimeScale,ganttGridStyle,type WorkingHours} from './lib/gantt-time-scale';
import {deliveryStatus} from './lib/workbook-delivery.mjs';
const views=planViews;
const request=(kind:string,q:object)=>'/workbooks/equipment/'+kind+'?request='+encodeURIComponent(JSON.stringify(q));
const date=(d:number,zero='2026-10-31')=>new Date(Date.parse(zero+'T00:00:00Z')+d*86400000).toISOString().slice(0,10);
const day=(s:string,zero='2026-10-31')=>(Date.parse(s+'T00:00:00Z')-Date.parse(zero+'T00:00:00Z'))/86400000;
function time(n:number,identity:QueryIdentity){return queryValue(n,{key:'start',label:'时刻',format:'instant',timeUnit:'minute'},identity);}

export function equipmentFilterFields(view:string):[string,string][]{
 const fields:Record<string,[string,string][]>= {E1:[['machine','设备'],['group','设备组']],E2:[['productId','成品'],['orderId','需求'],['status','状态']],E3:[['machine','设备'],['group','设备组']],E4:[],E5:[['productId','物料'],['orderId','需求']],E6:[['machine','设备'],['status','状态']]};
 return fields[view]||[];
}
type Conditions={riskScope?:'risk'|'supply'|'all';taskId?:string;fromDate:string;toDateInclusive:string;q:string;filters:Record<string,QuerySelection>;includeBom:boolean;pageSize:number;offset:number;sort:string;direction:'asc'|'desc'};
type ScrollPosition={top:number;left:number;anchor?:{id:string;offset:number}};
type DeliveryPosition={runId:string;chart?:ScrollPosition;table?:ScrollPosition;outer:{element:HTMLElement;top:number;left:number}[]};
function rebindFilters(conditions:Conditions):Conditions{
 const filters=Object.fromEntries(Object.entries(conditions.filters).map(([field,{fingerprint,...selection}])=>[field,selection]));
 return {...conditions,filters};
}
function readScroll(element:Element|null,header:string):ScrollPosition|undefined{
 if(!element)return;
 const top=element.getBoundingClientRect().top;
 const edge=Math.max(top,element.querySelector(header)?.getBoundingClientRect().bottom??top);
 const row=Array.from(element.querySelectorAll<HTMLElement>('[data-result-row]')).find(item=>item.getBoundingClientRect().bottom>edge);
 return {top:element.scrollTop,left:element.scrollLeft,
  ...(row?.dataset.resultRow?{anchor:{id:row.dataset.resultRow,offset:row.getBoundingClientRect().top-top}}:{})};
}
function restoreScroll(element:Element|null,position?:ScrollPosition){
 if(!element||!position)return;
 const anchor=position.anchor,row=anchor&&Array.from(element.querySelectorAll<HTMLElement>('[data-result-row]')).find(item=>item.dataset.resultRow===anchor.id);
 element.scrollTop=row&&anchor?element.scrollTop+row.getBoundingClientRect().top-element.getBoundingClientRect().top-anchor.offset:position.top;
 element.scrollLeft=position.left;
}
export function EquipmentSchedule({run,api,canExport,canWrite=false,onDraft,onRun,initialView='E2',initialTaskId,exportOptions,beforeAssistantResult}:{run:any;api:QueryApi;canExport:boolean;canWrite?:boolean;onDraft?:(suggestion:any)=>void;onRun?:(run:any)=>void;initialView?:string;initialTaskId?:string;exportOptions?:{fromDate:string;toDateInclusive:string;offset:number};beforeAssistantResult?:MutableRefObject<((run:any)=>void)|undefined>}){
 const [capacityVisited,setCapacityVisited]=useState(initialView==='E7'),[materialContinuous,setMaterialContinuous]=useState(false);
 const [workingHours,setWorkingHours]=useState<WorkingHours>();
 const [loadedIdentity,setIdentity]=useState<QueryIdentity>(),[error,setError]=useState(''),[view,setView]=useState(()=>views.some(([id])=>id===initialView)?initialView:'E2'),[record,setRecord]=useState<QueryRecord>(),[reload,setReload]=useState(0),[preferenceScope,setPreferenceScope]=useState('');
 const identity=loadedIdentity?.runId===run.id&&loadedIdentity?.inputHash===run.inputHash&&loadedIdentity?.resultHash===run.resultHash?loadedIdentity:undefined;
 const zero=(identity&&identity.runId===run.id?identity.dayZero:undefined)||run.provenance?.dayZero||run.result?.dayZero||'2026-10-31';
 const taskWindow=(origin:string)=>{const task=run.result.tasks.find((t:any)=>t.id===initialTaskId),scale=run.result.timeUnit==='minute'?1440:1,from=Math.max(0,Math.min(43,Math.floor((task?.start??run.selection.startDay*scale)/scale)));return {fromDate:date(from,origin),toDateInclusive:date(Math.min(44,from+14)-1,origin)};};
 const memory=useRef(new Map<string,Conditions>()),initial=():Conditions=>({fromDate:date(run.selection.startDay,zero),toDateInclusive:date(Math.min(run.selection.endDay,run.selection.startDay+14)-1,zero),q:'',...(initialTaskId?{taskId:initialTaskId,...taskWindow(zero)}:{}),filters:{},includeBom:false,pageSize:100,offset:0,sort:'id',direction:'asc',...(initialView==='E5'?{riskScope:'risk' as const}:{}),...(exportOptions?{...exportOptions,pageSize:500,riskScope:'all' as const}:{})});
 const [draft,setDraft]=useState<Conditions>(initial),[applied,setApplied]=useState<Conditions>(initial),[page,setPage]=useState<any>(),[visible,setVisible]=useState<string[]>([]),[selected,setSelected]=useState<string[]>([]),[focusDay,setFocusDay]=useState<number|null>(null),[density,setDensity]=useState('fit'),[focus,setFocus]=useState(false),[color,setColor]=useState('status'),[demandColor,setDemandColor]=useState('product');
 const section=useRef<HTMLElement>(null),deliveryPosition=useRef<DeliveryPosition>();
 const [deliveryDetailsOpen,setDeliveryDetailsOpen]=useState(false);
 useLayoutEffect(()=>{
  if(!beforeAssistantResult)return;
  beforeAssistantResult.current=rememberDeliveryPosition;
  return()=>{beforeAssistantResult.current=undefined;};
 },[beforeAssistantResult,view,run]);
 function rememberDeliveryPosition(next:any){
  const element=section.current;
  if(view==='E2'&&element&&next.id!==run.id&&next.assistantAppliedAt&&next.inputHash===run.inputHash&&workbookPlanId(next)===workbookPlanId(run)){
   const outer:DeliveryPosition['outer']=[];
   for(let node:HTMLElement|null=element;node;node=node.parentElement){
    if(node.scrollTop||node.scrollLeft)outer.push({element:node,top:node.scrollTop,left:node.scrollLeft});
   }
   deliveryPosition.current={runId:next.id,outer,
    chart:readScroll(element.querySelector('.demand-gantt'),'.equipment-axis'),
    table:readScroll(element.querySelector('.delivery-data-table[open] .qr-scroll'),'thead th')};
  }
 }
 function restoreDeliveryPosition(){
  const position=deliveryPosition.current,element=section.current;
  if(!element||!position||position.runId!==run.id||view!=='E2')return;
  restoreScroll(element.querySelector('.demand-gantt'),position.chart);
  restoreScroll(element.querySelector('.delivery-data-table[open] .qr-scroll'),position.table);
  for(const scroll of position.outer){scroll.element.scrollTop=scroll.top;scroll.element.scrollLeft=scroll.left;}
  deliveryPosition.current=undefined;
 }
 useEffect(()=>{
  let live=true;
  const keepDelivery=deliveryPosition.current?.runId===run.id;
  setWorkingHours(undefined);setPage(undefined);setRecord(undefined);setSelected([]);setError('');
  if(keepDelivery){
   setDraft(rebindFilters);setApplied(rebindFilters);
   for(const [key,conditions] of memory.current)memory.current.set(key,rebindFilters(conditions));
  }else{
   deliveryPosition.current=undefined;setFocusDay(null);setDeliveryDetailsOpen(false);memory.current.clear();
   const next=initial();setDraft(next);setApplied(next);
  }
  api(equipmentContextUrl({datasetId:run.datasetId,version:run.version,runId:run.id})).then(r=>{
   if(!live)return;
   if(r.identity.runId!==run.id||r.identity.inputHash!==run.inputHash||r.identity.resultHash!==run.resultHash)throw Error('冻结六视图身份不一致');
   if(!keepDelivery){
    const dates={...initial(),fromDate:date(run.selection.startDay,r.identity.dayZero),toDateInclusive:date(Math.min(run.selection.endDay,run.selection.startDay+14)-1,r.identity.dayZero),...(initialTaskId?taskWindow(r.identity.dayZero):{}),...(exportOptions?{...exportOptions,pageSize:500,riskScope:'all' as const}:{})};
    setDraft(dates);setApplied(dates);
   }
   setPreferenceScope(r.preferenceScope);setWorkingHours(r.workingHours);setIdentity(r.identity);
  }).catch(e=>{if(live)setError(e.message);});
  return()=>{live=false;};
 },[run.id,run.inputHash,run.resultHash]);
 const query={view,...applied,...(view==='E5'?{materialSummary:true,materialContinuous:materialContinuous||!!exportOptions}:{})};
 const signature=JSON.stringify(query),equipmentApi=useMemo(()=>((p:string,b?:object)=>api(p.replace('/query-reports/','/equipment/'),b)),[api]);
 useEffect(()=>{if(!identity||view==='E7')return;let live=true;setPage(undefined);setError('');setRecord(undefined);setSelected([]);(async()=>{let first:any,list:QueryRecord[]=[],offset=applied.offset;do{const r=await api(request('query',{identity,...query,chunkOffset:offset,...(first?{queryFingerprint:first.queryFingerprint}:{})}));if(!live)return;if(!sameQueryIdentity(identity,r.identity)||first&&first.queryFingerprint!==r.queryFingerprint)throw Error('冻结分页身份变化');first=first||r;const take=r.records.slice(0,applied.pageSize-list.length);list.push(...take);if(r.nextOffset===null||list.length>=applied.pageSize)break;if(!take.length||r.nextOffset<=offset)throw Error('分页未前进');offset=r.nextOffset;}while(list.length<applied.pageSize);if(live){if(deliveryPosition.current?.runId===run.id&&applied.offset>0&&applied.offset>=first.total&&!list.length){const last=Math.max(0,Math.floor((first.total-1)/applied.pageSize))*applied.pageSize;setApplied(current=>({...current,offset:last}));setDraft(current=>current.offset===applied.offset?{...current,offset:last}:current);return;}setPage({...first,_signature:signature,records:list,nextOffset:applied.offset+list.length<first.total?applied.offset+list.length:null});}})().catch(e=>{if(live)setError(e.message);});return()=>{live=false;};},[identity?.fingerprint,signature,reload]);
 const tableIdentity=identity?{...identity,minuteOrigin:run.result.timeUnit==='minute'?identity.minuteOrigin:identity.dayZero+'T00:00:00+08:00'}:undefined;
 function change(p:Partial<Conditions>){setDraft(v=>({...v,...p,offset:0}));}
 function apply(){if(focusDay!==null&&(focusDay<day(draft.fromDate,zero)||focusDay>day(draft.toDateInclusive,zero)))setFocusDay(null);setApplied({...draft,offset:0});memory.current.set(view,{...draft,offset:0});setReload(n=>n+1);}
 function choose(v:string){if(v==='E7')setCapacityVisited(true);memory.current.set(view,draft);const next=memory.current.get(v)||{...initial(),...(v==='E5'?{riskScope:'risk' as const}:{})};setView(v);setDraft(next);setApplied(next);setFocusDay(null);}
 function reset(){setFocusDay(null);const next={...initial(),...(view==='E5'?{riskScope:'risk' as const}:{})};setDraft(next);setApplied(next);memory.current.set(view,next);setReload(n=>n+1);}
 function move(offset:number){const q={...applied,offset};setDraft(q);setApplied(q);}
 function shiftLoadWindow(step:number){const length=day(applied.toDateInclusive,zero)-day(applied.fromDate,zero)+1,start=day(applied.fromDate,zero)+step*length;if(start<0||start+length>44)return;const next={...applied,fromDate:date(start,zero),toDateInclusive:date(start+length-1,zero),offset:0};setDraft(next);setApplied(next);memory.current.set(view,next);}
 const dirty=JSON.stringify(draft)!==JSON.stringify(applied);
 function exportRows(scope:'ALL'|'SELECTED'){if(!identity||!page||dirty||page._signature!==signature)return;const a=document.createElement('a');a.href=appPath('/api'+request('export',{identity,...query,queryFingerprint:page.queryFingerprint,columns:visible,scope,ids:selected}));a.download='设备排程-'+view+'-'+run.id+'.ndjson';document.body.appendChild(a);a.click();a.remove();}
 function locateTask(id:string){choose('E6');const t=run.result.tasks.find((t:any)=>t.id===id),scale=run.result.timeUnit==='minute'?1440:1;let fromDate=applied.fromDate,toDateInclusive=applied.toDateInclusive;if(t&&(t.start/scale>=day(toDateInclusive,zero)+1||t.end/scale<=day(fromDate,zero))){const start=Math.max(0,Math.floor(t.start/scale));fromDate=date(start,zero);toDateInclusive=date(Math.min(44,start+14)-1,zero);}const q={...initial(),fromDate,toDateInclusive,q:'',taskId:id};setDraft(q);setApplied(q);setRecord(undefined);}
 return <section ref={section} className={'qr-workspace equipment-schedule '+(view==='E5'?'material-risk-compact ':'')+(focus?'equipment-focus':'')} aria-label="设备排程七视图" data-run-id={run.id} data-input-hash={run.inputHash} data-result-hash={run.resultHash} data-plan-version={workbookPlanLabel(run)} data-export-view={view} data-export-ready={view!=='E7'&&!!page&&page._signature===signature?'true':undefined}>
 <div className="qr-fixed-heading"><strong className="equipment-plan-version" aria-label="当前计划版本" title={run.planRevision?'产能调整已生效；七视图共用本修订的冻结输入与排程结果。':'当前选择的冻结运行'}>{workbookPlanLabel(run)}</strong><nav aria-label="设备排程视图">{views.map(([id,label])=><button key={id} aria-pressed={view===id} onClick={()=>choose(id)}>{label}</button>)}</nav><button className="equipment-focus-toggle" onClick={()=>setFocus(!focus)}>{focus?'退出专注':'专注模式'}</button>
 </div>
 {error&&<p role="alert">{error}</p>}
 {capacityVisited&&identity&&<div hidden={view!=='E7'}><ScheduleCapacity exportSnapshot={!!exportOptions} key={run.id+run.resultHash} run={run} identity={identity} api={api} canWrite={canWrite} onRun={onRun} onTask={locateTask}/></div>}
 {view!=='E7'&&<>{applied.taskId&&<p>定位真实任务 {applied.taskId} <button onClick={reset}>清除任务定位</button></p>}
 <form className="qr-filters" onSubmit={e=>{e.preventDefault();apply();}}><div className="qr-filter-line">
 <label className="qr-keyword"><span className="sr-only">编号、名称或关键词</span><input aria-label="编号、名称或关键词" placeholder="搜索编号、名称或关键词" value={draft.q} maxLength={200} onChange={e=>change({q:e.target.value})}/></label>
 <div className="qr-dates"><label>开始 <input type="date" value={draft.fromDate} onChange={e=>change({fromDate:e.target.value})}/></label><label>结束 <input type="date" value={draft.toDateInclusive} onChange={e=>change({toDateInclusive:e.target.value})}/></label></div>
 {identity&&<div className="qr-filter-groups">{equipmentFilterFields(view).map(([field,label])=><QueryMultiselect popover key={field} api={equipmentApi} identity={identity} view={view} field={field} label={label} query={{view,...draft}} value={draft.filters[field]||{mode:'ALL'}} onChange={value=>setDraft(current=>({...current,filters:{...current.filters,[field]:value},offset:0}))}/>)}</div>}
 {view==='E5'&&<label className="risk-scope">物料范围<select aria-label="物料风险范围" value={draft.riskScope||'all'} onChange={e=>change({riskScope:e.target.value as Conditions['riskScope']})}><option value="risk">风险物料</option><option value="supply">有补货记录</option><option value="all">全部物料</option></select></label>}
 {['E2','E5'].includes(view)&&<label className="qr-bom-toggle" title="根据有效 BOM 显示下属物料"><input type="checkbox" checked={draft.includeBom} onChange={e=>change({includeBom:e.target.checked})}/>含 BOM 下属</label>}<div className="qr-actions"><button className="primary" type="submit">查询</button><button type="button" onClick={reset}>重置</button>{dirty&&<span className="qr-dirty">条件待应用</span>}</div></div></form>
 {!page&&!error&&<p role="status">正在加载结果…</p>}
 {page&&page._signature===signature&&page.view===view&&tableIdentity&&identity&&identity.runId===run.id&&identity.inputHash===run.inputHash&&identity.resultHash===run.resultHash&&<><div className="qr-result-bar equipment-result-bar"><b>{['E3','E4'].includes(view)?'逐日明细':'结果'} {page.total} 条</b>{!!(Object.keys(page.summaryByUnit||{}).length||page.diagnostics?.length)&&<details className="qr-result-info"><summary>结果说明</summary>{Object.entries(page.summaryByUnit||{}).map(([kind,units])=><p key={kind}>{kind}：{Object.entries(units as Record<string,number>).map(([unit,value])=>String(value)+' '+unit).join('；')}</p>)}{page.diagnostics?.map((d:any,i:number)=><p key={i}>{d.code} · {JSON.stringify(d)}</p>)}</details>}<label>每页 <select value={applied.pageSize} onChange={e=>{const next={...draft,pageSize:Number(e.target.value),offset:0};setDraft(next);setApplied(next);}}>{[100,200,500].map(n=><option key={n}>{n}</option>)}</select></label><button disabled={dirty||!applied.offset} onClick={()=>move(Math.max(0,applied.offset-applied.pageSize))}>上一页</button><button disabled={dirty||page.nextOffset===null} onClick={()=>move(page.nextOffset)}>下一页</button><button disabled={!canExport||dirty} onClick={()=>exportRows('ALL')}>导出全部</button><button disabled={!canExport||dirty||!selected.length} onClick={()=>exportRows('SELECTED')}>导出所选 {selected.length}</button></div>
 {view==='E1'&&<><div className="equipment-view-toolbar"><strong>设备甘特 · {focusDay===null?'日期总览':`小时刻度 ${date(focusDay,zero)}`}</strong><label>行高<select value={density} onChange={e=>setDensity(e.target.value)}><option value="fit">一屏总览</option><option value="compact">紧凑</option><option value="standard">标准</option></select></label><label>配色<select value={color} onChange={e=>setColor(e.target.value)}><option value="status">结果状态</option><option value="product">按产品</option></select></label>{focusDay!==null&&<button onClick={()=>setFocusDay(null)}>返回日期总览</button>}<span>点击日期看工作小时 · 点击节点查看计算分析</span></div><EquipmentGantt key={preferenceScope+':E1:'+page.queryFingerprint} api={api} query={query} fingerprint={page.queryFingerprint} analysisIdentity={identity} preferenceScope={preferenceScope} identity={tableIdentity} rows={page.records} from={day(applied.fromDate,zero)} to={day(applied.toDateInclusive,zero)+1} focusDay={focusDay} workingHours={workingHours} onDay={setFocusDay} density={density} color={color} onTask={locateTask} onResource={setRecord}/><div className="equipment-legend"><span><i className="equipment-legend-task"/>已排任务</span><span><i className="equipment-legend-stop"/>已知停机</span><span><i className="equipment-legend-wip"/>WIP 保留</span><small>短任务以详情中的准确时长为准</small></div></>}
 {view==='E2'&&<><div className="equipment-view-toolbar"><strong>需求交付甘特 · {focusDay===null?'日期总览':`小时刻度 ${date(focusDay,zero)}`}</strong><label>行高<select value={density} onChange={e=>setDensity(e.target.value)}><option value="fit">一屏总览</option><option value="compact">紧凑</option><option value="standard">标准</option></select></label><label>配色<select value={demandColor} onChange={e=>setDemandColor(e.target.value)}><option value="product">按产品</option><option value="status">排程状态</option></select></label>{focusDay!==null&&<button onClick={()=>setFocusDay(null)}>返回日期总览</button>}<span>按需求日筛选 · 点击日期看工作小时 · 点击工序看计算分析</span></div><DemandGantt onChartReady={restoreDeliveryPosition} key={preferenceScope+':E2:'+page.queryFingerprint+':'+applied.offset} api={api} query={query} fingerprint={page.queryFingerprint} analysisIdentity={identity} preferenceScope={preferenceScope} identity={tableIdentity} rows={page.records} from={day(applied.fromDate,zero)} to={day(applied.toDateInclusive,zero)+1} focusDay={focusDay} workingHours={workingHours} onDay={setFocusDay} density={density} color={demandColor} onTask={locateTask} onResource={setRecord}/><div className="equipment-legend"><span><i className="equipment-legend-task"/>真实工序（含关联半成品）</span><span className="demand-due-key">◆ 要求到货</span><span className="demand-arrival-key">◆ 计划到货</span><small>日期标记仅日期总览 · 工序限当前日期窗口 · 点击需求看规则与来源</small></div></>}
 {view==='E5'&&<><div className="equipment-view-toolbar"><MaterialStatusGuide/><strong>物料风险甘特 · {focusDay===null?'日期总览':`小时刻度 ${date(focusDay,zero)}`}</strong><label>行高<select value={density} onChange={e=>setDensity(e.target.value)}><option value="fit">一屏总览</option><option value="compact">紧凑</option><option value="standard">标准</option></select></label>{focusDay!==null&&<button onClick={()=>setFocusDay(null)}>返回日期总览</button>}<span>点击日期看工作小时 · 点击指标查看计算逻辑与明细</span></div><MaterialRiskGantt continuous={materialContinuous} onContinuous={setMaterialContinuous} canWrite={canWrite} key={preferenceScope+':E5:'+page.queryFingerprint+':'+applied.offset} api={api} query={query} fingerprint={page.queryFingerprint} analysisIdentity={identity} preferenceScope={preferenceScope} identity={tableIdentity} rows={page.records} from={day(applied.fromDate,zero)} to={day(applied.toDateInclusive,zero)+1} focusDay={focusDay} workingHours={workingHours} onDay={setFocusDay} density={density} onTask={locateTask} onOpen={setRecord}/><MaterialRiskLegend/></>}
 {view==='E3'&&<EquipmentLoadChart key={preferenceScope+':E3:'+page.queryFingerprint} preferenceScope={preferenceScope} identity={identity} api={api} query={query} fingerprint={page.queryFingerprint} observationDay={run.selection.currentDay} from={day(applied.fromDate,zero)} to={day(applied.toDateInclusive,zero)+1} onOpen={setRecord} onWindow={shiftLoadWindow} windowDisabled={dirty}/>}
 {view==='E4'&&<PersonnelToolChart key={preferenceScope+':E4:'+page.queryFingerprint} preferenceScope={preferenceScope} identity={identity} api={api} query={query} fingerprint={page.queryFingerprint} observationDay={run.selection.currentDay} from={day(applied.fromDate,zero)} to={day(applied.toDateInclusive,zero)+1} onOpen={setRecord}/>}
 <details className={'equipment-data-table'+(view==='E2'?' delivery-data-table':view==='E5'?' material-risk-data-table':'')} key={view} open={view==='E2'?deliveryDetailsOpen:!['E1','E3','E4','E5'].includes(view)} onToggle={view==='E2'?e=>setDeliveryDetailsOpen(e.currentTarget.open):undefined}><summary>{view==='E2'?'需求交付明细':view==='E5'?'物料风险明细':view==='E4'?'人员工装逐日明细':'原始记录表'} · {page.total} 条</summary><QueryTable key={preferenceScope+':'+view+':main'} id={preferenceScope+':equipment:'+view+':main'+(view==='E2'?':delivery-r3':view==='E5'?':material-risk-r5':'')} identity={tableIdentity} columns={page.columns} records={page.records} onOpen={setRecord} selected={selected} onSelected={setSelected} onVisible={setVisible} sort={applied.sort} direction={applied.direction} onSort={sort=>{const q={...applied,sort,direction:applied.sort===sort&&applied.direction==='asc'?'desc' as const:'asc' as const,offset:0};setDraft(q);setApplied(q);}}/></details>
 {!page.total&&<p>{run.result.tasks.length?'当前筛选没有匹配记录。':'本run无已排任务；请查需求交付及物料风险，未生成演示任务。'}</p>}
 {record&&identity&&view==='E5'&&record.materialSummary&&<MaterialRiskDetails metric="overview" canWrite={canWrite} api={api} identity={identity} tableIdentity={tableIdentity} query={query} fingerprint={page.queryFingerprint} node={{id:record.id,recordId:record.id,kind:'risk',resource:String(record.values.materialId||record.id)}} onClose={()=>setRecord(undefined)} onDetails={()=>{}} onTask={locateTask} preferenceScope={preferenceScope}/>}
 {record&&identity&&!(view==='E5'&&record.materialSummary)&&<EquipmentDrawer key={record.id+view} preferenceScope={preferenceScope} api={api} identity={identity} tableIdentity={tableIdentity} record={record} query={query} fingerprint={page.queryFingerprint} onClose={()=>setRecord(undefined)} onTask={locateTask} canWrite={canWrite} onDraft={onDraft} suggestion={view==='E5'?(run.result.suggestions||[]).find((s:any)=>record.values.sourceKind==='参考采购建议（未采用非实物）'&&record.values.suggestionId===s.id):undefined}/>}
 </>}
 </>}
 </section>;
}
export function demandDelivery(r:QueryRecord){return deliveryStatus(r.values);}
export async function loadDemandTimeline(api:QueryApi,identity:QueryIdentity,query:object,fingerprint:string,orderIds:string[],live=()=>true){
 const tasks:any[]=[],seen=new Set<string>(),visible=new Set(orderIds);let offset=0,total:number|undefined;
 if(!live())return undefined;
 if(!visible.size)return tasks;
 do{const r=await api(request('detail',{identity,query,queryFingerprint:fingerprint,table:'timeline',offset}));if(!live())return undefined;
  if(!sameQueryIdentity(identity,r.identity)||r.queryFingerprint!==fingerprint)throw Error('需求甘特冻结身份变化，请重新查询');
  if(!Array.isArray(r.tasks)||!Number.isSafeInteger(r.total)||r.total<0||total!==undefined&&total!==r.total)throw Error('需求甘特任务总数变化');total=r.total;
  for(const t of r.tasks){if(seen.has(t.id)||!(t.demandIds||[t.orderId]).some((id:string)=>visible.has(id))||!Number.isFinite(t.start)||!Number.isFinite(t.end)||t.end<=t.start)throw Error('需求甘特任务关联异常');seen.add(t.id);tasks.push(t);}
  if(r.nextOffset===null){if(tasks.length!==total)throw Error('需求甘特任务未完整加载');break;}
  if(!r.tasks.length||r.nextOffset!==offset+r.tasks.length||r.nextOffset>r.total)throw Error('需求甘特分页未前进');offset=r.nextOffset;
 }while(true);return tasks;
}
function DemandGantt(props:any){
 const [tasks,setTasks]=useState<any[]>(),[error,setError]=useState('');
 useEffect(()=>{let live=true;setTasks(undefined);setError('');loadDemandTimeline(props.api,props.analysisIdentity,props.query,props.fingerprint,props.rows.map((r:any)=>r.id),()=>live).then(r=>{if(live&&r)setTasks(r);}).catch(e=>{if(live)setError(e.message);});return()=>{live=false;};},[props.fingerprint,props.rows]);
 const tasksByOrder=useMemo(()=>{
  const groups=new Map<string,any[]>();
  for(const task of tasks||[])for(const id of task.demandIds||[task.orderId]){
   const group=groups.get(id);
   if(group)group.push(task);
   else groups.set(id,[task]);
  }
  return groups;
 },[tasks]);
 if(error)return <p role="alert">{error}</p>;
 if(!tasks)return <p role="status">正在加载本页需求在所选日期内的工序甘特…</p>;
 return <EquipmentGantt {...props} demand rows={props.rows.map((r:any)=>({...r,tasks:tasksByOrder.get(r.id)||[]}))}/>;
}
const metadata:ChartField[]=[{key:'id',label:'设备编号',fixed:true,width:80},{key:'name',label:'设备名称',width:150},{key:'group',label:'设备组',width:76}];
export function EquipmentGantt({rows,from,to,focusDay,workingHours,onDay,density,color,onTask,onResource,identity,preferenceScope,api,query,fingerprint,analysisIdentity,demand=false,onChartReady}:any){
 const chartColumns:ChartField[]=demand?[{key:'id',label:'需求编号',fixed:true,width:90},{key:'product',label:'成品编号/名称',width:156,multiline:true},{key:'customerInfo',label:'客户编号/名称',width:124,multiline:true},{key:'demandQuantity',label:'需求数量',width:76,multiline:true},{key:'demandDates',label:'需求日期',width:138,multiline:true},{key:'scheduleStatus',label:'排程状态',width:80},{key:'reason',label:'说明',width:300,wrap:true}]:[...metadata,{key:'taskCount',label:'真实任务数',width:80},{key:'wipCount',label:'WIP保留数',width:80}];
 const {visible,save}=useChartColumns(preferenceScope,demand?'E2-delivery-r3':'E1',chartColumns),[active,setActive]=useState<string>(),[analysisNode,setAnalysisNode]=useState<GanttNode>(),[hover,setHover]=useState<{task:any;anchor:HoverAnchor}>();
 const fieldLayout=chartFieldLayout(chartColumns,visible);
 const hoverId=useId();
 useEffect(()=>{if(!hover)return;const hide=()=>setHover(undefined);window.addEventListener('scroll',hide,true);window.addEventListener('resize',hide);return()=>{window.removeEventListener('scroll',hide,true);window.removeEventListener('resize',hide);};},[!!hover]);
 useEffect(()=>setHover(undefined),[fingerprint,focusDay,density]);
 function showHover(event:any,task:any){setHover({task,anchor:event.currentTarget.getBoundingClientRect()});}
 const chartContainer=useRef<HTMLDivElement>(null),[containerWidth,setContainerWidth]=useState<number>();
 useLayoutEffect(()=>{onChartReady?.();},[onChartReady]);
 useEffect(()=>{const element=chartContainer.current;if(!element)return;const resize=()=>setContainerWidth(element.clientWidth);resize();const observer=new ResizeObserver(resize);observer.observe(element);return()=>observer.disconnect();},[]);
 const [viewport,setViewport]=useState(()=>({width:typeof window==='undefined'?1440:window.innerWidth,height:typeof window==='undefined'?800:window.innerHeight}));
 useEffect(()=>{const resize=()=>setViewport({width:window.innerWidth,height:window.innerHeight});window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize);},[]);
 const scale=ganttTimeScale(from,to,focusDay,workingHours),{start,end,ticks}=scale,span=scale.minutes||1;
 const viewportHeight=viewport.height,viewportWidth=viewport.width;
 const rowHeight=density==='fit'?Math.max(16,Math.min(30,Math.floor((viewportHeight-335)/Math.max(1,rows.length)))):density==='compact'?28:42;
 const leftWidth=fieldLayout.width,availableWidth=containerWidth===undefined?viewportWidth-240-leftWidth:Math.max(0,containerWidth-leftWidth);
 const chartWidth=scale.hourly?Math.max(ticks.length*36,Math.min(Math.max(320,ticks.length*48),availableWidth),scale.minutes?0:320):Math.max(ticks.length*(demand?44:65),availableWidth);
 const gridStyle=ganttGridStyle(scale,chartWidth),x=(minute:number)=>scale.offset(minute)/span,range=(a:number,b:number)=>x(b)-x(a);
 const layouts=rows.map((r:any)=>{const tasks=(r.tasks||[]).filter((t:any)=>scale.visible(t.start,t.end)).sort((a:any,b:any)=>a.start-b.start||a.end-b.end||String(a.id).localeCompare(String(b.id)));const laneEnds:number[]=[],lanes=new Map<string,number>();for(const t of tasks){let lane=laneEnds.findIndex(value=>value<=t.start);if(lane<0)lane=laneEnds.length;laneEnds[lane]=t.end;lanes.set(t.id,lane);}const layers=(r.layers||[]).filter((l:any)=>scale.visible(l.start,l.end)).sort((a:any,b:any)=>a.start-b.start||a.end-b.end),layerEnds:number[]=[],layerLanes=new Map<string,number>();for(const l of layers){let lane=layerEnds.findIndex(value=>value<=l.start);if(lane<0)lane=layerEnds.length;layerEnds[lane]=l.end;layerLanes.set(l.kind+':'+l.id,lane);}const layerHeight=layerEnds.length*8,height=demand?Math.max(44,rowHeight,laneEnds.length*12+2):Math.max(rowHeight,laneEnds.length*6+2+layerHeight);return {tasks,lanes,height,layers,layerLanes,layerHeight,laneHeight:(height-2-layerHeight)/Math.max(1,laneEnds.length)};});
 const chartKey=(t:string,index:number)=>demand?index+':'+t:t;
 let rowTop=0;const taskMap=new Map<string,any>();layouts.forEach((layout:any,index:number)=>{layout.tasks.forEach((t:any)=>taskMap.set(chartKey(t.id,index),{...t,index,y:rowTop+1+(layout.lanes.get(t.id)+.5)*layout.laneHeight}));layout.top=rowTop;rowTop+=layout.height;});
 const nodeFor=(t:any):GanttNode=>({id:t.id,kind:'task',resource:demand?t.machine:rows[t.index].id,recordId:demand?rows[t.index].id:t.orderId});
 const selected=active?taskMap.get(active):undefined;
 return <><QueryColumns popover columns={chartColumns} value={visible} onChange={save}/>
 {selected&&<div className="equipment-selected-task" role="status"><strong>{selected.id}</strong><span>设备 {demand?selected.machine:rows[selected.index]?.id} · 需求 {(selected.demandIds||[selected.orderId]).join('、')} · {selected.productId} / {selected.label}</span><span>{time(selected.start,identity)}—{time(selected.end,identity)} · {Math.round((selected.end-selected.start)*100)/100} 分钟</span><button onClick={()=>setAnalysisNode(nodeFor(selected))}>任务明细与分析</button><button onClick={()=>onTask(selected.id)}>明细与来源</button><button onClick={()=>{setActive(undefined);setAnalysisNode(undefined);}}>取消高亮</button></div>}
 {scale.missingHours&&<p className="gantt-hours-note">本次运行未保存当天的班次起止，按完整日期显示。</p>}
 <div ref={chartContainer} className={'equipment-gantt chart-field-gantt '+density+(demand?' demand-gantt':'')} style={{'--chart-field-template':fieldLayout.template+' '+chartWidth+'px'} as React.CSSProperties} role="region" aria-label={(scale.hourly?'小时':'日期')+(demand?'需求交付甘特':'设备甘特')}>
 <EquipmentGanttAxis fields={chartColumns} visible={visible} scale={scale} onDay={onDay} width={chartWidth} dayZero={identity.dayZero}/>

 {rows.map((r:any,index:number)=>{const {tasks,lanes:laneById,laneHeight,height:height,layers,layerLanes,layerHeight,top}=layouts[index];const delivery=demand?demandDelivery(r):'';return <div className="equipment-resource" key={r.id} data-result-row={demand?r.id:undefined}>
 <ChartFieldCells columns={chartColumns} visible={visible} height={height} values={{...r.values,id:r.id,scheduleStatus:delivery,product:r.values.product??[r.values.productId||'-',r.values.productName||'-'].join('\n'),customerInfo:r.values.customerInfo??[r.values.customerId||'-',r.values.customer||'-'].join('\n'),demandQuantity:r.values.demandQuantity??[r.values.quantity??'-',r.values.unit||'-'].join('\n'),demandDates:r.values.demandDates??['最早 '+(r.values.earliestArrivalDate||'-'),'最晚 '+(r.values.latestArrivalDate||'-')].join('\n')}} onOpen={()=>onResource(r)} label={demand?`需求 ${r.id}，${delivery}，查看交付明细与规则`:`设备 ${r.id}，查看设备明细`}/>

 <div className="equipment-track" style={{width:chartWidth,height,...gridStyle}}>
 {layers.map((l:any)=><button key={l.kind+':'+l.id} className={(l.kind==='可知停机'?'equipment-stop':'equipment-wip')+(analysisNode?.id===l.id?' equipment-node-selected':'')} aria-label={`${l.kind} ${l.id}，${time(l.start,identity)} 至 ${time(l.end,identity)}`} onMouseEnter={e=>showHover(e,l)} onMouseLeave={()=>setHover(undefined)} onFocus={e=>showHover(e,l)} onBlur={()=>setHover(undefined)} aria-describedby={hover?.task.id===l.id?hoverId:undefined} onKeyDown={e=>{if(e.key==='Escape'&&hover){e.stopPropagation();setHover(undefined);}}} onClick={()=>{setHover(undefined);setActive(undefined);setAnalysisNode({id:l.id,kind:l.kind==='可知停机'?'stop':'wip',resource:r.id});}} style={{top:height-1-layerHeight+(layerLanes.get(l.kind+':'+l.id)||0)*8,height:7,padding:0,left:(x(l.start)*100)+'%',width:(range(l.start,l.end)*100)+'%'}}>{l.kind==='可知停机'?'停':'W'}</button>)}
 {selected&&<svg className="equipment-chain" viewBox={`0 0 1000 ${height}`} preserveAspectRatio="none" aria-label="真实前序连接">{tasks.filter((t:any)=>t.productionId===selected.productionId).map((t:any)=>{const previous=taskMap.get(chartKey(t.predecessor,index)),current=taskMap.get(chartKey(t.id,index));if(!previous||previous.productionId!==t.productionId||previous.end<start||previous.end>end||t.start<start||t.start>end)return null;const x1=x(previous.end)*1000,x2=x(t.start)*1000,y1=previous.y-top,y2=current.y-top;return <path key={t.id} d={`M ${x1} ${y1} H ${(x1+x2)/2} V ${y2} H ${x2}`} fill="none" stroke="#7c3aed" strokeWidth="2" vectorEffect="non-scaling-stroke"><title>{previous.id} → {t.id}</title></path>;})}</svg>}
 {tasks.map((t:any)=>{const width=range(t.start,t.end)*chartWidth,hue=[...String((demand?r.values.productId:t.productId)||'')].reduce((n:number,c:string)=>n+c.charCodeAt(0)*19,0)%360;return <button key={t.id} className={'equipment-task '+(selected&&t.productionId===selected.productionId?'equipment-chain-active':'')} style={{left:(x(t.start)*100)+'%',width:(range(t.start,t.end)*100)+'%',top:1+(laneById.get(t.id)||0)*laneHeight,height:Math.max(5,laneHeight-1),padding:0,minWidth:0,borderWidth:0,boxShadow:`inset 0 0 0 1px ${color==='product'?`hsl(${hue} 40% 48%)`:'#4d91bc'}`,...(color==='product'?{background:`hsl(${hue} 52% 90%)`,borderColor:`hsl(${hue} 40% 48%)`}:demand&&(r.values.status==='unplanned'||Number(r.values.lateDays)>0)?{background:'#fee2e2',color:'#991b1b'}:{})}} onMouseEnter={e=>showHover(e,t)} onMouseLeave={()=>setHover(undefined)} onFocus={e=>showHover(e,t)} onBlur={()=>setHover(undefined)} aria-describedby={hover?.task.id===t.id?hoverId:undefined} onKeyDown={e=>{if(e.key==='Escape'&&hover){e.stopPropagation();setHover(undefined);}}} aria-label={`任务 ${t.id}，${demand?r.id:(t.demandIds||[t.orderId]).join('、')}，${t.label}，${time(t.start,identity)} 至 ${time(t.end,identity)}`} aria-pressed={active===chartKey(t.id,index)} onClick={()=>{setHover(undefined);setActive(chartKey(t.id,index));setAnalysisNode(nodeFor(taskMap.get(chartKey(t.id,index)))); }}>{height>=20&&width>=85?`${t.productId} · ${t.label}`:width>=42?t.id:''}</button>;})}
 {demand&&<>{focusDay===null&&[{key:'due',value:r.values.latestArrivalDate||r.values.requiredDate,label:r.values.latestArrivalDate?'最晚要求到货':'需求日期'},{key:'arrival',value:r.values.arrivalDate,label:'计划到货'}].map(m=>{if(!m.value)return null;const point=(day(m.value,identity.dayZero)+.5)*1440;if(point<start||point>=end)return null;return <button key={m.key} className={'demand-milestone demand-'+m.key} style={{left:(x(point)*100)+'%'}} title={`${r.id} · ${m.label} ${m.value}（日期标记，不表示具体时刻）`} aria-label={`${r.id} ${m.label} ${m.value}`} onClick={()=>onResource(r)}><span>◆</span></button>;})}{!!scale.minutes&&!tasks.length&&<button className="demand-empty" onClick={()=>onResource(r)} title={r.values.reason||'查看冻结交付明细'}>{r.values.status==='unplanned'?`${delivery} · 查看说明`:Number(r.values.taskCount)>0?`当前${scale.hourly?'时段':'日期'}内无工序 · 点击查看交付明细`:'无新增工序 · 查看库存/在制供给与交付依据'}</button>}</>}

 </div></div>;})}
 </div>
 {hover&&<DemandTaskHover id={hoverId} task={hover.task} identity={identity} anchor={hover.anchor}/>}
 {analysisNode&&analysisNode.kind==='task'&&<DemandTaskDetails api={api} identity={analysisIdentity} tableIdentity={identity} query={query} fingerprint={fingerprint} node={analysisNode} preferenceScope={preferenceScope} onClose={()=>setAnalysisNode(undefined)} onSelect={node=>{if(!demand&&!taskMap.has(node.id)){onTask(node.id);return;}setActive(node.id);setAnalysisNode(node);}} onTask={onTask} onDemand={()=>{const row=rows.find((r:any)=>r.id===(demand?analysisNode.recordId:analysisNode.resource));setAnalysisNode(undefined);if(row)onResource(row);}} contextLabel={demand?'需求交付明细':'设备关联明细'}/>}
 {analysisNode&&!demand&&analysisNode.kind!=='task'&&<EquipmentLayerDetails api={api} identity={analysisIdentity} query={query} fingerprint={fingerprint} node={analysisNode} onClose={()=>setAnalysisNode(undefined)} onDetails={()=>{setAnalysisNode(undefined);if(analysisNode.kind==='task')onTask(analysisNode.id);else onResource(rows.find((r:any)=>r.id===analysisNode.resource));}}/>}
 </>;
}

function EquipmentDrawer({preferenceScope,api,identity,tableIdentity,record,query,fingerprint,onClose,onTask,canWrite,onDraft,suggestion}:any){const [tab,setTab]=useState('record'),[offset,setOffset]=useState(0),[data,setData]=useState<any>(),[error,setError]=useState('');const close=useRef<HTMLButtonElement>(null);
 useEffect(()=>{const previous=document.activeElement as HTMLElement;close.current?.focus();return()=>previous?.focus?.();},[]);
 useEffect(()=>{let live=true;setData(undefined);setError('');api(request('detail',{identity,query,queryFingerprint:fingerprint,id:record.id,table:tab,offset})).then((r:any)=>{if(!live)return;if(!sameQueryIdentity(identity,r.identity)||r.queryFingerprint!==fingerprint)throw Error('抽屉冻结身份不一致');setData(r);}).catch((e:Error)=>{if(live)setError(e.message);});return()=>{live=false;};},[record.id,tab,offset,identity.fingerprint,fingerprint]);
 return <aside className="qr-drawer" role="dialog" aria-modal="true" aria-label={'任务组成与来源 '+record.id} onKeyDown={e=>{if(e.key==='Escape')onClose();if(e.key==='Tab'){const es=Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),summary,input'));if(e.shiftKey&&document.activeElement===es[0]){e.preventDefault();es[es.length-1]?.focus();}else if(!e.shiftKey&&document.activeElement===es[es.length-1]){e.preventDefault();es[0]?.focus();}}}}><header><h3>{record.id} · 明细</h3><button ref={close} onClick={onClose}>关闭明细</button></header><nav>{[['record','任务/对象明细'],['rules','处理规则说明'],['chain','前后工序'],['resources','资源需求'],['basis','日历与计算依据'],['risk','物料风险'],['sources','数据来源'],['parameters','有效参数']].map(([id,label])=><button key={id} aria-pressed={tab===id} onClick={()=>{setTab(id);setOffset(0);}}>{label}</button>)}</nav>{suggestion&&<SuggestionDraftAction suggestion={suggestion} canWrite={canWrite} onDraft={onDraft}/>} {error&&<p role="alert">{error}</p>}{data&&<>{tab==='record'&&<section className="equipment-rule-summary" aria-label="本对象处理规则"><p>{data.explanationNote}</p>{data.explanations?.map((e:any,i:number)=><details key={i} open={data.explanationTotal===1}><summary>{e.need} · {e.title}</summary><WorkbookFindingExplanation explanation={e}/></details>)}{data.explanationTotal>0&&<button onClick={()=>{setTab('rules');setOffset(0);}}>查看全部处理规则（{data.explanationTotal}）</button>}</section>}{tab==='rules'&&<p>{data.explanationNote}</p>}{tab==='rules'?<WorkbookRuleDetails explanations={data.ruleDetails||[]}/>:<QueryTable key={tab} id={preferenceScope+':equipment:'+query.view+':drawer:'+tab} identity={tableIdentity} columns={data.columns} records={data.records}/>}<div className="qr-actions"><button disabled={!offset} onClick={()=>setOffset(Math.max(0,offset-100))}>上一页明细</button><span>{data.total}条</span><button disabled={data.nextOffset===null} onClick={()=>setOffset(data.nextOffset)}>下一页明细</button></div>{data.links?.map((l:any)=><button key={l.id} onClick={()=>onTask(l.id)}>定位真实前后序 {l.label}</button>)}</>}</aside>;
}

export function SuggestionDraftAction({suggestion,canWrite,onDraft}:{suggestion:any;canWrite:boolean;onDraft?:(suggestion:any)=>void}){return <div className="qr-actions"><span>采购参考建议，尚未作为供给；复制后需显式纳入新试算。</span><button disabled={!canWrite||!onDraft} onClick={()=>onDraft?.(suggestion)}>复制为模拟草稿</button></div>;}
