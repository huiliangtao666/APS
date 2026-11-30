// Independent allocation checker: do not call the planner's qualification or
// balance helpers. Reconstruct the source limit from the frozen input.
export function checkedStockQuality(row){
 row={...row,...Object.fromEntries(['质量状态','库存冻结状态','放行状态'].map(k=>[k,String(row[k]??'').trim()]))};
 return ['合格','质量合格','已放行'].includes(row['质量状态'])&&(!row['库存冻结状态']||['未冻结','已解除','冻结已解除'].includes(row['库存冻结状态']))&&(!row['放行状态']||['已放行','无需独立放行'].includes(row['放行状态']));
}
export function checkedPurchaseSource(row){
 row={...row,...Object.fromEntries(['质量状态','库存冻结状态'].map(k=>[k,String(row[k]??'').trim()]))};
 const amount=names=>{
  const values=names.filter(k=>row[k]!==undefined&&row[k]!==null&&String(row[k]).trim()!=='').map(k=>typeof row[k]==='boolean'?NaN:Number(row[k]));
  return !values.length?null:values.some(v=>!Number.isFinite(v)||v<0||Math.abs(v-values[0])>1e-8)?NaN:values[0];
 };
 const order=amount(['订购数量']),received=amount(['已收数量','累计实收量','已到货数量']),cancel=amount(['已取消未执行数量','已取消数量']),net=amount(['净未收数量']),shipped=amount(['已发货数量','累计已发运量']),transit=amount(['实际在途数量']);
 const capacity=net??(order===null?NaN:order-(received??0)-(cancel??0));
 let valid=[order,received,cancel,net,shipped,transit].every(v=>v===null||Number.isFinite(v))&&Number.isFinite(capacity)&&capacity>=0;
 if(order!==null&&(capacity>order+1e-8||(received??0)+(cancel??0)>order+1e-8||shipped!==null&&shipped>order+1e-8))valid=false;
 if(order!==null&&(capacity+(cancel??0)>order+1e-8||shipped!==null&&shipped+(cancel??0)>order+1e-8))valid=false;
 if(net!==null&&received!==null&&order!==null&&Math.abs(net-(order-received-(cancel??0)))>1e-8)valid=false;
 const underway=transit??(shipped!==null&&received!==null?shipped-received:null);
 if(underway!==null&&(underway<0||underway>capacity+1e-8))valid=false;
 if(transit!==null&&shipped!==null&&(transit>shipped+1e-8||received!==null&&Math.abs(transit-(shipped-received))>1e-8))valid=false;
 const confirmed=['已确认','采购确认','已下单','已确认未发货','已确认待发货','已下单未发货','已下单未到货','已下单在途','已确认在途','已发货','已发运','运输中','在途','采购在途','已发货在途','已发运在途','部分收货','部分已收货'].includes(String(row['在途状态']??'').trim());
 const quality=confirmed&&valid&&(!row['质量状态']||['合格','质量合格','已放行'].includes(row['质量状态']))&&(!row['库存冻结状态']||['未冻结','已解除','冻结已解除'].includes(row['库存冻结状态']));
 return {capacity,quality};
}
