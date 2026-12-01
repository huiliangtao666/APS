import type {ComponentProps,ReactNode} from 'react';
import {RuleChangeProposal,type RuleChange,type RuleImpact,type RuleLibraryReceipt} from './RuleChangeProposal';
import {RulePlanTrial,type PlanTrial} from './RulePlanTrial';

type BusinessReply={summary:string;findings:string[];recommendations:string[];planTrial?:PlanTrial;ruleChanges?:RuleChange[];ruleImpacts?:RuleImpact[]};
function Notes({title,lines}:{title:string;lines:string[]}){
 return lines.length?<section className="aps-ai-notes"><h4>{title}</h4><ul>{lines.map((line,i)=><li key={i}>{line}</li>)}</ul></section>:null;
}
export function AssistantReplyContent({reply,receipt,ruleAction,trialControls}:{reply:BusinessReply;receipt?:RuleLibraryReceipt;ruleAction?:ReactNode;trialControls:Omit<ComponentProps<typeof RulePlanTrial>,'trial'>}){
 const hasRules=!!(reply.ruleChanges?.length||reply.ruleImpacts?.length||receipt);
 return <>
  {reply.planTrial?<RulePlanTrial trial={reply.planTrial} {...trialControls}/>:<><h3>{reply.summary}</h3><Notes title="依据" lines={reply.findings}/><Notes title="处理建议" lines={reply.recommendations}/></>}
  {hasRules&&<><RuleChangeProposal changes={reply.ruleChanges} impacts={reply.ruleImpacts} receipt={receipt}/>{ruleAction}</>}
  {reply.planTrial&&(reply.findings.length>0||reply.recommendations.length>0)&&<details className="aps-ai-analysis-details">
   <summary>查看原始分析依据</summary><Notes title="依据" lines={reply.findings}/><Notes title="处理建议" lines={reply.recommendations}/>
  </details>}
 </>;
}
