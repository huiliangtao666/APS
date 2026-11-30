// Shared business vocabulary. Original workbook fields/statuses remain intact.
export const materialHelp={
 purchaseUnconfirmed:'待补货/在途左侧只统计已有采购订单编号且明确待确认的未收余额；草稿、未下单、建议和内部补料计划不计入。右侧统计已确认未收余额，含未发货及采购在途；实收部分不重复累计。',
 netReplenishment:'净补货左侧是直接和关联剩余需求扣有效库存、已确认采购及已有制造承诺后的净缺口；右侧是考虑冻结MOQ、订货倍数后的建议量。建议不代表已下订单。',
 stockTotal:'库存总数是指定时点、组织及物料的在库实物，包含待质检、质检中、已冻结、过期和已预留等部分；各限制可能重叠，不能直接相加或重复扣减。',
 stockAvailable:'库存可用须同时满足质量、适用放行、冻结限制、效期和未预留等条件。质量合格或已放行均不单独等于可用；期初值保留冻结运行时点，不扣本运行后续分配。',
 quality:'质量合格是检验结论，已放行是使用许可，库存可用还要检查冻结、效期和预留。待质检与质检中分开；当前没有独立质检进度操作，原始状态仅按来源显示。',
 transit:'采购确认是已确认但尚未收货的采购余额，包括未发货和采购在途；采购在途仅为实际已发未收的子集，不能与采购确认相加。缺少发运/收货数量时不推造在途或已到货量。',
 pending:'待补货按需要时点的剩余需求减有效覆盖后净算；外购缺口归待采购，自产缺口归待生产净需求。已确认采购、在制及计划产出只有日期、质量、效期和余额满足时才覆盖，不能重复相加。',
 replenishmentQty:'待采购净量与建议订购量分开。净量为0时建议量为0；净量大于0才考虑最小订货量及订货倍数。建议或模拟确认不会增加实际库存。',
 production:'待生产＝待确认净需求＋已确认未开工数量；生产中单列已开工未完成量，两者不重复。计划安排、生产中和已生产属于不同阶段。实际开工不能按计划日期推定；最终完工后通过适用质检的合格产出才称已生产，工序完成不等于已生产、入库或库存可用。',
 inProduction:'生产中＝累计实际已开工数量－累计实际完工数量。同批多工序不相加，不按计划日期自动认定开工；已完工待质检部分另列，不等于已生产。',
 produced:'已生产仅取制造执行记录中的最终完工且质检合格数量；缺质检依据显示“-”。不按完成比例、末道工序完成或入库量替代，也不与库存重复相加。',
 reserved:'已预留是供给与需求的数量占用，不扣库存总数；计划锁定限制任务调整，两者独立。转实际投料或解除时须关闭对应未耗预留，避免重复扣减。',
 issued:'已领料表示实际领取至线边，未投退料另记；领取不代表已投料。仓库和线边均属统计范围时只转位置，实际投料才扣减企业实物。当前无独立完整领退料账，不能把实际耗料改名为已领料。',
 consumed:'已投料是实际投入指定任务/工序的数量，与领料、预留分别记录。完成比例产生的是模拟估算，不能直接证明现场领料、投料或质量合格。',
 supplyBasis:'确认、预计和模拟是供给依据标签，不是实际已到货或已生产。未确认的预计到货/完工日期加？；预计日期到达不会自动生成实收、开工或放行事实。'
};
export const materialQualityLabel=value=>({合格:'质量合格',待检:'待质检',检验中:'质检中',冻结:'已冻结',冻结中:'已冻结'}[String(value??'').trim()]||String(value??'').trim()||'-');
const text=v=>String(v??'').trim();
export const materialNumber=v=>v===null||v===undefined||typeof v==='boolean'||text(v)===''||!Number.isFinite(Number(v))?null:Number(v);
export function stockQuality(row){
 const state=text(row['质量状态']),hold=text(row['库存冻结状态']),release=text(row['放行状态']);
 const holdBlocked=!!hold&&!['未冻结','已解除','冻结已解除'].includes(hold);
 const releaseBlocked=!!release&&!['已放行','无需独立放行'].includes(release);
 const passed=['合格','质量合格','已放行'].includes(state),pending=['待检','待质检'].includes(state),inspecting=['检验中','质检中'].includes(state),frozen=['冻结','已冻结','冻结中'].includes(hold)||['冻结','已冻结','冻结中'].includes(state);
 const known=['合格','质量合格','已放行','待检','待质检','检验中','质检中','冻结','已冻结','冻结中','不合格','质量不合格','拒收','过期','已过期'].includes(state)&&(!hold||['未冻结','已解除','冻结已解除','冻结','已冻结','冻结中'].includes(hold))&&(!release||['已放行','无需独立放行','待放行','禁止放行','未放行'].includes(release));
 return {qualified:known&&passed&&!holdBlocked&&!releaseBlocked,pending,inspecting,frozen,passed,known,label:materialQualityLabel(state),reason:!known?'质量、冻结或放行状态缺失/无法识别':frozen?'已冻结，须先解除适用限制':releaseBlocked?'尚未满足独立放行要求':!passed?'质量尚未合格或仍在质检':'仍须核放行时点、效期和预留'};
}
const confirmedStates=new Set(['已确认','采购确认','已下单','已确认未发货','已确认待发货','已下单未发货','已下单未到货','已下单在途','已确认在途','已发货','已发运','运输中','在途','采购在途','已发货在途','已发运在途','部分收货','部分已收货']);
export function purchaseConfirmation(status){
 const state=text(status),confirmed=confirmedStates.has(state);
 return {confirmed,reason:confirmed?'有明确采购确认依据；未收余额包括未发货与采购在途':!state?'未保存确认状态':'状态未明确确认或已取消/收货/关闭；不纳入采购确认'};
}
// Missing execution facts stay null. For legacy rows, the recorded ordered
// quantity remains a reference balance; it is never presented as actual receipt.
export function purchaseBalance(row){
 const read=keys=>{const entries=keys.filter(k=>text(row[k])!=='').map(k=>materialNumber(row[k]));return !entries.length?{value:null,present:false}:entries.some(x=>x===null||x<0)||entries.some(x=>Math.abs(x-entries[0])>1e-8)?{value:null,present:true,invalid:true}:{value:entries[0],present:true};};
 const ordered=read(['订购数量']),net=read(['净未收数量']),received=read(['已收数量','累计实收量','已到货数量']),cancelled=read(['已取消未执行数量','已取消数量']),shipped=read(['已发货数量','累计已发运量']),transit=read(['实际在途数量']);
 let invalid=[ordered,net,received,cancelled,shipped,transit].some(v=>v.invalid),quantity=net.present?net.value:ordered.value===null?null:ordered.value-(received.value??0)-(cancelled.value??0);
 if(quantity!==null&&quantity<0)invalid=true;
 if(ordered.value!==null&&(received.value??0)+(cancelled.value??0)>ordered.value+1e-8)invalid=true;
 if(ordered.value!==null&&quantity!==null&&quantity>ordered.value+1e-8)invalid=true;
 if(ordered.value!==null&&quantity!==null&&quantity+(cancelled.value??0)>ordered.value+1e-8)invalid=true;
 if(net.present&&received.present&&ordered.value!==null&&quantity!==null&&Math.abs(quantity-(ordered.value-received.value-(cancelled.value??0)))>1e-8)invalid=true;
 let inTransit=transit.present?transit.value:shipped.present&&received.present?shipped.value-received.value:null;
 if(inTransit!==null&&(inTransit<0||quantity!==null&&inTransit>quantity+1e-8))invalid=true;
 if(shipped.value!==null&&ordered.value!==null&&shipped.value>ordered.value+1e-8)invalid=true;
 if(shipped.value!==null&&ordered.value!==null&&shipped.value+(cancelled.value??0)>ordered.value+1e-8)invalid=true;
 if(transit.present&&shipped.value!==null&&(inTransit>shipped.value+1e-8||received.value!==null&&Math.abs(inTransit-(shipped.value-received.value))>1e-8))invalid=true;
 const confirmation=purchaseConfirmation(row['在途状态']),quality=text(row['质量状态']),hold=text(row['库存冻结状态']);
 const restricted=!!quality&&!['合格','质量合格','已放行'].includes(quality)||!!hold&&!['未冻结','已解除','冻结已解除'].includes(hold);
 const unconfirmedOrder=!!text(row['采购订单编号'])&&['未确认','待确认','待确认在途','未确认在途','已下单未确认','已下订单未确认','待供应商确认','已提交待确认'].includes(text(row['在途状态']));
 const proposed=unconfirmedOrder||['未确认','待确认','草稿','建议','拟下单','未下单','待确认在途','未确认在途'].includes(text(row['在途状态']));
 return {...confirmation,proposed,unconfirmedOrder,quantity:invalid?null:quantity,received:received.invalid?null:received.value,inTransit:invalid?null:inTransit,ordered:ordered.value,cancelled:cancelled.value,invalid,eligible:confirmation.confirmed&&!invalid&&!restricted&&quantity!==null,reason:invalid?'采购数量矛盾或无效：请核对订购、实收、取消与发运余额':restricted?'采购确认记录受质量或冻结限制':confirmation.reason,balanceBasis:net.present?'采用明确净未收余额':received.present||cancelled.present?'订购数量－已收数量－已取消未执行数量':'未提供实收/取消明细，按原记录订购数量展示；不推定已到货为0'};
}
