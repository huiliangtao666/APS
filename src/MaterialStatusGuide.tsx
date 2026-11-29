import {useState} from 'react';
import {CapacityDialog} from './CapacityDialog';
import {materialHelp} from './lib/material-status.mjs';
import './CapacityOverview.css';
const sections=[['库存总数','stockTotal'],['库存可用与质量','stockAvailable'],['采购确认 / 采购在途 / 已到货','transit'],['待补货与建议订购量','pending'],['最小订货量与订货倍数','replenishmentQty'],['待质检 / 质检中','quality'],['待生产（待确认 / 已确认未开工）','production'],['生产中','inProduction'],['已生产（质检合格）','produced'],['已预留与计划锁定','reserved'],['已领料','issued'],['已投料','consumed'],['事实 / 计划 / 模拟','supplyBasis']];
export function MaterialStatusGuide(){
 const [open,setOpen]=useState(false);
 return <><button type="button" onClick={()=>setOpen(true)}>物料状态与口径</button>{open&&<CapacityDialog title="物料状态与数量口径" onClose={()=>setOpen(false)}><div className="capacity-intro"><p>先区分实物、计划和模拟，再核对数量及所处时点。状态可以交叉，受限数量不能简单相加。</p>{sections.map(([name,key])=><details key={key}><summary>{name}</summary><p>{materialHelp[key]}</p></details>)}<p>维护原始状态和执行数量会生成新输入版本；历史计划保留原冻结输入和结果。制造执行记录可导入或手工维护开工、完工和质检合格数量；当前没有独立的质检流程、领退料、收货或合格入库业务闭环，不以新增说明代替实际执行记录。</p></div></CapacityDialog>}</>;
}
