import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {WorkbookHistoryDetail,historyModifierLabel} from '../src/WorkbookChangeHistory';
import {WorkbookHistoryBreakdown,type HistoryBreakdown} from '../src/WorkbookHistoryBreakdown';

test('history keeps natural summary cards collapsed and does not fetch or render demand details initially',()=>{
 let reads=0;
 const html=renderToStaticMarkup(<WorkbookHistoryDetail detail={{id:'REVISION',at:'2026-12-02',source:'assistant',targets:[],findings:[],affectedDemands:[],conversation:[
  {speaker:'user',text:'采用建议的试排结果，更新当前计划。'},
  {speaker:'record',detailKind:'coverage',text:'完整排入的需求由400条变为433条，预计迟交的需求由52条变为45条。'},
  {speaker:'record',detailKind:'impact',text:'与原计划相比，有91条原已排需求变为未排。'},
 ]}} loadBreakdown={async()=>{reads++;return {available:true,demands:[]};}}/>);
 assert.equal(reads,0);assert.equal((html.match(/<details/g)||[]).length,2);
 assert.doesNotMatch(html,/<details[^>]*\sopen(?:\s|=|>)/);assert.doesNotMatch(html,/逐笔需求修改对照|<table/);
 for(const text of ['400条变为433条','有91条原已排需求变为未排','展开明细','收起明细'])assert.ok(html.includes(text));
});
test('expanded history offers paginated actual comparisons and individual operation breakdowns',()=>{
 const demands=Array.from({length:26},(_,i)=>({id:'DEMAND-'+i,productId:'PRODUCT',before:{status:'scheduled',lateDays:0,arrival:'2026-12-01'},after:{status:'unplanned',lateDays:null,arrival:null},coverageChanged:true,affected:true,lostSchedule:true,arrivalChanged:true,assignmentsChanged:true,beforeTasks:[{operation:'烹煮',machine:'设备甲',crew:'班组甲',start:'2026-12-01 09:17',end:'2026-12-01 10:17',quantity:100,people:2,tools:['工装甲']}],afterTasks:[]}));
 const data:HistoryBreakdown={available:true,before:{scheduled:400,late:52},after:{scheduled:433,late:45},demands};
 const html=renderToStaticMarkup(<WorkbookHistoryBreakdown data={data} kind="coverage"/>);
 for(const text of ['采用前后汇总对照','433 条','45 条','逐笔需求修改对照','设备甲','2026-12-01 09:17','查看工序对照','下一页'])assert.ok(html.includes(text),text);
 assert.ok(html.includes('DEMAND-24'));assert.ok(!html.includes('DEMAND-25'));assert.ok(html.includes('共 26 条'));
 assert.ok(renderToStaticMarkup(<WorkbookHistoryBreakdown data={{available:false,message:'历史来源未保留。'}} kind="impact"/>).includes('历史来源未保留。'));
});
test('modifier labels show the actual account identifier and source, and do not guess missing users',()=>{
 assert.equal(historyModifierLabel({source:'assistant',modifierUserId:'huiliang.tao'}),'huiliang.tao（AI助手）');
 assert.equal(historyModifierLabel({source:'assistant'}),'未记录用户ID（AI助手）');
 assert.equal(historyModifierLabel({source:'manual',modifierUserId:'actual.user'}),'actual.user（用户手工）');
});
