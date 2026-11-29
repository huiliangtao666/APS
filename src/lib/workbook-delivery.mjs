const n=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null;
export function deliveryQuantities(r){
 const total=n(r.quantity),completed=n(r.completedQuantity)??0;
 const scheduled=n(r.scheduledQuantity)??(r.status==='scheduled'&&total!==null?Math.max(0,total-completed):null);
 const remaining=n(r.unplannedQuantity)??(total!==null&&scheduled!==null?Math.max(0,total-completed-scheduled):null);
 return {total,completed,scheduled,remaining};
}
export function deliveryStatus(r){
 const q=deliveryQuantities(r);
 if(r.status==='unplanned')return q.remaining>0&&q.completed+(q.scheduled??0)>0?'部分已排':'未排';
 if(r.status!=='scheduled')return '状态未提供';
 if(typeof r.lateDays!=='number'||!Number.isFinite(r.lateDays)||!r.arrivalDate)return '已排·交付待核';
 return r.lateDays>0?`迟到 ${r.lateDays}天`:'按期';
}
