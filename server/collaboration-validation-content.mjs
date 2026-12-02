import {baseRuleEntries} from './rules-knowledge.mjs';
import {validationManifest} from './collaboration-validation.generated.mjs';
export {validationManifest};
const git='https://github.com/huiliangtao666/APS';
const doc=(label,path)=>({label,url:git+'/blob/main/'+path});
const folder=(label,path)=>({label,url:git+'/tree/main/'+path});
const proposals='docs/requirements/proposals/';
const boundary='这些资料用于业务解释、交互走查和仿真核对；归档和原型运行不代表当前产品已实现、现场参数已批准或业务验收已通过。';
const asset=id=>({id,kind:validationManifest.assets[id].kind,name:validationManifest.assets[id].name,private:validationManifest.assets[id].private});
const rules=(...keys)=>baseRuleEntries.filter(rule=>keys.includes(rule.key)).map(({id,number,title})=>({id,number,title}));
const sections=(operation,expect,data)=>[
 {title:'如何验证',lines:operation},
 {title:'应当核对什么',lines:expect},
 {title:'配套数据与适用边界',lines:[data,boundary]},
];
const prototype=(id,title,date,version,summary,operation,expect,data,related,links,ruleKeys=[])=>({
 id:'prototype-'+id,title,createdAt:date,meta:'交互原型 · '+version,validationKind:'prototype',status:'设计仿真资料',summary,
 sections:sections(operation,expect,data),assets:[id,...related].map(asset),relatedRules:rules(...ruleKeys),links,
});
export const validationPrototypes=[
 prototype('flow-r1','从准备订单到确认方案的完整交互','2026-10-31','D0 r1','按准备、补缺、试排、核对和保存的顺序，理解每一步该提供什么、看到什么。',
  ['点击步骤导航，尝试补全资料、查看冻结方案，并在对话框中修改示例条件。'],
  ['核对缺项是否能定位、步骤切换是否保留上下文，以及示例方案的保存与确认边界是否说清。'],
  '原型自带离线样例。所有运行、确认和审批都发生在原型内，不连接当前应用。',[],
  [folder('原始流程设计与走查记录','docs/design/CR-UIUX-FLOW-20261031/D0-r1')],['input-validity','plan-confirmation']),
 ...['r1','r2'].map(version=>prototype('import-'+version,'导入、补缺与试排流程（'+version.toUpperCase()+'）','2026-11-02',version,
  '从两份工作簿的导入开始，逐步查看差异、缺项和试排结果。',
  ['体验导入、差异核对、缺项定位、就绪检查和试排；对照两个版本了解交互修改。'],
  ['核对数据和参数的角色是否清楚、未确认数据是否影响当前方案，以及为什么能排或不能排。'],
  '原型内置的是合成设计夹具，配套场景和预期保存在对应设计目录。它不是完整业务工作簿的真实导入结果。',[],
  [folder('场景、预期及来源核验',proposals+'CR-INPUT-SCHED-UX-20261102/'+version)],['input-validity','import-atomicity'])),
 ...['r1','r2'].map(version=>prototype('bulk-'+version,'大量导入差异的分页与定位（'+version.toUpperCase()+'）','2026-11-02',version,
  '数据量大时，先看变更概览，再找到某张表、某条记录和某个字段的变化。',
  ['切换样例规模，按表和变更类型筛选，翻页并展开一条记录的字段差异。'],
  ['分别核对 1,830 条记录与 7,320 个变化字段，以及 7,320 条记录的独立规模；不能把字段数当成记录数。'],
  '原型使用可重复生成的合成差异，生成公式、分表数量和预期另有 JSON；不把合成字段当作生产字段。',[],
  [folder('差异生成规则与独立预期',proposals+'CR-INPUT-SCHED-UX-20261102/large-preview-'+version)],['input-validity','import-atomicity'])),
 prototype('readiness-r2','从就绪检查定位缺失资料','2026-11-02','A2 r2','点击不能试排的原因，直接找到缺失或不一致的资料。',
  ['切换就绪条件，点击问题定位，展开字段说明，再回到检查结果。'],
  ['核对缺项、字段和来源能否互相定位；资料不足时不能用默认值把问题隐藏。'],
  '原型中的缺项和处理结果属于设计夹具；实际应用仍须对当前输入重新检查。',[],
  [folder('就绪定位设计及自检',proposals+'CR-INPUT-SCHED-UX-20261102/large-preview-r2')],['input-validity']),
 ...['r2','r3'].map(version=>prototype('query-'+version,'五类业务查询与完整仿真数据（'+version.toUpperCase()+'）','2026-11-02',version,
  '从物料、库存、工艺、资源和日期等业务视角查询同一组仿真数据，并追到具体明细。',
  ['切换查询类别，筛选产品和日期，展开业务明细；R3 还可核对默认全选和多选操作。'],
  ['核对筛选后的汇总与明细是否对应、日期和计量单位是否明确，以及冻结数据是否被误认为现场事实。'],
  '完整 HTML 自带原型数据。B、P 两份原件与设计清单的 SHA-256 一致；原型产生的任务和建议仍属于设计夹具。',['original-meat'],
  [doc('原型与数据来源清单',proposals+'CR-QUERY-REPORTS-20261102/'+(version==='r2'?'r1/06-原型及来源清单.json':'default-all-r2/04-原型身份.json'))],['input-validity','parameter-precedence'])),
 prototype('equipment-day','设备排程、资源占用和风险联查','2026-11-02','紧凑日版','在设备甘特、需求交付、负荷、人员工装和物料风险之间追查同一项任务。',
  ['选择设备或任务，切换六类视图，展开资源和物料说明，再核对关联需求。'],
  ['核对工序先后、资源占用和风险说明能否互相解释；布局用的整日槽位不能冒充实际加工时长。'],
  '完整原型与来源清单校验一致，使用原始 B、P 仿真数据及独立展示夹具。',['original-meat'],
  [doc('设备原型版本与夹具边界','docs/design/equipment-view-20261102/r1/03-来源与版本.json')],['input-validity','protection-locks']),
 prototype('equipment-minute','分钟排程与半小时刻度展示','2026-11-02','分钟版 r1','业务排程按分钟保存，界面以半小时刻度展示，并能查看任务的真实起止时间。',
  ['切换设备、需求和资源视图，展开任务，核对分钟时长、班次、清洗和资源区间。'],
  ['核对 17 分钟工序不会因显示刻度变成 30 分钟；原型展示任务不能当成求解器输出。'],
  '配套原始 B、P 和分钟补充工作簿。完整 V2.0 数据是后续独立版本，另列，不能与本原型夹具混用。',['original-meat','minute-supplement'],
  [folder('分钟展示设计与静态核对',proposals+'CR-EQUIPMENT-SCHEDULE-VIEW-20261102/r1')],['time-origin','input-validity']),
 prototype('mps-r1','生产主计划报表与独立算例','2026-11-03','报表 r1','在同一报表中查看需求、供给、预计库存和缺口，再追查指标的计算依据。',
  ['切换物料、日期和报表明细，对照独立报表算例，核对汇总与逐日变化。'],
  ['核对期初、到料、产出、需求和预计结存的衔接；未声明的补库公式和业务默认值不自动生效。'],
  '原型、独立 JSON 算例、指标口径和验收步骤来自同一用户上传设计包。',['mps-oracle','mps-package'],[],['input-validity']),
 prototype('capacity-r1','综合产能、瓶颈与改善条件','2026-11-07','综合产能 r1','按产品比例和资源条件试算产能，查看瓶颈和条件变化的影响。',
  ['调整原型中的产品组合和分析条件，查看设备、人员、工装及物料的解释。'],
  ['核对容量口径、计量单位和瓶颈依据；原型数字不作为当前生产计划或已批准参数。'],
  '原型自带离线分析数据，不读取或修改当前排程结果。',[],
  [doc('交互原型原始文件','public/prototypes/capacity-overview-20261107.html')],['input-validity']),
];

const uatTitles=['最小排程与可视核对完整流程','工厂日历继承与设备停机','同线并行设备争用一套工装','机器工装可行但人员不足','物料到达与前四类约束组合','三任务与两套工装的容量边界','工装归还时间与工序后延占用','任务人数与技能班次组合边界','库存预留、质量效期与 BOM 精确齐套','BOM 净缺料 0.1 千克的不可排边界','配置错误须在排程前阻止','完整路线与冷却等待窗联合排程','合炉 500 千克与冷却 480 千克恰好满足','合炉后冷却不足须联动拆炉','已执行保护及增人无交期改善的试算','两产线共用库存、工装和人员','完整工艺下原交期不可能满足','修改配置后重算并保留原方案'];
export const validationUat=uatTitles.map((title,index)=>{
 const n=String(index+1).padStart(2,'0'),base='sample-data/UAT-'+n+'/baseline-v0.3',id='uat-'+n;
 return {id,title:'UAT-'+n+' · '+title,validationKind:'scenario',meta:'v0.3 完整场景 · 19 类输入',status:'仿真资料',summary:'通过完整输入、操作步骤、候选和参考安排，核对“'+title+'”。',
  sections:sections(['先阅读操作与边界说明，选择完整输入或本阶段输入中的一组，按当前产品支持范围执行。','对照候选安排、参考安排和预期断言，记录实际结果；完整组和阶段组不能同时导入。'],
   ['核对数量、时间和各项已启用约束。参考安排是一种可行样例，不要求得到完全相同的排序。',index===10?'本场景故意包含错误配置，应当验证拦截，不能作为正常演示数据。':index===15?'两产线资料存在，不代表当前版本已实现或获准恢复该功能。':'候选安排可能故意包含冲突，需用原始断言判断，不能直接当作正确结果。'],
   '每套包含 19 类完整 CSV、19 类阶段 CSV、导入顺序、业务步骤、预期断言、完整输入与参考 JSON、参考/候选安排和三张 SVG。没有发现与每套数据一一对应的独立 HTML 原型，不能用其他原型的演示结果冒充本场景执行。'),
  assets:[asset(id)],relatedRules:rules(index===14?'protection-locks':'input-validity'),links:[doc('业务步骤与边界',base+'/业务操作与边界说明.txt'),folder('19 类完整输入',base),folder('19 类阶段输入',base+'/本阶段导入数据'),doc('预期问题与验收断言',base+'/预期问题与业务验收断言.csv'),doc('完整输入与参考结果',base+'/场景完整输入与参考结果.json'),folder('数据关系与参考附图',base+'/visuals')]};
});
const data=(id,title,summary,detail,links=[],related=[])=>({id:'dataset-'+id,title,validationKind:'dataset',meta:'完整仿真数据与核对资料',status:'仿真资料',summary,
 sections:sections(['先核对文件版本和输入角色，再按配套说明选择用于验证的资料。'],['用配套断言或独立算例判断结果；保留原始文件和实际执行证据。'],detail),assets:[id,...related].map(asset),links});
export const validationDatasets=[
 data('original-meat','原始肉食品仿真数据 B 与配置 P','保存查询和设备原型实际引用的两份完整工作簿。','两份原件与设计来源清单的 SHA-256 一致。P 的角色是权威配置，B 是业务资料；原型中的演示任务并不全是原件中的事实。',[doc('原始数据与原型的对应关系',proposals+'CR-QUERY-REPORTS-20261102/r1/06-原型及来源清单.json')]),
 data('meat-v2','完整 V2.0 分钟版肉食品仿真数据','完整业务与参数工作簿包含 140 个产品、317 条 BOM、127 条工艺路线和 181 项参数目录。','原包的两份工作簿与 V2.0 来源清单逐项校验一致。包括分钟生产、资源、班次、清洗及基础输入；旧展示任务不能代替本版生产输入。',[doc('完整版本说明',proposals+'CR-EQUIPMENT-SCHEDULE-VIEW-20261102/dataset-v2-r2/01-完整版本与CR执行说明.txt'),doc('数据版本、规模与校验来源',proposals+'CR-EQUIPMENT-SCHEDULE-VIEW-20261102/dataset-v2-r2/04-数据版本与来源清单.json')]),
 data('second-user-r2','第二用户场景的肉食品仿真数据 R2','保留第二用户场景的独立业务工作簿，避免与首套数据和分钟版混用。','此为用户上传的第二场景 R2 原件，是否可导入及采用哪些配置仍须按目标版本检查。'),
 data('daily-package','每日模拟与日结的三日独立算例（历史设计）','把三天的生产、需求、采购和日结串起来，核对上一天如何承接下一天。','保留原设计包的业务字典、验收场景、三日 JSON 和日结示例。此处归档历史验证资料，不恢复已从应用移除的每日模拟器入口。',[],['daily-oracle']),
];
export const extraValidationEntries=[...validationPrototypes,...validationUat,...validationDatasets];
