import {materialNumber as n} from '../src/lib/material-status.mjs';
const unit=u=>({kg:'千克',KG:'千克'}[u]||u);
// Quantity estimate only: use the same frozen supplier preference and rounding
// as procurement. A production splitting ceiling is NOT a minimum batch size.
export function netReplenishment(v,id,u,state){
 const material=(v.input.tables?.['物料主数据']||[]).find(r=>r['物料编号']===id),manufactured=material?.['物料来源']==='制造'||state.facts.length>0;
 const net=state.unconfirmed;
 let suggested=net,supplier=null,reason='',moq=null,multiple=null;
 if(net===null)reason='需求或有效供给依据缺失，无法准确计算净补货及建议量';
 else if(net===0)reason='净补货为0，不触发最小订货量或订货倍数';
 else if(manufactured)reason='自产按净缺口建议新增制造；当前没有独立最小制造批量/倍数规则，标准生产批量是拆批上限，不向上补齐';
 else{
  supplier=(v.input.tables?.['供应商与供货条件']||[]).filter(r=>r['物料编号']===id&&unit(r['数量单位'])===u&&['采购优先级','采购导期天数','检验天数','最小订货量','订货倍数'].every(k=>n(r[k])!==null)&&n(r['采购导期天数'])>=0&&Number.isInteger(n(r['采购导期天数']))&&n(r['检验天数'])>=0&&Number.isInteger(n(r['检验天数']))&&n(r['最小订货量'])>=0&&n(r['订货倍数'])>0).sort((a,b)=>n(a['采购优先级'])-n(b['采购优先级'])||String(a['供货关系编号']).localeCompare(String(b['供货关系编号'])))[0]||null;
  if(!supplier){suggested=null;reason='冻结供货条件缺少同单位、有效的优先级/采购导期/检验期/MOQ/订货倍数，未假定MOQ为0或倍数为1';}
  else{moq=n(supplier['最小订货量']);multiple=n(supplier['订货倍数']);suggested=multiple*Math.ceil(Math.max(net,moq)/multiple);reason='按冻结供货条件优先级、供货关系编号选供应商，对本范围同物料净量合并估算；非逐日期下单或可执行采购承诺';}
 }
 return {net,suggested,manufactured,supplier,moq,multiple,reason,facts:state.netFacts,note:'净补货覆盖直接及关联剩余需求；全运行先分配有效库存、已确认未收采购及已有制造承诺，再取筛选范围。未确认订单/内部补料计划/未采用建议不抵扣。已有制造迟到单列风险，不重复新建同量生产。MOQ估算未检验分批效期、交期和供应商供货能力，须通过排程及采购确认验证。'};
}
