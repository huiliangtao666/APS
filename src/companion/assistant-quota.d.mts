export type AssistantQuota={code:'BUDGET_EXCEEDED';httpStatus?:number;budgetKind:string;limit:number|null;resetAt:string|null};
export function assistantQuota(error:unknown):AssistantQuota|null;
export function quotaIsActive(quota:AssistantQuota|null|undefined,now?:number):boolean;
export function quotaDescription(quota:AssistantQuota):string;
