export function requestsImmediatePlan(text:string):boolean{
 return /(?:^|[，,；;。\n]|并)\s*(?:请\s*)?(?:即刻|立即|马上|直接)\s*(?:生效|执行|应用)[。！!\s]*$/.test(text.trim());
}

export function approvesPreviousPlan(text:string):boolean{
 return /^(?:请\s*)?(?:就\s*)?(?:按|采用)\s*(?:刚才|上一条|上一个)(?:的)?\s*(?:方案|建议)\s*[,，;；。]\s*(?:请\s*)?(?:即刻|立即|马上|直接)\s*(?:生效|执行|应用)[。！!\s]*$/.test(text.trim());
}
