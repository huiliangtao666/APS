import {capacityNumber as num} from './CapacityDialog';
import {useEffect,useRef,useState} from 'react';
export function ScheduleCapacityChart({days,day,disabled,onDayChange}:{days:any[];day:number;disabled:boolean;onDayChange:(day:number)=>void}){
 const scroll=useRef<HTMLDivElement>(null),[availableWidth,setAvailableWidth]=useState(0);
 useEffect(()=>{if(!scroll.current||typeof ResizeObserver==='undefined')return;const observer=new ResizeObserver(entries=>{const next=Math.floor(entries[0].contentRect.width);setAvailableWidth(old=>old===next?old:next);});observer.observe(scroll.current);return()=>observer.disconnect();},[]);
 const width=Math.max(760,availableWidth,days.length*46+100),height=244,left=60,right=width-48,top=30,bottom=202,step=(right-left)/Math.max(1,days.length);
 const kgMax=Math.max(1,...days.map(d=>Number.isFinite(d.capacityKg)?d.capacityKg:0)),kgStep=Math.max(.001,Math.pow(10,Math.floor(Math.log10(kgMax/4)))),kgTop=Math.ceil(kgMax/(kgStep*4))*kgStep*4,pressureTop=Math.max(4,Math.ceil(Math.max(0,...days.map(d=>d.pressure))/4)*4);
 const x=(i:number)=>left+step*(i+.5),y=(value:number,max:number)=>bottom-(bottom-top)*value/max;
 return <section className="capacity-panel schedule-capacity-chart" aria-label="每日产能上限与资源压力">
  <header><h4>当日产能上限与资源压力</h4><small><i className="schedule-chart-kg"/>产能上限（左轴：kg/日） <i className="schedule-chart-pressure"/>资源压力项（右轴：项）</small></header>
  <div className="schedule-capacity-chart-scroll" ref={scroll}><svg viewBox={`0 0 ${width} ${height}`} style={{minWidth:width,height}} role="group" aria-label="柱状图为当日产能上限，点折线为资源压力项；点击日期更新下方分析">
   <text x={left} y={15}>kg/日</text><text x={right} y={15} textAnchor="end">项</text>
   {[0,1,2,3,4].map(i=><g key={i}><line x1={left} x2={right} y1={y(i,4)} y2={y(i,4)} stroke="#e4ecf2"/><text x={left-8} y={y(i,4)+4} textAnchor="end">{num(kgTop*i/4)}</text><text x={right+8} y={y(i,4)+4}>{pressureTop*i/4}</text></g>)}
   {days.map((d,i)=>{const known=Number.isFinite(d.capacityKg),value=known?d.capacityKg:0;return <g key={d.day} className="schedule-chart-day" role="button" tabIndex={disabled?-1:0} aria-disabled={disabled} aria-pressed={d.day===day} aria-label={d.date+' 产能上限 '+(known?num(value)+' kg/日':'-')+'，资源压力 '+d.pressure+' 项'} onClick={()=>{if(!disabled)onDayChange(d.day);}} onKeyDown={e=>{if(!disabled&&['Enter',' '].includes(e.key)){e.preventDefault();onDayChange(d.day);}}}>
    <title>{d.date+'：产能上限 '+(known?num(value)+' kg/日':'-（'+(d.capacityError||'资料不完整')+'）')+'；资源压力 '+d.pressure+' 项；'+d.taskCount+' 项开工'}</title>
    <rect x={left+step*i} y={top-7} width={step} height={bottom-top+35} fill={d.day===day?'#eef6fa':'transparent'}/>
    <rect x={x(i)-Math.min(15,step*.3)} y={y(value,kgTop)} width={Math.min(30,step*.6)} height={bottom-y(value,kgTop)} rx={2} fill={d.day===day?'#185b77':'#4f8db5'}/>
    {known&&<text x={x(i)} y={y(value,kgTop)-5} textAnchor="middle">{num(value)}</text>}
    {!known&&<text x={x(i)} y={bottom-5} textAnchor="middle">-</text>}
    <text x={x(i)} y={bottom+19} textAnchor="middle">{d.date.slice(5)}</text>
   </g>;})}
   <polyline points={days.map((d,i)=>`${x(i)},${y(d.pressure,pressureTop)}`).join(' ')} fill="none" stroke="#bb7a27" strokeWidth={2} pointerEvents="none"/>
   {days.map((d,i)=><circle key={d.day} cx={x(i)} cy={y(d.pressure,pressureTop)} r={d.day===day?4:3} fill="#bb7a27" stroke="white" pointerEvents="none"/>)}
  </svg></div><p>上限按本运行物料配比及当日有效参数计算，不扣当前任务占用；压力项来自实际排产负荷。点击日期查看下方汇总和措施。</p>
 </section>;
}
