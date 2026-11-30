export type MinuteWindow={start:number;end:number};
export type WorkingHours=Record<number,MinuteWindow[]>;

const minuteLabel=(minute:number)=>`${String(Math.floor(minute/60)).padStart(2,'0')}:${String(minute%60).padStart(2,'0')}`;

export function ganttTimeScale(from:number,to:number,focusDay:number|null,workingHours?:WorkingHours){
 const hourly=focusDay!==null;
 const start=(focusDay??from)*1440,end=(focusDay===null?to:focusDay+1)*1440;
 const frozenHours=focusDay===null?undefined:workingHours?.[focusDay];
 const workWindows:MinuteWindow[]=[];
 for(const window of (frozenHours??[{start,end}]).slice().sort((a,b)=>a.start-b.start)){
  const a=Math.max(start,window.start),b=Math.min(end,window.end);
  if(!Number.isFinite(a)||!Number.isFinite(b)||a>=b)continue;
  const last=workWindows[workWindows.length-1];
  if(last&&a<=last.end)last.end=Math.max(last.end,b);
  else workWindows.push({start:a,end:b});
 }
 const minutes=workWindows.reduce((sum,window)=>sum+window.end-window.start,0);
 const ticks=workWindows.flatMap((window,index)=>{
  const step=hourly?60:1440,items=[];
  for(let at=window.start;at<window.end;){
   const until=Math.min(window.end,(Math.floor(at/step)+1)*step);
   items.push({at,until,label:hourly?minuteLabel(at-start):'',gap:index>0&&at===window.start});
   at=until;
  }
  return items;
 });
 function offset(time:number){
  return workWindows.reduce((sum,window)=>sum+Math.max(0,Math.min(time,window.end)-window.start),0);
 }
 function visible(a:number,b:number){
  return workWindows.some(window=>a===b?window.start<=a&&a<window.end:a<window.end&&b>window.start);
 }
 return {start,end,minutes,ticks,offset,visible,hourly,missingHours:hourly&&frozenHours===undefined};
}

export type GanttTimeScale=ReturnType<typeof ganttTimeScale>;

export function ganttGridStyle(scale:GanttTimeScale,width:number){
 if(!scale.minutes)return {backgroundImage:'none'};
 if(!scale.hourly)return {backgroundSize:`${width/scale.ticks.length}px 100%`};
 const grid=scale.ticks.slice(1).flatMap(tick=>{
  const left=scale.offset(tick.at)/scale.minutes*100+'%',right=`calc(${left} + ${tick.gap?2:1}px)`;
  const color=tick.gap?'#afc2d0':'#e2eaf0';
  return [`transparent ${left}`,`${color} ${left}`,`${color} ${right}`,`transparent ${right}`];
 });
 return {backgroundImage:grid.length?`linear-gradient(to right, transparent, ${grid.join(', ')}, transparent)`:'none',backgroundSize:'100% 100%'};
}
