// Readable history is derived from the saved interaction and outcome. The
// execution scope and identifiers remain in the original audit structures.
export function workbookChangeConversation({source,outcome,change,confirmation}){
 const messages=[];
 if(confirmation)messages.push({speaker:'user',text:confirmation});
 else messages.push({speaker:'record',text:source==='assistant'?'已采用 AI 助手建议的排程结果。':source==='capacity'?'已采用瓶颈分析建议的排程结果。':'用户已手工采用这份排程结果。'});
 if(outcome?.summary)messages.push({speaker:'assistant',text:outcome.summary});
 const before=change?.before,after=change?.after;
 if([before?.scheduled,after?.scheduled,before?.late,after?.late].every(Number.isFinite))
  messages.push({speaker:'record',detailKind:'coverage',text:'完整排入的需求由'+before.scheduled+'条变为'+after.scheduled+'条，预计迟交的需求由'+before.late+'条变为'+after.late+'条。'});
 const affected=outcome?.affectedDemands||[];
 if(affected.length){
  const unplanned=affected.filter(d=>d.status==='unplanned').length,delivery=affected.filter(d=>d.arrivalChanged).length,assignment=affected.filter(d=>d.assignmentsChanged).length;
  const changes=[unplanned?'有'+unplanned+'条原已排需求变为未排':null,delivery?'有'+delivery+'条需求的到货时间发生变化':null,assignment?'有'+assignment+'条需求的工序安排发生变化':null].filter(Boolean);
  if(changes.length)messages.push({speaker:'record',detailKind:'impact',text:'与原计划相比，'+changes.join('，')+'。'});
 }
 return messages;
}
