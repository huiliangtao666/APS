function executionSentences(text:string):string[]{
 const normalized=text.replace(/[“「『"]((?:确认|同意|可以))["”」』]/g,'$1');
 if(/(?:不(?:要|用|能|可(?:以)?|得|同意|允许)|别|暂不|暂且不|先不|暂缓|暂停|停止|取消)\s*(?:再|现在|立即|马上|直接|先|确认|按[^，。；\n]{0,16})?\s*(?:执行|生效|应用|采用|实施|修改|调整)/.test(normalized))return [];
 return (normalized.match(/[^。！？!?；;\n]+[。！？!?；;]?/g)||[])
  .filter(sentence=>!/[？?]$/.test(sentence.trim())&&!/(?:^|[，,])\s*(?:(?:但|不过)\s*)?(?:如果|假如|若|除非|只有|前提|待|等到|等[^，,。]{1,16}后)/.test(sentence))
  .map(sentence=>sentence.trim().replace(/[。！!；;]$/,''));
}

export function approvesPreviousPlan(text:string):boolean{
 const sentences=executionSentences(text);
 const agreement=/^(?:我\s*)?(?:(?:已(?:经)?|现在)\s*)?(?:确认|同意|可以|批准|授权)\s*(?:即刻|立即|马上|直接)?\s*(?:执行|生效|应用|采用|实施|修改|调整)(?:\s*(?:这|该|本|上一)(?:条|个|次)?\s*(?:处理)?(?:建议|方案|规则))?\s*$/;
 const recommendation=/^(?:请\s*)?(?:(?:我\s*)?(?:确认|同意|可以|批准|授权)\s*)?(?:就\s*)?(?:按(?:照)?|采用)\s*(?:刚才|前面|之前|上一条|上一个|上次|这条|这个|该|本条)(?:的)?\s*(?:处理)?(?:方案|建议|规则)\s*(?:[,，]\s*)?(?:请\s*)?(?:即刻|立即|马上|直接)?\s*(?:生效|执行|应用|实施)\s*$/;
 const directRecommendation=/^(?:请\s*)?(?:即刻|立即|马上|直接)?\s*(?:执行|应用|采用|实施)\s*(?:(?:这|该|本|上一)(?:条|个|次)?\s*)?(?:处理建议|(?:建议|方案|规则))\s*$/;
 return sentences.length===1&&/^(?:请\s*)?(?:即刻|立即|马上|直接)\s*(?:执行|应用|生效)$/.test(sentences[0])||
  sentences.some((sentence,index)=>recommendation.test(sentence)||recommendation.test(sentence.split(/[，,]/,1)[0])||
  recommendation.test(sentence+'，'+(sentences[index+1]||''))||
  /^(?:我\s*)?(?:确认|同意|好的|没问题)\s*[,，]\s*(?:请\s*)?(?:即刻|立即|马上|直接)?\s*(?:执行|应用|生效)(?:吧)?$/.test(sentence)||
  agreement.test(sentence.split(/[，,]/,1)[0])||directRecommendation.test(sentence.split(/[，,]/,1)[0]));
}

export function requestsImmediatePlan(text:string):boolean{
 if(approvesPreviousPlan(text))return true;
 return executionSentences(text).some(sentence=>
  /(?:^|[，,]|并)\s*(?:请\s*)?(?:即刻|立即|马上|直接)\s*(?:生效|执行|应用)\s*$/.test(sentence)||
  /(?:^|[，,]|并)\s*(?:请\s*)?(?:分析后)?\s*(?:即刻|立即|马上|直接)\s*(?:排入|重排|调整|更新)(?:\s|[A-Z\d]|当前|现有|所选|排程)/i.test(sentence));
}
