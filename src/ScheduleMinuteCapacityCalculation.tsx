import {capacityNumber as num} from './CapacityDialog';
import './CapacityCalculation.css';

const choices={equipment:'设备',tools:'工装',crew:'班组'};
type Kind=keyof typeof choices;
type MinuteTerm={productId:string;materialId:string;routeId:string;operation:string;sourceRow:number|null;quantityPerKg:number;mix:number;batchKg:number;durationMinutes:number;laborMinutes:number;releaseMinutes:number;people:number;tools:number;coefficient:number;contribution:number};
type MinuteConstraint={id:string;kind:Kind;name:string;unit:string;budget:number;costPerKg:number;limit:number;source:{table:string;key:string};terms:MinuteTerm[]};
type MinuteTheory={selected:{date:string;total:number;byKind:Record<Kind,number|null>;bottlenecks:MinuteConstraint[];constraints:MinuteConstraint[];products:{id:string;name:string;sharePct:number}[]}};
const precise=(n:number)=>n.toLocaleString('zh-CN',{maximumSignificantDigits:7});

export function ScheduleMinuteCapacityCalculation({theory,category,onConstraint}:{theory:MinuteTheory;category?:Kind;onConstraint:(id:string)=>void}){
 const {selected}=theory;
 const constraints=selected.constraints.filter(r=>!category||category===r.kind);
 return <div className="capacity-calculation">
  <p className="capacity-intro">{selected.date} · {category?choices[category]+'上限':'联合上限'} <strong>{num(category?selected.byKind[category]:selected.total)} 千克/日</strong>。</p>
  <p>以本次需求的质量配比展开制造 BOM。每个资源的可用预算除以组合每千克成品所需的资源量，取约束最紧的一项。各类上限可用于定位优先改善项。</p>
  <p>设备采用作业窗口、已知停机、并发占位和日投产上限。工装按实体与工序后的释放时刻计量。班组按可用人数和参与分钟计量。</p>
  {!category&&<p>质量配比 {selected.products.map(p=>p.id+' '+num(p.sharePct)+'%').join(' · ')}</p>}
  {constraints.map(row=><details className="capacity-calc-step" key={row.id}>
   <summary>{row.name} · {num(row.limit)} 千克/日{selected.bottlenecks.some(r=>r.id===row.id)?' · 联合瓶颈':''}</summary>
   <p>预算 {precise(row.budget)} {row.unit} ÷ 单位占用 {precise(row.costPerKg)} {row.unit}/千克成品。来源 {row.source.table} · {row.source.key}。</p>
   <div className="capacity-scroll"><table><thead><tr><th>成品 / 工序</th><th>批量与工艺分钟</th><th>制造用量 / 配比</th><th>每千克占用贡献</th></tr></thead><tbody>
    {row.terms.map((t,i)=><tr key={t.productId+'|'+t.routeId+'|'+i}><td>{t.productId} / {t.operation}<small>{t.materialId} · {t.routeId}{t.sourceRow===null?'':' · 原行 '+t.sourceRow}</small></td><td>{num(t.batchKg)} 千克 / {num(t.durationMinutes)} 分钟<small>{row.kind==='tools'?t.tools+' 套 · 后延 '+t.releaseMinutes+' 分钟':row.kind==='crew'?t.people+' 人 · 参与 '+num(t.laborMinutes)+' 分钟':''}</small></td><td>{precise(t.quantityPerKg)} 千克 / {num(t.mix*100)}%</td><td>{precise(t.coefficient)} × {precise(t.quantityPerKg)} × {precise(t.mix)} = {precise(t.contribution)}</td></tr>)}
   </tbody></table></div>
   {category&&<button type="button" onClick={()=>onConstraint(row.id)}>查看全部资源计算</button>}
  </details>)}
  <p>该理论上限采用连续批量折算。清洗顺序、最大等待、既有占用、物料、批次整数和交期对可排量的影响，通过真实分钟重排核对。</p>
 </div>;
}
