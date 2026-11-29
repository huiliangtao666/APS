export function workbookRunLabel(status:string|undefined):string;
export function workbookCheckLabel(status:string|undefined):string;
export function workbookPlanLabel(run:{version?:number;planRevision?:{label?:string}}):string;
export function workbookPlanId(run:{id?:string;assistantSourceRunId?:string}|undefined):string;
