import type {QueryApi} from './QueryReportsTypes';

export const issueStatuses={open:'待处理',progress:'处理中',review:'待确认',closed:'已确认'} as const;
export type IssueStatus=keyof typeof issueStatuses;
export type IssueContext={page:string;datasetId?:string;planLabel?:string;runId?:string;businessDate?:string};
export type IssueSummary={id:string;number:string;description:string;reporter:string;createdAt:string;updatedAt:string;status:IssueStatus;context:IssueContext};
export type IssueReply={state:'answer'|'proposal'|'blocked'|'applied';summary:string;evidence:string;verification:string;suggestion:string};
export type IssueTurn={id:string;mode:'analysis'|'execute';text:string;proposalId?:string;revision:number;actor:string;mine:boolean;
 status:'pending'|'running'|'completed'|'cancelled';createdAt:string;completedAt?:string;reply?:IssueReply};
export type IssueDetail=IssueSummary&{verification:string;revision:number;canEdit:boolean;canExecute:boolean;
 images:{name:string;type:string}[];history:{type:string;actor:string;at:string;text:string;status?:IssueStatus;before?:string}[];assistant:IssueTurn[]};
export const issuePath=(id:string)=>'/issues/'+encodeURIComponent(id);
export const issueTime=(at:string)=>new Date(at).toLocaleString('zh-CN',{timeZone:'Asia/Singapore',hour12:false});
export const ISSUE_UPDATED='aps:issue-updated';
export function issueUpdated(issue:IssueSummary|IssueDetail){
 window.dispatchEvent(new CustomEvent(ISSUE_UPDATED,{detail:issue}));
}
export async function updateIssue(api:QueryApi,id:string,body:object):Promise<IssueDetail>{
 const issue=await api(issuePath(id),body) as IssueDetail;
 issueUpdated(issue);
 return issue;
}
