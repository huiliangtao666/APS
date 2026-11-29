const kinds=new Set(['tokensPerDay','turnsPerDay','operationsPerDay','turnsPerMinute']);
function parsed(value){
 if(typeof value!=='string'||value.length>16000)return null;
 const start=value.indexOf('{');if(start<0)return null;
 try{return JSON.parse(value.slice(start));}catch{return null;}
}
/** Normalize known platform quota errors; an arbitrary429 is not a daily budget. */
export function assistantQuota(error){
 const candidates=[error,error?.detail,error?.payload,parsed(error?.message),parsed(error?.code),parsed(error)];
 for(const value of candidates){
  if(!value||typeof value!=='object'||!['BUDGET_EXCEEDED'].includes(value.error||value.code))continue;
  const resetAt=typeof value.resetAt==='string'&&Number.isFinite(Date.parse(value.resetAt))?new Date(value.resetAt).toISOString():null;
  const status=[error?.httpStatus,error?.status,value.httpStatus,value.status].find(n=>Number.isInteger(n)&&n>=100&&n<=599);
  const explicit429=[error?.message,error?.code,error].some(s=>typeof s==='string'&&/^HTTP\s+429\s*:/.test(s));
  return {code:'BUDGET_EXCEEDED',...(status!==undefined?{httpStatus:status}:explicit429?{httpStatus:429}:{}),budgetKind:kinds.has(value.kind)?value.kind:'unknown',limit:Number.isFinite(value.limit)&&value.limit>0?value.limit:null,resetAt};
 }
 return null;
}
export function quotaIsActive(quota,now=Date.now()){
 return Boolean(quota&&(!quota.resetAt||Date.parse(quota.resetAt)>now));
}
export function quotaDescription(quota){
 const names={tokensPerDay:'今日AI token额度',turnsPerDay:'今日对话次数额度',operationsPerDay:'今日操作次数额度',turnsPerMinute:'当前每分钟对话额度'};
 return `${names[quota.budgetKind]||'应用助手额度'}已用尽${quota.limit?'（上限 '+quota.limit.toLocaleString('zh-CN')+'）':''}。${quota.resetAt?'重置时间：'+new Date(quota.resetAt).toLocaleString('zh-CN',{hour12:false})+'（浏览器本地时间）。':'平台尚未提供重置时间，请联系应用管理员。'}已保存进度保留，重新登录不能恢复额度。`;
}
