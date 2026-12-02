import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {RuleChangeProposal,businessRuleText,type RuleChange} from '../src/RuleChangeProposal';
import {RulePlanTrial,trialBusinessSummary} from '../src/RulePlanTrial';
import {AssistantReplyContent} from '../src/AssistantReplyContent';
import {WorkbookHistoryDetail} from '../src/WorkbookChangeHistory';
import {workbookChangeConversation} from '../server/workbook-change-conversation.mjs';
const change:RuleChange={action:'variant',ruleId:'B-existing',before:{id:'B-existing',number:25,title:'原规则仍按正式场景采用。',description:['正式生产按原有保护范围执行。'],scope:'正式生产'},
 title:'隔离试验可以采用不同的保护范围。',examples:['隔离试验调整保护范围时，正式计划仍采用原来的保护范围。'],description:['仅在隔离试验使用新范围，不能混入正式计划。'],scope:'隔离试验',rationale:'用户需要验证另一个场景。',impact:'正式计划保持原状。',
 acceptance:['确认两种场景各自适用，且原规则仍可追溯。'],conflictsWith:['B-existing'],conflictResolution:'正式生产沿用原规则，隔离试验采用新条目，二者分别保留。'};
test('review shows existing rule, proposed variant, scenario, conflict handling and pending confirmation',()=>{
 const html=renderToStaticMarkup(<RuleChangeProposal changes={[change]}/>);
 for(const expected of ['原规则' ,'原规则仍按正式场景采用','按不同场景新增','隔离试验','二者分别保留','验收办法','规则库尚未调整','举个例子','隔离试验调整保护范围时'])assert.ok(html.includes(expected),expected);
 assert.ok(!html.includes('已更新规则库'));
});
test('after save the receipt names the actual library rule and does not claim a solver or plan change',()=>{
 const html=renderToStaticMarkup(<RuleChangeProposal receipt={{confirmationId:'approved',recordedAt:'2026-12-01T07:00:00Z',affectedRules:[{id:'B-new',number:85,title:change.title,action:'variant',scope:change.scope}]}}/>);
 assert.ok(html.includes('已更新 1 条规则'));assert.ok(html.includes('新增第85条规则'));assert.ok(!html.includes('B-new'));assert.ok(html.includes('计划与算法未自动调整'));
 assert.ok(!html.includes('规则库尚未调整'));
});
test('the saved result lists each affected rule once, using business numbers and concise actions',()=>{
 const receipt={confirmationId:'CONFIRMATION-SECRET',recordedAt:'2026-12-01T10:10:23Z',affectedRules:[
  {id:'B-b607b8e40614b8',number:2,title:'客户等级优先时，按甲、乙、丙级依次尝试，同等级按交期排序。',action:'revise',scope:'客户等级优先试排。'},
  {id:'B-5bd436622aa92e',number:85,title:'客户等级优先试排按完整排入笔数逐项比较覆盖收益。',action:'variant',scope:'客户等级方案的覆盖比较。'},
 ]};
 const html=renderToStaticMarkup(<AssistantReplyContent reply={{summary:'已按确认内容更新2条规则库记录。',findings:receipt.affectedRules.map(r=>'修正：'+r.title),recommendations:['可在规则库查看。'],ruleChanges:[change]}} receipt={receipt} ruleAction={<button>更新规则库</button>} trialControls={{}}/>),visible=visibleMarkup(html);
 assert.match(visible,/已更新 2 条规则/);assert.match(visible,/修改第2条规则/);assert.match(visible,/新增第85条规则/);
 for(const r of receipt.affectedRules)assert.equal(visible.split(r.title).length-1,1);
 assert.doesNotMatch(html,/B-b607b8e40614b8|B-5bd436622aa92e|CONFIRMATION-SECRET|规则引用/);
 assert.doesNotMatch(visible,/依据|涉及的规则|已按确认内容|适用场景|<button>更新规则库/);
 assert.match(html,/<details><summary>查看适用范围/);
});
test('rule text uses known sequence numbers and suppresses unrecognized internal hashes',()=>{
 const id='B-b607b8e40614b8';
 assert.equal(businessRuleText('规则 '+id+' 需要修正。',[{id,number:2}]),'第2条规则 需要修正。');
 assert.equal(businessRuleText('请核对 B-00000000000000。'),'请核对 相关规则。');
 const html=renderToStaticMarkup(<RuleChangeProposal changes={[{...change,ruleId:id,before:{...change.before!,id},impact:'保留 '+id+' 的原场景。'}]} impacts={[{ruleId:id,number:25,title:change.before!.title,impact:'重复的影响说明。'}]}/>);
 assert.doesNotMatch(html,/B-b607b8e40614b8|重复的影响说明/);assert.match(html,/保留 第25条规则 的原场景/);
});
test('a completed rule confirmation retains the scheduling table and independent plan adoption',()=>{
 const row={grade:'甲级',total:10,scheduled:5,onTime:4,unplanned:5,late:1};
 const html=renderToStaticMarkup(<AssistantReplyContent reply={{summary:'原摘要。',findings:['重复的规则依据。'],recommendations:[],ruleChanges:[change],planTrial:{status:'passed',summary:'已试排。',comparison:{before:[row],after:[{...row,scheduled:7}],improvement:2}}}} receipt={{confirmationId:'internal',recordedAt:'2026-12-01T07:00:00Z',affectedRules:[{id:'B-new',number:85,title:change.title,action:'create',scope:change.scope}]}} trialControls={{onApply:()=>{}}}/>);
 assert.match(html,/<table>/);assert.match(html,/采用试排结果，更新当前计划/);assert.match(html,/新增第85条规则/);assert.doesNotMatch(html,/重复的规则依据|拟新增规则/);
});
test('actual grade trial presents before and after counts and an explicit adoption action',()=>{
 const before={grade:'甲级',total:10,scheduled:5,onTime:4,unplanned:5,late:1},after={...before,scheduled:7,onTime:6,unplanned:3};
 const html=renderToStaticMarkup(<RulePlanTrial onApply={()=>{}} trial={{status:'passed',summary:'原计划尚未更新。',comparison:{before:[before],after:[after],improvement:2},changedTasks:4,bottlenecks:[{reason:'成品检验资源不足',count:3}]}}/>);
 for(const text of ['排程结果','甲级','5 → 7','4 → 6','成品检验资源不足','采用试排结果，更新当前计划','确认采用后将更新当前计划'])assert.ok(html.includes(text),text);
 assert.ok(!html.includes('已记录采用试排结果'));
});
const visibleMarkup=(html:string)=>html.replace(/<details[\s\S]*?<\/details>/g,'');
test('rule changes expose only the previous rule, proposed rule and impact until the user expands the details',()=>{
 const html=renderToStaticMarkup(<RuleChangeProposal changes={[change]}/>),visible=visibleMarkup(html);
 for(const line of [change.before!.title,change.title,change.impact])assert.ok(visible.includes(line),line);
 for(const line of [change.description[0],change.examples![0],change.rationale,change.acceptance[0],change.conflictResolution]){
  assert.ok(html.includes(line));assert.ok(!visible.includes(line),line+' must remain in the closed details');
 }
 assert.match(html,/<details><summary>查看详细说明、例子与验收办法/);assert.doesNotMatch(html,/<details open/);
 const created=visibleMarkup(renderToStaticMarkup(<RuleChangeProposal changes={[{...change,action:'create',before:undefined,ruleId:undefined}]}/>));
 assert.ok(created.includes('拟新增规则'));assert.ok(!created.includes('原规则：'));
});
test('scheduling results and adoption precede concise rule changes and the separate library action',()=>{
 const row={grade:'甲级',total:10,scheduled:5,onTime:4,unplanned:5,late:1};
 const html=renderToStaticMarkup(<AssistantReplyContent reply={{summary:'概括性的原始摘要。',findings:['本次候选尚未返回，不能预报变更数量。'],recommendations:[],ruleChanges:[change],
  planTrial:{status:'passed',summary:'已计算。',comparison:{before:[row],after:[{...row,scheduled:7,onTime:6,unplanned:3}],improvement:2},bottlenecks:[{reason:'甲级：包装后成品检验 / EG407',count:3}]}}}
  trialControls={{onApply:()=>{}}} ruleAction={<button>更新规则库</button>}/>);
 const visible=visibleMarkup(html),table=visible.indexOf('<table>'),adopt=visible.indexOf('采用试排结果，更新当前计划'),rules=visible.indexOf('涉及的规则'),save=visible.indexOf('更新规则库');
 assert.ok(table>=0&&table<adopt&&adopt<rules&&rules<save);
 assert.ok(!visible.includes('本次候选尚未返回'));assert.ok(!visible.includes('概括性的原始摘要'));
 assert.ok(visible.includes('甲级需求中，有3条在“包装后成品检验”环节未找到可用安排。'));assert.ok(!visible.includes('EG407'));
});
test('brief trial explanations compute totals and tradeoffs in complete business sentences',()=>{
 const before=[{grade:'甲级',total:215,scheduled:180,onTime:152,unplanned:35,late:28},{grade:'乙级',total:192,scheduled:96,onTime:79,unplanned:96,late:17},{grade:'丙级',total:193,scheduled:124,onTime:117,unplanned:69,late:7}];
 const after=[{grade:'甲级',total:215,scheduled:207,onTime:175,unplanned:8,late:32},{grade:'乙级',total:192,scheduled:151,onTime:140,unplanned:41,late:11},{grade:'丙级',total:193,scheduled:75,onTime:73,unplanned:118,late:2}];
 const lines=trialBusinessSummary({status:'passed',summary:'',comparison:{before,after,improvement:27}});
 assert.equal(lines[0],'本次试排完整安排了433条需求，比原计划增加33条，其中388条预计准时到货，45条预计迟交。');
 assert.equal(lines[1],'甲级需求的排入数量增加27条，乙级需求的排入数量增加55条，丙级需求的排入数量减少49条。');
 assert.ok(lines.every(line=>line.endsWith('。')));
 assert.match(trialBusinessSummary({status:'not-improved',summary:'',comparison:{before,after:before,improvement:0}})[0],/与原计划相同/);
});
test('ordinary questions remain answers and do not ask the user to fill out a rule proposal',()=>{
 const html=renderToStaticMarkup(<AssistantReplyContent reply={{summary:'可以继续比较减少换型清洗的办法。',findings:['当前冻结排程提供了可核对的设备占用。'],recommendations:[]}} trialControls={{onApply:()=>{}}}/>);
 assert.ok(html.includes('可以继续比较减少换型清洗的办法。'));assert.ok(!html.includes('规则库尚未调整'));assert.ok(!html.includes('本轮尚未形成'));assert.ok(!html.includes('更新规则库'));
});
test('modification detail records the actual natural confirmation and response without enumerating identifiers',()=>{
 const outcome={summary:'已采用客户等级优先的试排结果。',findings:['系统旧明细 DE400001、DE400002。'],affectedDemands:[{id:'DE400002',status:'unplanned',arrivalChanged:false,assignmentsChanged:true}]};
 const conversation=workbookChangeConversation({source:'assistant',confirmation:'采用建议的试排结果，更新当前计划。',outcome,change:{before:{scheduled:400,late:52},after:{scheduled:433,late:45}}});
 const html=renderToStaticMarkup(<WorkbookHistoryDetail detail={{id:'INTERNAL-REVISION-ID',at:'2026-12-01T10:00:00Z',source:'assistant',targets:['DE400001','DE400002'],findings:outcome.findings,affectedDemands:[],conversation}}/>);
 for(const line of ['用户确认','采用建议的试排结果，更新当前计划。','AI 回复','已采用客户等级优先的试排结果。','完整排入的需求由400条变为433条','有1条原已排需求变为未排'])assert.ok(html.includes(line),line);
 for(const value of ['DE400001','DE400002','INTERNAL-REVISION-ID','指定需求','系统旧明细'])assert.ok(!html.includes(value),value);
});
test('imported history without original dialogue states the saved action without fabricating a user quote',()=>{
 const conversation=workbookChangeConversation({source:'assistant',outcome:{summary:'本次计划已更新。'}});
 assert.equal(conversation[0].speaker,'record');assert.equal(conversation[0].text,'已采用 AI 助手建议的排程结果。');
 assert.ok(!conversation.some(message=>message.speaker==='user'));
});
