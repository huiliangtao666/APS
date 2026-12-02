export type RuleChange={action:'revise'|'create'|'variant';ruleId?:string;title:string;description:string[];examples?:string[];scope:string;rationale:string;impact:string;acceptance:string[];
 conflictsWith:string[];conflictRules?:{id:string;number:number;title:string}[];conflictResolution:string;before?:{id:string;number:number;title:string;description:string[];scope:string}};
export type RuleImpact={ruleId:string;number:number;title:string;impact:string};
export type RuleLibraryReceipt={confirmationId:string;recordedAt:string;affectedRules:{id:string;number:number;title:string;action:string;scope:string}[]};
const labels={revise:'修正已有规则',create:'新增规则',variant:'按不同场景新增规则'};
export function ruleReferences(changes:RuleChange[]=[],impacts:RuleImpact[]=[],receipt?:RuleLibraryReceipt){
 return [...changes.flatMap(change=>[...(change.before?[change.before]:[]),...(change.conflictRules||[])]),...impacts.map(item=>({id:item.ruleId,number:item.number})),...(receipt?.affectedRules||[])];
}
export function businessRuleText(value:string,references:{id:string;number:number}[]=[]){
 let text=value;
 for(const rule of references)if(Number.isSafeInteger(rule.number)&&rule.number>0)text=text.split(rule.id).join(`第${rule.number}条规则`);
 return text.replace(/\bB-[a-f\d]{14}\b/gi,'相关规则').replace(/规则\s*第(\d+)条规则/g,'第$1条规则');
}
export function RuleChangeProposal({changes,impacts,receipt}:{changes?:RuleChange[];impacts?:RuleImpact[];receipt?:RuleLibraryReceipt}){
 const references=ruleReferences(changes,impacts,receipt),text=(value:string)=>businessRuleText(value,references);
 if(receipt)return <section className="aps-ai-rule-proposal" aria-label="规则更新结果">
  <h4>已更新 {receipt.affectedRules.length} 条规则。</h4>
  <ul>{receipt.affectedRules.map(rule=><li key={rule.id}>{rule.action==='revise'?'修改':'新增'}第{rule.number}条规则：{text(rule.title)}</li>)}</ul>
  <details><summary>查看适用范围</summary>{receipt.affectedRules.map(rule=><p key={rule.id}>第{rule.number}条规则：{text(rule.scope)}</p>)}<p>保存时间：{receipt.recordedAt.slice(0,19).replace('T',' ')}。</p></details>
  <p>可在“项目知识库 → 规则与约束”查看。此次仅更新规则库，计划与算法未自动调整。</p>
 </section>;
 const covered=new Set(changes?.map(change=>change.ruleId||change.before?.id).filter(Boolean));
 const uniqueImpacts=impacts?.filter(item=>!covered.has(item.ruleId));
 return <section className="aps-ai-rule-proposal" aria-label="涉及的规则及变更明细">
  <h4>涉及的规则</h4>
  {!!uniqueImpacts?.length&&<ul>{uniqueImpacts.map((item,index)=><li key={index}><strong>第{item.number}条规则：{text(item.title)}</strong><p>{text(item.impact)}</p></li>)}</ul>}
  {!!changes?.length&&changes.map((change,index)=><section key={index} className="aps-ai-rule-change">
   <h5>{index+1}. {labels[change.action]}</h5>
   {change.before&&<p><strong>原规则：</strong>第{change.before.number}条，{text(change.before.title)}</p>}
   <p><strong>{change.action==='revise'?'拟修正为：':'拟新增规则：'}</strong>{text(change.title)}</p>
   <p><strong>影响：</strong>{text(change.impact)}</p>
   <details><summary>查看详细说明、例子与验收办法</summary>
   {change.before&&<><p><strong>原适用范围：</strong>{text(change.before.scope)}</p>{change.before.description.map((line,i)=><p key={'before-'+i}>{text(line)}</p>)}</>}
   {change.description.map((line,i)=><p key={i}>{text(line)}</p>)}
   {!!change.examples?.length&&<div className="aps-ai-rule-examples"><p><strong>举个例子</strong></p>{change.examples.map((example,i)=><p key={i}>例 {i+1}：{text(example)}</p>)}</div>}
   <p><strong>适用场景：</strong>{text(change.scope)}</p><p><strong>原因：</strong>{text(change.rationale)}</p>
   {!!change.conflictsWith.length&&<p><strong>与已有规则的关系：</strong>{text(change.conflictResolution)}</p>}
   {!!change.conflictRules?.length&&<ul>{change.conflictRules.map(rule=><li key={rule.id}>第{rule.number}条规则：{text(rule.title)}</li>)}</ul>}
   <p><strong>验收办法：</strong></p><ul>{change.acceptance.map((line,i)=><li key={i}>{text(line)}</li>)}</ul>
   </details>
  </section>)}
  {!receipt&&!!changes?.length&&<p className="aps-ai-turn-status">规则库尚未调整，请确认是否将以上变更写入规则库。</p>}
  {!receipt&&!changes?.length&&!impacts?.length&&<p>本轮尚未形成可确认的规则变更，请继续明确涉及的规则或新增场景。规则库未调整。</p>}
 </section>;
}
