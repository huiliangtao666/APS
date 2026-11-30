import test from 'node:test';import assert from 'node:assert/strict';import {renderToStaticMarkup} from 'react-dom/server';
import {MaterialRiskLegend} from './MaterialRiskLegend';
import {MaterialRiskGantt,riskEventVisible,materialEventLanes} from './MaterialRiskGantt';
import type {QueryIdentity,QueryRecord} from './QueryReportsTypes';
const identity={datasetId:'SYN',version:1,runId:'R',fingerprint:'F',dayZero:'2026-10-31',minuteOrigin:'2026-10-31T00:00:00+08:00'} as QueryIdentity;
const event={key:'need',label:'净缺口需料日',at:5760,end:null,precision:'day' as const,tone:'gap'};
const r:QueryRecord={id:'shortage:S',values:{sourceKind:'真实净缺口',materialId:'CORN'},need:'D',timeline:{category:'shortage',materialId:'CORN',materialName:'玉米粒',quantity:12,unit:'千克',events:[event],missing:[]}};
const props={rows:[r],from:1,to:15,focusDay:null,density:'fit',onDay:()=>{},onTask:()=>{},onOpen:()=>{},identity,analysisIdentity:identity,preferenceScope:'SYN',api:async()=>({}),query:{view:'E5'},fingerprint:'Q'};
test('material risk chart shows actual material/quantity, dated shortages and explicit unknown events before detail',()=>{
 const unknown={id:'finding:0',values:{sourceKind:'运行问题'},need:'D',timeline:{category:'finding',quantity:null,unit:null,events:[],missing:['时点未保存']}};
 const html=renderToStaticMarkup(<MaterialRiskGantt {...props} rows={[r,unknown]}/>);
 for(const text of ['日期物料风险甘特','玉米粒','12 千克','2026-11-04','时点未保存 · 查看原因与依据','仅按日期定位，不代表全天缺料'])assert.ok(html.includes(text),text);
 assert.equal((html.match(/class="risk-node/g)||[]).length,1);assert.ok(!html.includes('风险已解除'));
});
test('date events use working hours, minute events remain points, and boundaries are half open',()=>{
 const workingHours={4:[{start:6240,end:6480},{start:6540,end:6780}]};
 const point={...event,key:'in',at:6567,precision:'minute' as const,label:'班内到货'};
 const off={...point,key:'off',at:6500,label:'非班次到货'};
 const row={...r,timeline:{...(r.timeline as any),events:[event,point,off]}};
 const dayHtml=renderToStaticMarkup(<MaterialRiskGantt {...props} rows={[row]} query={{materialSummary:true}} continuous focusDay={4} workingHours={workingHours}/>);
 assert.ok(dayHtml.includes('小时物料风险甘特'));assert.ok(dayHtml.includes('>08:00</span>'));assert.ok(!dayHtml.includes('>12:00</span>'));
 assert.ok(dayHtml.includes('仅按日期定位'));assert.ok(dayHtml.includes('班内到货'));assert.ok(!dayHtml.includes('非班次到货'));
 const minute={...event,at:1927,precision:'minute' as const};assert.equal(riskEventVisible(minute,1927,1944),true);assert.equal(riskEventVisible(minute,1900,1927),false);assert.equal(riskEventVisible(event,5760,7200),true);assert.equal(riskEventVisible(event,7200,8640),false);
 const outside=renderToStaticMarkup(<MaterialRiskGantt {...props} focusDay={7}/>);assert.ok(outside.includes('本窗口外有事件'));assert.ok(outside.includes('未保存当天的班次起止'));assert.ok(!outside.includes('class="risk-node'));
});
test('material summary groups production states with separate metric buttons, no technical record IDs, and bounded event lanes',()=>{
 const summary={id:'material:CORN',materialSummary:true,values:{transit:'0 千克 / 20 千克',pending:'12 千克',production:'0 千克 / 0 千克',replenishmentQty:'12 千克 / 24 千克',riskAdvice:'在途预计可用晚于需料日；采购建议未采用。',materialId:'CORN',material:'CORN\n玉米粒',stock:'90 千克 / 100 千克',demandGap:'分配 30 千克\n记录缺口 12 千克',replenishment:'在途 20 千克\n建议 24 千克',shelf:'最近到期 2026-11-06\n未放行 10 千克',related:'需求 2 笔\n在制 1 笔',reason:'在途预计可用晚于需料日；采购建议未采用。'},timeline:{category:'material',materialId:'CORN',materialName:'玉米粒',quantity:null,unit:'千克',missing:[],events:Array.from({length:60},(_,i)=>({...event,key:String(i),lane:i%4}))}};
 const html=renderToStaticMarkup(<MaterialRiskGantt {...props} query={{view:'E5',materialSummary:true}} rows={[summary]}/>);
 const headers=[...html.matchAll(/data-chart-field="([^"]+)" data-chart-header="true"/g)].map(m=>m[1]);assert.deepEqual(headers,['material','demand','stock','transit','production','replenishmentQty','riskAdvice']);
 for(const metric of ['待生产','生产中'])assert.ok(html.includes(`aria-label="物料 CORN，${metric}，查看计算说明"`),metric);
 for(const text of ['期初库存','待补货/在途','待生产/生产中','净补货','风险与建议','在途预计可用晚于需料日','物料 CORN，期初库存总数，查看计算说明'])assert.ok(html.includes(text),text);
 assert.ok(!html.includes('记录编号'));assert.ok(!html.includes('本记录数量'));assert.ok(!html.includes('height:782'));
});

test('summary removes unused timeline lanes and keeps compact events inside the row',()=>{
 const row={...r,id:'material:CORN',values:{materialId:'CORN',material:'CORN\n玉米粒'},timeline:{...(r.timeline as any),events:[{...event,lane:3}]}};
 const html=renderToStaticMarkup(<MaterialRiskGantt {...props} query={{materialSummary:true}} rows={[row]}/>);
 assert.ok(html.includes('height:32px'));assert.ok(html.includes('top:1px;height:29px'));assert.ok(!html.includes('material-mode-row'));
 const many={...row,timeline:{...row.timeline,events:Array.from({length:4},(_,lane)=>({...event,key:String(lane),lane}))}};
 const full=renderToStaticMarkup(<MaterialRiskGantt {...props} query={{materialSummary:true}} rows={[many]}/>);
 assert.equal((full.match(/class="risk-node/g)||[]).length,4);
 for(const match of full.matchAll(/top:([\d.]+)px;height:([\d.]+)px/g))assert.ok(Number(match[1])+Number(match[2])<=32);
});

test('only provisional arrival/completion nodes carry a question mark, never the start',()=>{
 const legend=renderToStaticMarkup(<MaterialRiskLegend/>);
 for(const text of ['期初库存','预计到货','预计生产','待采购（发起）','待采购（到货）','质保到期','待生产（开始 / 结束）'])assert.ok(legend.includes(text));
 const start={...event,key:'start',label:'待采购发起',at:1440,quantity:500,unit:'个',milestone:true,phase:'start' as const,metric:'replenishmentQty' as const},end={...start,key:'arrival',label:'待采购到货',at:8*1440,phase:'finish' as const,provisional:true};
 const row={...r,timeline:{...(r.timeline as any),events:[start,end]}};
 const html=renderToStaticMarkup(<MaterialRiskGantt {...props} query={{materialSummary:true}} rows={[row]}/>);
 assert.ok(html.includes('始 500 个</button>'));assert.ok(!html.includes('始 500 个 ?'));assert.ok(html.includes('终 500 个 ?'));assert.ok(html.includes('2026-11-08'));assert.ok(html.includes('尚未确认'));assert.ok(!html.includes('结束不含'));
});
test('overlapping milestones in the same business lane get separate display lanes',()=>{
 const es=[{...event,lane:1},{...event,key:'other',lane:1,quantity:500},{...event,key:'later',lane:1,at:event.at+1440}];
 const layout=materialEventLanes(es,0,14400);assert.equal(layout.lanes,2);assert.notEqual(layout.indices.get(0),layout.indices.get(1));assert.equal(layout.indices.get(0),layout.indices.get(2));
 const row={...r,timeline:{...(r.timeline as any),events:[{...event,precision:'minute',at:5761,quantity:30,unit:'千克',milestone:true,phase:'finish'}]}};
 const html=renderToStaticMarkup(<MaterialRiskGantt {...props} query={{materialSummary:true}} rows={[row]}/>);assert.ok(html.includes('终 30 千克'));assert.ok(!html.includes('risk-point'));
});

test('continuous mode keeps provisional milestones separate from the actual daily inventory bars',()=>{
 const row={...r,continuous:{days:[],notes:[]},timeline:{...(r.timeline as any),events:[{...event,label:'预计完工',milestone:true,phase:'finish',provisional:true,quantity:30,unit:'千克'}]}};
 const html=renderToStaticMarkup(<MaterialRiskGantt {...props} continuous={true} query={{materialSummary:true}} rows={[row]}/>);assert.ok(html.includes('终 30 千克 ?'));assert.ok(html.includes('不计入连续可用余额'));
});

test('purchase and production endpoints share a lane by record identity, including same-day and provisional finishes',()=>{
 const pair=(family:string,id:string,at:number,finish:number)=>[
  {...event,key:family+'-start:'+id,sourceId:id,phase:'start' as const,at,lane:1,milestone:true},
  {...event,key:family+(family==='purchase'?'-arrival:':'-end:')+id,sourceId:id,phase:'finish' as const,at:finish,lane:2,milestone:true,provisional:true},
 ];
 const events=[...pair('purchase','A',1440,7200),...pair('purchase','B',2880,5760),...pair('production','A',1440,4320),...pair('purchase','SAME-DAY',8640,8640)];
 const layout=materialEventLanes(events,0,14400);
 for(let i=0;i<events.length;i+=2)assert.equal(layout.indices.get(i),layout.indices.get(i+1));
 assert.notEqual(layout.indices.get(0),layout.indices.get(2));
 assert.notEqual(layout.indices.get(0),layout.indices.get(4));
 const first=layout.spans.get(6)!,last=layout.spans.get(7)!;
 assert.equal(first.start,8640);assert.equal(first.end,last.start);assert.equal(last.end,10080);
 const visible=events.filter(e=>riskEventVisible(e,4320,8640)),partial=materialEventLanes(visible,4320,8640);
 assert.equal(partial.indices.size,visible.length);
});
