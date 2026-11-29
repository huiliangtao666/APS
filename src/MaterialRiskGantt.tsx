import {useEffect,useRef,useState} from 'react';
import {QueryColumns} from './QueryReportsControls';
import {EquipmentGanttAxis,useChartColumns,ChartFieldCells,chartFieldLayout,type ChartField} from './EquipmentChartControls';
import {type GanttNode} from './EquipmentNodeAnalysis';
import {MaterialRiskDetails} from './MaterialRiskDetails';
import {materialRiskLegendItems} from './MaterialRiskLegend';
import {queryValue,type QueryApi,type QueryIdentity,type QueryRecord} from './QueryReportsTypes';
import './MaterialRiskGantt.css';
import {MaterialRiskMetricCells,materialIndicatorColumns,type MaterialMetric} from './MaterialRiskMetricCells';
import {ganttTimeScale,ganttGridStyle,type WorkingHours} from './lib/gantt-time-scale';
import {MaterialDailyBars,MaterialDailyLegend,type DailyFocus} from './MaterialDailyBars';
type RiskEvent={sourceId?:string;milestone?:boolean;provisional?:boolean;basis?:string;metric?:MaterialMetric;phase?:'start'|'finish';unknownAt?:boolean;unknownEnd?:boolean;carry?:boolean;actualStart?:number;issue?:boolean;quantity?:number|null;unit?:string|null;lane?:number;key:string;label:string;at:number;end:number|null;precision:'day'|'minute';tone:string};
type Timeline={materialId:string|null;materialName:string|null;category:string;quantity:number|null;unit:string|null;events:RiskEvent[];missing:string[]};
const amount=(t:Timeline)=>t.quantity===null?'未提供':`${t.quantity}${t.unit?' '+t.unit:'（单位未提供）'}`;
const eventSpan=(e:RiskEvent)=>e.milestone?({start:Math.floor(e.at/1440)*1440,end:(Math.floor(e.at/1440)+1)*1440}):({start:e.precision==='day'&&e.end===null?Math.floor(e.at/1440)*1440:e.at,end:e.end??(e.precision==='day'?(Math.floor(e.at/1440)+1)*1440:e.at)});
export function riskEventVisible(e:RiskEvent,start:number,end:number){if(e.unknownAt||e.carry)return true;const span=eventSpan(e);return span.end===span.start?span.start>=start&&span.start<end:span.start<end&&span.end>start;}
// Reserve one lane for each purchase/production record, including both endpoints.
// Unrelated records with overlapping lifetimes stay on separate lanes.
export function materialEventLanes(events:RiskEvent[],start:number,end:number,placeholderStart=start){
 const indices=new Map<number,number>(),spans=new Map<number,{start:number;end:number}>();
 const groups=new Map<string,{kind:number;entries:{i:number;span:{start:number;end:number}}[]}>();
 events.forEach((e,i)=>{
  const span=e.unknownAt||e.carry?{start:placeholderStart,end:placeholderStart+(end-start<=1440?60:1440)}:eventSpan(e);
  spans.set(i,span);
  const match=e.phase?e.key.match(/^(purchase|production)-(?:start|arrival|end):(.+)$/):null;
  const key=match?JSON.stringify([match[1],e.sourceId??match[2]]):'event:'+i;
  const group=groups.get(key)??{kind:e.lane??0,entries:[]};
  group.kind=Math.min(group.kind,e.lane??0);group.entries.push({i,span});groups.set(key,group);
 });
 const items=[...groups.values()].map(g=>({...g,start:Math.min(...g.entries.map(x=>x.span.start)),end:Math.max(...g.entries.map(x=>Math.max(x.span.end,x.span.start+1)))}));
 const kinds=[...new Set(items.map(g=>g.kind))].sort((a,b)=>a-b);let lanes=0;
 for(const kind of kinds){const ends:number[]=[];
  for(const g of items.filter(g=>g.kind===kind).sort((a,b)=>a.start-b.start)){
   const left=Math.max(start,g.start),right=Math.min(end,g.end);let lane=ends.findIndex(last=>last<=left);if(lane<0)lane=ends.length;ends[lane]=right;
   for(const x of g.entries)indices.set(x.i,lanes+lane);
   // Same-day start and finish share the row and split the date cell.
   const sameCell=new Map<string,typeof g.entries>();
   for(const x of g.entries){const key=JSON.stringify(x.span),list=sameCell.get(key)??[];list.push(x);sameCell.set(key,list);}
   for(const list of sameCell.values())if(list.length>1)list.sort((a,b)=>(events[a.i].phase==='start'?0:1)-(events[b.i].phase==='start'?0:1)).forEach((x,i)=>{
    const width=(x.span.end-x.span.start)/list.length;
    if(width>0)spans.set(x.i,{start:x.span.start+i*width,end:x.span.start+(i+1)*width});
   });
  }
  lanes+=ends.length;
 }
 return {indices,spans,lanes:Math.max(1,lanes)};
}
const legacyColumns:ChartField[]=[{key:'id',label:'记录编号',fixed:true,width:116},{key:'materialId',label:'物料编号',width:84},{key:'materialName',label:'物料名称',width:170},{key:'kind',label:'记录类型',width:92},{key:'quantity',label:'本记录数量',width:92},{key:'unit',label:'单位',width:58},{key:'need',label:'需求 / 在制',width:94}];
const kindName=(kind:string)=>({shortage:'净缺口',finding:'运行问题',allocation:'供给分配',suggestion:'采购参考'}[kind]||kind);
export function MaterialRiskGantt({rows,from,to,focusDay,workingHours,onDay,density,onTask,onOpen,identity,analysisIdentity,preferenceScope,api,query,fingerprint,canWrite=false,continuous:continuousProp,onContinuous}:{continuous?:boolean;onContinuous?:(value:boolean)=>void;canWrite?:boolean;rows:QueryRecord[];from:number;to:number;focusDay:number|null;workingHours?:WorkingHours;onDay:(day:number)=>void;density:string;onTask:(id:string)=>void;onOpen:(r:QueryRecord)=>void;identity:QueryIdentity;analysisIdentity:QueryIdentity;preferenceScope:string;api:QueryApi;query:object;fingerprint:string}){
 const summaryMode=(query as {materialSummary?:boolean}).materialSummary===true,columns:ChartField[]=summaryMode?materialIndicatorColumns:legacyColumns;
 const {visible,save}=useChartColumns(preferenceScope,summaryMode?'E5-material-r7':'E5',columns,{material:['materialId','materialName'],quantity:['quantity','unit']}),[active,setActive]=useState<string>(),[node,setNode]=useState<GanttNode>(),[metric,setMetric]=useState<MaterialMetric>('overview'),[localContinuous,setLocalContinuous]=useState(false),[daily,setDaily]=useState<DailyFocus>();
 const container=useRef<HTMLDivElement>(null),[size,setSize]=useState({width:1000,height:800});
 useEffect(()=>{const resize=()=>setSize({width:container.current?.clientWidth||1000,height:window.innerHeight});resize();const observer=new ResizeObserver(resize);if(container.current)observer.observe(container.current);window.addEventListener('resize',resize);return()=>{observer.disconnect();window.removeEventListener('resize',resize);};},[]);
 const fieldLayout=chartFieldLayout(columns,visible);
 const continuous=continuousProp??localContinuous,scale=ganttTimeScale(from,to,focusDay,workingHours),{start,end,ticks}=scale;
 const continuousMode=summaryMode&&continuous&&!scale.hourly,span=scale.minutes||1,placeholderStart=ticks[0]?.at??start;
 const chartWidth=Math.max(ticks.length*(scale.hourly?36:44),size.width-fieldLayout.width,scale.minutes?0:320),gridStyle=ganttGridStyle(scale,chartWidth),baseHeight=density==='fit'?Math.max(22,Math.min(30,Math.floor((size.height-345)/Math.max(1,rows.length)))):density==='compact'?28:42;
 const selected=rows.find(r=>r.id===active);
 const nodeFor=(r:QueryRecord):GanttNode=>({id:r.id,kind:'risk',resource:String(r.values.materialId||r.need||r.id),recordId:r.id});
 function openMetric(r:QueryRecord,value:MaterialMetric){setActive(r.id);setDaily(undefined);setMetric(value);setNode(nodeFor(r));}
 function openDaily(r:QueryRecord,value:DailyFocus){setActive(r.id);setDaily(value);setMetric('overview');setNode(nodeFor(r));}
 const modeControl=summaryMode&&!scale.hourly&&<label className="material-continuous-toggle"><input type="checkbox" checked={continuous} onChange={e=>{if(onContinuous)onContinuous(e.target.checked);else setLocalContinuous(e.target.checked);setNode(undefined);}}/>连续显示</label>;
 const pointTime=(n:number,precision:string)=>precision==='day'?new Date(Date.parse(identity.dayZero+'T00:00:00Z')+Math.floor(n/1440)*86400000).toISOString().slice(0,10):queryValue(n,{key:'start',label:'时刻',format:'instant',timeUnit:'minute'},identity);
 return <><div className="material-field-controls"><QueryColumns popover columns={columns} value={visible} onChange={save}/>{modeControl}</div>
 {selected&&<div className="equipment-selected-task material-mode-row" role={selected?'status':undefined}>{selected&&<><strong>{summaryMode?String(selected.values.materialId||'未关联物料'):selected.id}</strong><span>{summaryMode?String(selected.values.materialName||selected.values.materialId||'未关联物料'):String(selected.values.sourceKind)+' · '+String(selected.values.materialId||'未指定物料')+' · 需求/在制 '+String(selected.need||'未提供')}</span><button onClick={()=>openMetric(selected,'overview')}>{summaryMode?'查看总览与明细':'基本信息与受影响需求'}</button>{!summaryMode&&<button onClick={()=>onOpen(selected)}>明细与来源</button>}{typeof selected.values.taskId==='string'&&<button onClick={()=>onTask(selected.values.taskId as string)}>定位关联任务</button>}<button onClick={()=>{setActive(undefined);setNode(undefined);}}>取消高亮</button></>}</div>}
 {scale.missingHours&&<p className="gantt-hours-note">本次运行未保存当天的班次起止，按完整日期显示。</p>}
 <div ref={container} className={'equipment-gantt chart-field-gantt risk-gantt '+density} style={{'--chart-field-template':fieldLayout.template+' '+chartWidth+'px'} as React.CSSProperties} role="region" aria-label={(scale.hourly?'小时':'日期')+'物料风险甘特'}>
 <EquipmentGanttAxis fields={columns} visible={visible} scale={scale} onDay={onDay} width={chartWidth} dayZero={identity.dayZero}/>
 {rows.map(r=>{const t=r.timeline as Timeline|undefined,events=(t?.events||[]).filter(e=>{const interval=eventSpan(e);return e.unknownAt||e.carry?scale.minutes>0:scale.visible(interval.start,interval.end);}),layout=materialEventLanes(events,start,end,placeholderStart),provisionalEvents=events.filter(e=>e.provisional&&e.phase==='finish'),provisionalLayout=materialEventLanes(provisionalEvents,start,end),estimateBand=continuousMode&&provisionalEvents.length?provisionalLayout.lanes*9:0,lanes=summaryMode?layout.lanes:Math.max(1,events.length),height=summaryMode?Math.max(continuousMode?40:density==='standard'?40:32,lanes*7+2)+estimateBand:Math.max(baseHeight,lanes*13+2),laneHeight=(height-2)/lanes,kind=r.id.split(':')[0],category=r.values.sourceKind==='条件供给分配'?'条件供给':kindName(kind);
 const related=selected&&selected.need&&selected.need===r.need;
 return <div className={'equipment-resource '+(related?'risk-related':'')} key={r.id}>
 {summaryMode?<MaterialRiskMetricCells values={r.values} visible={visible} height={height} onOpen={metric=>openMetric(r,metric)}/>:<ChartFieldCells columns={columns} visible={visible} height={height} values={summaryMode?r.values:{id:r.id,materialId:t?.materialId??r.values.materialId,materialName:t?.materialName,kind:category,quantity:t?.quantity,unit:t?.unit,need:r.need}} onOpen={()=>{setActive(r.id);setNode(nodeFor(r));}} label={`${summaryMode?'物料 '+(r.values.materialId||'未关联物料'):r.id+' '+r.values.sourceKind}，查看物料风险明细`}/>}

 <div className="equipment-track" style={{width:chartWidth,height,...gridStyle}}>
 {continuousMode?<MaterialDailyBars data={r.continuous as any} from={start/1440} to={end/1440} width={chartWidth} height={height-estimateBand} zero={identity.dayZero} material={String(r.values.materialId||'-')} unit={String(r.values.unit||t?.unit||'')} onOpen={value=>openDaily(r,value)}/>:null}{(continuousMode?provisionalEvents:events).map((event,i)=>{const eventData=t?{...t,quantity:event.quantity===undefined?t.quantity:event.quantity,unit:event.unit===undefined?t.unit:event.unit}:undefined;
 const interval=summaryMode||event.unknownAt||event.carry?(continuousMode?provisionalLayout:layout).spans.get(i)!:eventSpan(event);
 const point=interval.start===interval.end,left=scale.offset(interval.start)/span*100,width=point?8:(scale.offset(interval.end)-scale.offset(interval.start))/span*chartWidth;
 if(!point&&width<=0)return null;
 const label=`${r.id} · ${event.label} · ${event.unknownAt?(event.phase==='finish'?'到货/完工日期依据不足':'发起日期未保存')+'（左侧为待办占位，不代表首日发生）':event.carry&&event.actualStart!==undefined?'已开工，原开始 '+pointTime(event.actualStart,event.precision):pointTime(event.at,event.precision)}${event.end===null?'':' — '+pointTime(event.end,event.precision)+'（结束不含）'} · ${eventData?amount(eventData):'未提供'}${event.provisional?'；？表示该到货/完工日期按最小周期推算，尚未确认':''}${event.basis?'；依据：'+event.basis:''}${event.precision==='day'&&!event.unknownAt?'；仅按日期定位，不代表全天缺料':''}`;
 return <button key={event.key} className={'risk-node risk-'+event.tone+(point?' risk-point':'')+(event.provisional?' risk-provisional':'')+(event.unknownAt?' risk-todo':'')+(active===r.id?' equipment-node-selected':'')} aria-label={label} title={`${materialRiskLegendItems.find(([tone])=>tone===event.tone)?.[1]??event.label} · ${eventData?amount(eventData):'未提供'}`} style={{left:left+'%',width,top:continuousMode?height-estimateBand+provisionalLayout.indices.get(i)!*9:1+(summaryMode?layout.indices.get(i)!:i)*laneHeight,height:continuousMode?8:Math.max(4,laneHeight-1),lineHeight:(continuousMode?8:laneHeight-1)+'px',fontSize:continuousMode||laneHeight<11?7:10,...(point?{transform:'translateX(-50%)'}:{})}} onClick={()=>openMetric(r,event.metric??(summaryMode?(/在途/.test(event.label)?'transit':/生产|制造|完工/.test(event.label)?'production':/采购|补料|补货|缺口|供给分配/.test(event.label)?'pending':event.tone==='stock'||event.tone==='expiry'?'stockAvailable':'risk'):'overview'))}>{point?'◆':eventData&&eventData.quantity!==null?(event.phase==='start'?'始 ':event.phase==='finish'?'终 ':event.issue?'! ':'')+amount(eventData)+(event.phase==='finish'&&event.provisional?' ?':''):event.issue?'!':event.phase==='finish'&&event.provisional?'？':width>65?event.label:''}</button>;
 })}
 {!continuousMode&&!!scale.minutes&&!events.length&&<button className="risk-undated" title={t?.missing.join('；')} onClick={()=>openMetric(r,'overview')}>{summaryMode?`本${scale.hourly?'工作时段':'窗口'}无事件 · 查看总览`:t?.events.length?'本窗口外有事件 · 查看记录':'时点未保存 · 查看原因与依据'}</button>}
 </div></div>;
 })}
 </div>
 {continuousMode&&<><MaterialDailyLegend/><small className="material-estimate-note">带？的到货／完工为未确认周期推算，单列在行底部，不计入连续可用余额。</small></>}
 {node&&<MaterialRiskDetails daily={daily} metric={summaryMode?metric:undefined} canWrite={canWrite} key={node.id+metric+JSON.stringify(daily)} api={api} identity={analysisIdentity} tableIdentity={identity} query={query} fingerprint={fingerprint} node={node} onTask={onTask} preferenceScope={preferenceScope} onClose={()=>setNode(undefined)} onDetails={()=>{setNode(undefined);const record=rows.find(r=>r.id===node.recordId);if(record)onOpen(record);}}/>}
 </>;
}
