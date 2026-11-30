export function productionStateTable(state,{group,amount,finish},subset=state.facts,id='production',title='制造批次状态与执行依据'){
 return group(id,title,[['id','制造批次'],['need','需求/来源'],['planned','计划数量'],['unstarted','已确认未开工'],['progress','生产中'],['completed','实际完工'],['qualified','已生产（质检合格）'],['finish','预计完工'],['source','数据来源'],['basis','计算依据']],subset.map(f=>({id:f.id,need:f.need,planned:amount(f.planned),unstarted:amount(f.unstarted),progress:amount(f.inProgress),completed:amount(f.completed),qualified:amount(f.qualified),finish:finish(f.finish)+(f.failed||!f.scheduled?'？':''),source:f.source,basis:f.issues.length?f.issues.join('；'):f.basis+(f.qualityEvidence!=='-'?'；质检依据 '+f.qualityEvidence:'；未提供质检依据编号')})),'同批多工序只计一次；质量合格产出与入库、可用库存分别记录，不因计划日期或完成比例自动转为实际。缺失显示“-”，明确0保留0。');
}
export function productionStateCard(state,metric,tools){
 const {amount,finish,range,day,group}=tools,fields=[],steps=[],groups=[],add=(label,value)=>fields.push({label,value});let summary;
 if(metric==='production'){
  summary='待生产'+amount(state.pending)+'，其中待确认净需求'+amount(state.unconfirmed)+'、已确认未开工'+amount(state.confirmedUnstarted)+'；生产中在同栏右侧显示。';
  add('待生产',amount(state.pending));add('待确认净需求',amount(state.unconfirmed));add('已确认未开工',amount(state.confirmedUnstarted));add('已确认预计完工',range(state.pendingPeriod.from,state.pendingPeriod.to,finish));
  steps.push({title:'分开尚未开工的两层',formula:'待生产 = 待确认净需求 + 已确认未开工数量',description:'前者尚待形成或确认生产安排，后者已有冻结生产任务或明确确认的制造计划。实际已开工的剩余量转到“生产中”，不重复累计。'},{title:'计算待确认净需求',formula:'待确认净需求 = max(来源剩余需求 − 有效库存/采购确认覆盖 − 已有制造承诺覆盖, 0)',description:state.note},{title:'核对已确认未开工',formula:'已确认未开工 = 确认批次计划数量 − 累计实际已开工数量',description:'仅依据同批执行记录或保存的任务状态；计划日期到达不会自动变为实际开工。未确认草案数量不直接加到净需求，避免重复。'});
  groups.push(productionStateTable(state,tools,state.facts.filter(f=>f.confirmed&&f.unstarted!==0),'production','已确认未开工批次'));
  groups.push(group('production-net','待确认净需求及覆盖依据',[['id','需求/来源'],['kind','类型'],['quantity','剩余需求'],['covered','已有覆盖'],['pending','待确认净需求'],['day','需要日期'],['basis','覆盖依据']],state.netFacts.map(f=>({id:f.id,kind:f.kind,quantity:amount(f.quantity),covered:amount(f.covered),pending:amount(f.pending),day:day(f.day),basis:f.coverage.map(s=>s.id+' '+amount(s.quantity)+'（'+s.basis+'）').join('；')||f.basis})),state.note));
 }else if(metric==='inProduction'){
  summary='生产中剩余预计产出'+amount(state.inProgress)+'，仅统计已有开工依据、尚未完成的部分。';
  add('生产中',amount(state.inProgress));add('预计完工',range(state.progressPeriod.from,state.progressPeriod.to,finish));add('有开工/数量缺失的批次',state.facts.filter(f=>f.inProgress!==0).length+' 批');
  steps.push({title:'确认实际开工依据',formula:'采用制造执行记录、期初在制或已保存的开工/完成状态',description:'不按计划开始日期推定已开工；部分开工按明确数量分层，未开工部分仍留待生产。'},{title:'只计尚未完成部分',formula:'生产中 = 累计实际已开工数量 − 累计实际完工数量',description:'同一制造批次按产出基准计量，多道工序不相加。已完工待质检部分已离开生产中，但不直接认定为已生产。'},{title:'区分预计与实际',formula:'预计完工日期来自冻结最终工序或执行记录的预计日期',description:'预计日期不能自动生成完工、质检合格或入库事实；续作失败和缺日期继续显示风险。'});
  groups.push(productionStateTable(state,tools,state.facts.filter(f=>f.inProgress!==0),'production','生产中批次'));
 }else{
  summary='已生产（最终完工且质检合格）'+amount(state.produced)+'。'+(state.produced===null?'缺少完整质检数量依据，未把工序完成量当作合格产出。':'该数量不等于已入库、库存可用或实际交付。');
  add('已生产',amount(state.produced));add('已完工尚未确认为合格',amount(state.awaitingQuality));
  steps.push({title:'采用明确的合格产出记录',formula:'已生产 = 同批累计最终完工且通过适用质检的合格数量',description:'从制造执行记录读取质检合格数量；必须同时有实际开工、完工数量且质量数量不超过完工量。质检报告或免检批准可在依据编号中追溯。'},{title:'保留质量边界',formula:'已完工尚未确认为合格 = 实际完工数量 − 质检合格数量',description:'其中可能包括待质检、质检中或不合格，未提供进一步状态时不猜测各自数量。没有质检数量不能用完成比例、末道工序完成或入库量代替。'},{title:'避免重复计入供给',formula:'已生产与库存总数不直接相加',description:'入库、放行和占用仍按各自凭证判断；此指标不回写库存，不替原计划新增实物供给。'});
  groups.push(productionStateTable(state,tools,state.facts.filter(f=>f.completed!==0||f.qualified!==null),'production','完工与质检依据'));
 }
 return {summary,fields,steps,groups};
}
