import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {RuleChangeProposal,type RuleChange} from '../src/RuleChangeProposal';
const change:RuleChange={action:'variant',ruleId:'B-existing',before:{id:'B-existing',number:25,title:'原规则仍按正式场景采用。',description:['正式生产按原有保护范围执行。'],scope:'正式生产'},
 title:'隔离试验可以采用不同的保护范围。',examples:['隔离试验调整保护范围时，正式计划仍采用原来的保护范围。'],description:['仅在隔离试验使用新范围，不能混入正式计划。'],scope:'隔离试验',rationale:'用户需要验证另一个场景。',impact:'正式计划保持原状。',
 acceptance:['确认两种场景各自适用，且原规则仍可追溯。'],conflictsWith:['B-existing'],conflictResolution:'正式生产沿用原规则，隔离试验采用新条目，二者分别保留。'};
test('review shows existing rule, proposed variant, scenario, conflict handling and pending confirmation',()=>{
 const html=renderToStaticMarkup(<RuleChangeProposal changes={[change]}/>);
 for(const expected of ['关联原规则','原规则仍按正式场景采用','按不同场景新增','隔离试验','二者分别保留','验收办法','规则库尚未调整','举个例子','隔离试验调整保护范围时'])assert.ok(html.includes(expected),expected);
 assert.ok(!html.includes('已更新规则库'));
});
test('after save the receipt names the actual library rule and does not claim a solver or plan change',()=>{
 const html=renderToStaticMarkup(<RuleChangeProposal receipt={{confirmationId:'approved',recordedAt:'2026-12-01T07:00:00Z',affectedRules:[{id:'B-new',number:85,title:change.title,action:'variant',scope:change.scope}]}}/>);
 assert.ok(html.includes('已更新规则库'));assert.ok(html.includes('85.'));assert.ok(html.includes('B-new'));assert.ok(html.includes('未自动改变'));
 assert.ok(!html.includes('规则库尚未调整'));
});
