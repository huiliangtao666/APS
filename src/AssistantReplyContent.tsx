import type {ComponentProps,ReactNode} from 'react';
import {RuleChangeProposal,businessRuleText,ruleReferences,type RuleChange,type RuleImpact,type RuleLibraryReceipt} from './RuleChangeProposal';
import {RulePlanTrial,type PlanTrial} from './RulePlanTrial';

type BusinessReply={summary:string;findings:string[];recommendations:string[];planTrial?:PlanTrial;ruleChanges?:RuleChange[];ruleImpacts?:RuleImpact[]};
function Notes({title,lines}:{title:string;lines:string[]}){
 return lines.length?<section className="aps-ai-notes"><h4>{title}</h4><ul>{lines.map((line,i)=><li key={i}>{line}</li>)}</ul></section>:null;
}
export function AssistantReplyContent({reply,receipt,ruleAction,trialControls}:{reply:BusinessReply;receipt?:RuleLibraryReceipt;ruleAction?:ReactNode;trialControls:Omit<ComponentProps<typeof RulePlanTrial>,'trial'>}){
 const hasRules=!!(reply.ruleChanges?.length||reply.ruleImpacts?.length||receipt);
 const references=ruleReferences(reply.ruleChanges,reply.ruleImpacts,receipt),text=(value:string)=>businessRuleText(value,references);
 const titles=[...(reply.ruleChanges?.map(change=>change.title)||[]),...(reply.ruleImpacts?.map(impact=>impact.title)||[])];
 const findings=reply.findings.filter(line=>!hasRules||!titles.some(title=>line.includes(title))).map(text),recommendations=reply.recommendations.map(text);
 return <>
  {reply.planTrial?<RulePlanTrial trial={reply.planTrial} {...trialControls}/>:!receipt&&<><h3>{text(reply.summary)}</h3>{!hasRules&&<><Notes title="依据" lines={findings}/><Notes title="处理建议" lines={recommendations}/></>}</>}
  {hasRules&&<><RuleChangeProposal changes={reply.ruleChanges} impacts={reply.ruleImpacts} receipt={receipt}/>{!receipt&&ruleAction}</>}
  {!receipt&&(reply.planTrial||hasRules)&&(findings.length>0||recommendations.length>0)&&<details className="aps-ai-analysis-details">
   <summary>查看补充分析</summary><Notes title="依据" lines={findings}/><Notes title="处理建议" lines={recommendations}/>
  </details>}
 </>;
}
