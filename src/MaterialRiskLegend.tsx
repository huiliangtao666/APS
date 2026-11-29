export const materialRiskLegendItems=[
  ['stock','期初库存','运行期初可用库存数量；总库存及质量分类见左侧期初库存和明细。'],
  ['conditional','预计到货','采购确认未收余额的预计到货日期与数量，包含未发货部分；到货后仍须检验、放行。'],
  ['supply','预计生产','最终产出日期与数量；未确认按最小周期推算并加？。同批不累加工序数量，也不把投料分配当成产出；预计完成不等于已生产（质检合格）。'],
  ['gap','待采购（发起）','显示计划/建议发起日期和数量；起始日期不加问号；未确认到货按最短采购周期推算并在到货节点加？，不表示已经下单。'],
  ['reference','待采购（到货）','已确认显示计划到货日；未确认按最短采购周期显示预计到货日和数量并加？，不画跨日横条；不等于实物到货。'],
  ['production','待生产（开始 / 结束）','始、终分别表示生产开始与最终产出，属于同一批次，不能相加；未形成确认生产计划时按最小生产周期推算结束日期并加？，开始节点不加问号。'],
  ['expiry','质保到期','按保存的库存或在途批次到期边界显示数量；是否已被计划消耗请查看计算明细。'],
  ['issue','运行问题','显示排程受阻原因，并明确是否需补料及有依据的数量；资源或工序问题不自动等于缺料。'],
 ];
export function MaterialRiskLegend(){
 return <div className="equipment-legend risk-legend material-legacy-legend">{materialRiskLegendItems.map(([tone,label,title])=><span key={tone} title={title}><i className={'risk-'+tone+'-key'}/>{label}</span>)}<small>始 / 终为同批两个时点，不重复计量；？仅标记未确认的预计到货 / 完工日期，数量以来源记录为准</small></div>;
}
