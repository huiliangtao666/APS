import {materialNumber as n} from '../src/lib/material-status.mjs';
export const PRODUCTION_EXECUTION_TABLE='制造执行记录';
export const productionQuantityFields=['计划数量','实际已开工数量','实际完工数量','质检合格数量'];
export function productionExecutionProblems(r){
 const issues=[],get=k=>n(r[k]),present=k=>r[k]!==undefined&&r[k]!==null&&String(r[k]).trim()!=='';
 for(const k of ['制造批次编号','物料编号','数量单位'])if(!present(k))issues.push({field:k,message:'须明确填写，不能猜测批次、物料或单位'});
 for(const k of productionQuantityFields)if(present(k)&&(get(k)===null||get(k)<0||r['数量单位']==='个'&&!Number.isInteger(get(k))))issues.push({field:k,message:'须为非负有限数量；个数须为整数'});
 for(const [larger,smaller]of [['计划数量','实际已开工数量'],['实际已开工数量','实际完工数量'],['实际完工数量','质检合格数量']])if(get(larger)!==null&&get(smaller)!==null&&get(smaller)>get(larger)+1e-8)issues.push({field:smaller,message:smaller+'不能大于'+larger});
 if(present('计划确认状态')&&!['已确认','待确认','已取消'].includes(r['计划确认状态']))issues.push({field:'计划确认状态',message:'仅支持已确认、待确认、已取消'});
 if(get('质检合格数量')!==null&&get('实际完工数量')===null)issues.push({field:'实际完工数量',message:'填写质检合格数量时须同时给出实际完工数量'});
 if(get('实际完工数量')!==null&&get('实际已开工数量')===null)issues.push({field:'实际已开工数量',message:'填写实际完工数量时须同时给出实际已开工数量'});
 return issues;
}
