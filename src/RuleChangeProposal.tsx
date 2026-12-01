export type RuleChange={action:'revise'|'create'|'variant';ruleId?:string;title:string;description:string[];examples?:string[];scope:string;rationale:string;impact:string;acceptance:string[];
 conflictsWith:string[];conflictRules?:{id:string;number:number;title:string}[];conflictResolution:string;before?:{id:string;number:number;title:string;description:string[];scope:string}};
export type RuleImpact={ruleId:string;number:number;title:string;impact:string};
export type RuleLibraryReceipt={confirmationId:string;recordedAt:string;affectedRules:{id:string;number:number;title:string;action:string;scope:string}[]};
const labels={revise:'修正已有规则',create:'新增规则',variant:'按不同场景新增规则'};
export function RuleChangeProposal({changes,impacts,receipt}:{changes?:RuleChange[];impacts?:RuleImpact[];receipt?:RuleLibraryReceipt}){
 return <section className="aps-ai-rule-proposal" aria-label="涉及的规则及变更明细">
  <h4>涉及的规则</h4>
  {!!impacts?.length&&<ul>{impacts.map((item,index)=><li key={index}><strong>{item.number}. {item.title}</strong><p>{item.impact}</p></li>)}</ul>}
  {!!changes?.length&&changes.map((change,index)=><section key={index} className="aps-ai-rule-change">
   <h5>{index+1}. {labels[change.action]}</h5>
   {change.before&&<p><strong>原规则：</strong>{change.before.number}. {change.before.title}</p>}
   <p><strong>{change.action==='revise'?'拟修正为：':'拟新增规则：'}</strong>{change.title}</p>
   <p><strong>影响：</strong>{change.impact}</p>
   <details><summary>查看详细说明、例子与验收办法</summary>
   {change.before&&<><p><strong>原适用范围：</strong>{change.before.scope}</p>{change.before.description.map((line,i)=><p key={'before-'+i}>{line}</p>)}</>}
   {change.description.map((line,i)=><p key={i}>{line}</p>)}
   {!!change.examples?.length&&<div className="aps-ai-rule-examples"><p><strong>举个例子</strong></p>{change.examples.map((example,i)=><p key={i}>例 {i+1}：{example}</p>)}</div>}
   <p><strong>适用场景：</strong>{change.scope}</p><p><strong>原因：</strong>{change.rationale}</p>
   {!!change.conflictsWith.length&&<p><strong>与已有规则的关系：</strong>{change.conflictResolution}</p>}
   {!!change.conflictRules?.length&&<ul>{change.conflictRules.map(rule=><li key={rule.id}>相关规则 {rule.number}. {rule.title}</li>)}</ul>}
   <p><strong>验收办法：</strong></p><ul>{change.acceptance.map((line,i)=><li key={i}>{line}</li>)}</ul>
   </details>
  </section>)}
  {!receipt&&!!changes?.length&&<p className="aps-ai-turn-status">规则库尚未调整，请确认是否将以上变更写入规则库。</p>}
  {!receipt&&!changes?.length&&!impacts?.length&&<p>本轮尚未形成可确认的规则变更，请继续明确涉及的规则或新增场景。规则库未调整。</p>}
  {receipt&&<><p className="aps-ai-confirmed">已更新规则库 · {receipt.recordedAt.slice(0,19).replace('T',' ')}</p>
   <ul>{receipt.affectedRules.map(rule=><li key={rule.id}>{rule.number}. {rule.title}<p>适用场景：{rule.scope}</p><small>规则引用：{rule.id}</small></li>)}</ul>
   <p>可到“AI 协作工作台 → 项目知识库 → 规则与约束”查看；排程算法、配置与现有计划未自动改变。</p></>}
 </section>;
}
