import {useState,type CSSProperties} from 'react';
import type {QueryColumn} from './QueryReportsTypes';
import type {GanttTimeScale} from './lib/gantt-time-scale';
import './EquipmentChartControls.css';
export type ChartField=QueryColumn&{width:number;multiline?:boolean;wrap?:boolean};
type Aliases=Record<string,string[]>;
export function normalizeChartColumns(columns:QueryColumn[],value:unknown,aliases:Aliases={}){
 if(!Array.isArray(value))return columns.map(c=>c.key);
 const keys=new Set(value.filter(v=>typeof v==='string').flatMap(key=>aliases[key]||[key]));
 return columns.filter(c=>c.fixed||keys.has(c.key)).map(c=>c.key);
}
export function chartFieldLayout(columns:ChartField[],visible:string[]){const fields=columns.filter(c=>c.fixed||visible.includes(c.key));return {fields,width:fields.reduce((n,c)=>n+c.width,0),template:fields.map(c=>c.width+'px').join(' ')};}
export function chartFieldText(value:unknown){return value===null||value===undefined||value===''?'—':String(value);}
export function ChartFieldCells({columns,visible,values={},height,header=false,onOpen,label}:{columns:ChartField[];visible:string[];values?:Record<string,unknown>;height?:number;header?:boolean;onOpen?:()=>void;label?:string}){
 return <>{chartFieldLayout(columns,visible).fields.map((c,i)=>{const text=header?c.label:chartFieldText(values[c.key]),props={'data-chart-field':c.key,'data-chart-header':header?'true':undefined,className:'chart-field-cell'+(i===0?' chart-field-id':'')+(!header&&c.multiline?' chart-field-multiline':'')+(!header&&c.wrap?' chart-field-wrap':''),title:text,style:{height} as CSSProperties},content=!header&&c.multiline?<span className="chart-field-lines">{text.split('\n').map((line,i)=><span key={i}>{line}</span>)}</span>:!header&&c.wrap?<span className="chart-field-explanation">{text}</span>:text;return !header&&i===0&&onOpen?<button {...props} key={c.key} type="button" aria-label={label} onClick={onOpen}>{content}</button>:<span {...props} key={c.key}>{content}</span>;})}</>;
}
export function ChartTableFields({columns,visible,values={},header=false}:{columns:ChartField[];visible:string[];values?:Record<string,unknown>;header?:boolean}){
 return <>{chartFieldLayout(columns,visible).fields.map((c,i)=>{const text=header?c.label:chartFieldText(values[c.key]),props={'data-chart-field':c.key,title:text,style:{width:c.width,minWidth:0,maxWidth:c.width}};return header?<th {...props} scope="col" key={c.key}>{text}</th>:i===0?<th {...props} scope="row" key={c.key}>{text}</th>:<td {...props} key={c.key}>{text}</td>;})}</>;
}
export function useChartColumns(scope:string,view:string,columns:QueryColumn[],aliases:Aliases={}){
 const key='aps-equipment-chart:r2:'+scope+':'+view,legacy='aps-equipment-chart:r1:'+scope+':'+view;
 const [visible,setVisible]=useState<string[]>(()=>{try{const saved=localStorage.getItem(key);return saved!==null?normalizeChartColumns(columns,JSON.parse(saved)):normalizeChartColumns(columns,JSON.parse(localStorage.getItem(legacy)||'null'),aliases);}catch{}return columns.map(c=>c.key);});
 function save(value:string[]){const next=normalizeChartColumns(columns,value);setVisible(next);try{localStorage.setItem(key,JSON.stringify(next));}catch{}}
 return {visible,save};
}
export function chartDate(day:number,zero:string){return new Date(Date.parse(zero+'T00:00:00Z')+day*86400000).toISOString().slice(0,10);}
export function EquipmentGanttAxis({fields,visible=[],scale,onDay,width,dayZero}:{fields:ChartField[];visible?:string[];scale:GanttTimeScale;onDay:(day:number)=>void;width:number;dayZero:string}){
 return <div className="equipment-axis"><ChartFieldCells columns={fields} visible={visible} header/><div style={{width}}>
  {scale.ticks.map(tick=>{
   const style={left:scale.offset(tick.at)/scale.minutes*100+'%',width:(tick.until-tick.at)/scale.minutes*100+'%'};
   if(scale.hourly)return <span key={tick.at} className={'gantt-hour-tick'+(tick.gap?' gantt-shift-gap':'')} style={style} title={tick.gap?'此处略去非工作时段':undefined}>{tick.label}</span>;
   const day=tick.at/1440,date=chartDate(day,dayZero);
   return <button key={day} style={style} onClick={()=>onDay(day)} title={'点击查看 '+date+' 的小时刻度'}>{date.slice(5).replace('-','.')}</button>;
  })}
  {!scale.minutes&&<span className="gantt-hours-empty">当天无工厂工作时段</span>}
 </div></div>;
}
