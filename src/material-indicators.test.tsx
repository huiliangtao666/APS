import test from 'node:test';import assert from 'node:assert/strict';import {renderToStaticMarkup} from 'react-dom/server';
import {MaterialRiskMetricCells,materialIndicatorColumns,materialMetricLine} from './MaterialRiskMetricCells';import {loadRiskCard,RiskCardContent} from './MaterialRiskDetails';
const identity={datasetId:'D',version:1,runId:'R',fingerprint:'F',dayZero:'2026-10-31'},node={id:'material:RM',kind:'risk' as const,resource:'RM'};
test('six compact columns expose a separate button for every metric, including total and usable stock',()=>{
 assert.deepEqual(materialIndicatorColumns.map(c=>c.label),['物料编号/名称','需求数量','期初库存','待补货/在途','待生产/生产中','净补货','风险与建议']);const values={materialId:'RM',material:'RM\n原料',stock:'80 千克 / 200 千克',transit:'999 千克 / 60 千克',pending:'10 千克',production:'0 千克 / 10 千克',replenishmentQty:'10 千克 / 12 千克',riskAdvice:'待补货10千克\n建议：协调在途提前到货'};
 const html=renderToStaticMarkup(<MaterialRiskMetricCells values={values} visible={materialIndicatorColumns.map(c=>c.key)} height={66} onOpen={()=>{}}/>);assert.equal((html.match(/<button/g)||[]).length,11);for(const title of ['期初库存总数','期初库存可用','已下订单未确认','已下订单已确认未收','待生产','生产中','净补货数量','建议补货数量','风险与建议'])assert.ok(html.includes(title));assert.ok(!html.includes('质量/效期'));
});
test('metric request preserves frozen identity and rejects a response for another indicator',async()=>{
 let sent:any;const response={identity,queryFingerprint:'Q',node,section:'overview',metric:'transit',groups:[]},api=async(path:string)=>{sent=JSON.parse(new URL('http://qa'+path).searchParams.get('request')!);return response;};
 await loadRiskCard(api,identity,{view:'E5',materialSummary:true},'Q',node,'overview',0,'transit');assert.equal(sent.metric,'transit');await assert.rejects(loadRiskCard(api,identity,{view:'E5',materialSummary:true},'Q',node,'overview',0,'pending'),/身份不一致/);
});
test('metric explanation is ordered as conclusion, metrics, step logic and supporting records without tabs',()=>{
 const html=renderToStaticMarkup(<RiskCardContent data={{materialSummary:true,summary:'已确认在途60千克。',fields:[{label:'在途数量',value:'60千克'}],steps:[{title:'选择确认记录',formula:'确认数量之和',description:'待确认不计入'}],sourceNote:'同一运行冻结输入',groups:[{id:'transit',title:'在途明细',total:0,records:[]}]}} tab="overview" identity={identity} preferenceScope="S"/>);
 assert.ok(html.indexOf('已确认在途60千克')<html.indexOf('在途数量'));assert.ok(html.indexOf('在途数量')<html.indexOf('计算说明与逻辑'));assert.ok(html.indexOf('计算说明与逻辑')<html.indexOf('在途明细'));assert.ok(!html.includes('tablist'));assert.ok(html.includes('<details'));
});

test('date ranges keep both endpoints and omit only a repeated year',()=>{
 assert.equal(materialMetricLine('到货 2026-11-03 — 2026-11-05'),'到货 2026-11-03～11-05');
 assert.equal(materialMetricLine('完工 2026-12-31 — 2027-01-02'),'完工 2026-12-31～2027-01-02');
 assert.equal(materialMetricLine('到货 -'),'到货 -');
});
