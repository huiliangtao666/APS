const document=(label,path)=>({label,path});
const issue=(label,number)=>({label,url:`https://github.com/huiliangtao666/APS/issues/${number}`});
const baseline='docs/requirements/baselines/APS-BL-002-V2';
const revision='docs/requirements/revisions/APS-V2.1-20261107';
const daily='docs/requirements/change-requests/CR-DAILY-INTEGRATION-20261108';

export const businessContent={
 requirements:[
  {id:'v2',title:'V2 · 当前需求基线',meta:'2026年11月4日 · 已批准',summary:'从准备需求和资源开始，按规则试排，核对未排原因和交付日期，再选择采用、查看或导出计划。',
   sections:[{title:'主要范围',lines:['管理产品、物料、配方、工序、设备、工装、人员和工作日历。','连接需求、库存、在制、预计到料和排程，支持查询、独立检查和重新试算。','区分计划、模拟执行和实际业务数据，保留每次计算采用的资料与确认记录。']}],
   links:[document('V2 需求设计说明',baseline+'/requirements-design.md'),document('V2 阅读说明',baseline+'/README.md')]},
  {id:'v21',title:'V2.1 · 页面与流程设计修订',meta:'2026年11月7日 · 设计修订',summary:'基于 V2 补齐日常操作的设计，覆盖插单、同基准多方案比较、生产主计划、物料与排程粒度。',
   sections:[{title:'业务人员会看到的变化',lines:['插单在同一页完成任务准备、试排和影响核对。','多方案保留同一个原始计划，比较结果后再选定方案。','主计划按日显示需求、计划、差额与取数依据，物料维护保留来源和变更记录。','日计划和分钟计划的使用、切换与数据要求在本版说明。']}],
   links:[document('V2.1 需求与设计全文',revision+'/requirements-design.md'),document('业务变化摘要',revision+'/change-summary.md'),document('页面与交互说明','docs/ui/aps-ui-ux-v2.1.md')]},
  {id:'daily',title:'每日联动 · 需求变更',meta:'2026年11月8日 · 每日业务闭环',summary:'把需求、库存、生产、排程、补货和报表放进同一个业务日流程。',
   sections:[{title:'使用顺序',lines:['准备当天资料并确认输入，再排程、插单或比较方案。','采用计划后登记实际耗料、产出和发货，分别处理采购和收货。','日结保存当天结果，下一日继续处理未完成需求和未收采购。']}],
   links:[document('每日联动业务变更说明',daily+'/README.md'),document('日结与收发验证说明',daily+'/USER-VALIDATION.md'),issue('查看变更单与当前进度',170)]},
  {id:'dual',title:'按天与按分钟排程 · 需求变更',meta:'2026年11月6日 · 计划粒度',summary:'按天计划用于总量、资源和交期判断，分钟排程用于精确工序与资源占用。',
   sections:[{title:'核对重点',lines:['明确本次使用的粒度、同一版本的业务输入与参数，以及切换后需要重新检查的条件。','核对查询报表、采用计划和导出与所选粒度及版本一致。']}],
   links:[document('双粒度设计章节',revision+'/requirements-design.md'),issue('查看变更单与当前进度',157)]},
  {id:'v03',title:'v0.3 · 历史需求基线',meta:'单产线试排 · 历史版本',summary:'建立 APS 的基础业务规则，覆盖数据导入、工序资源约束、计划计算、交期检查、异常和归档。',
   sections:[{title:'适用范围',lines:['最初以单产线和分阶段交付为主，后续版本按批准范围补充功能。','可按历史基线查原需求和验收范围。当前设计范围以 V2 为准。']}],
   links:[document('历史需求和业务规则','docs/requirements/baseline-register.md'),document('需求版本说明','docs/requirements/README.md')]},
 ],
 code:[
  {id:'inputs',title:'业务资料与参数',meta:'导入、查询、维护',summary:'准备需求、库存、工序和资源资料，校验缺项或冲突，追溯当前生效的配置。',sections:[{title:'相关功能',lines:['业务与参数工作簿、在线维护、库存与物料查询、保存版本与来源查询。']}],links:[document('V2 需求设计说明',baseline+'/requirements-design.md')]},
  {id:'planning',title:'生产排程与试算',meta:'计算、插单、方案比较',summary:'基于指定的计划条件生成订单与工序安排，报告未排、迟交和资源影响。',sections:[{title:'相关功能',lines:['计划计算与独立检查、插单及执行保护、同基准多方案比较、采用和重开已保存计划。']}],links:[document('V2.1 排程与操作设计',revision+'/requirements-design.md')]},
  {id:'results',title:'计划查询与业务执行',meta:'结果、主计划、每日执行',summary:'将同一计划呈现在交付、设备、人员工装、物料和任务视图中，继续查询主计划和每天的执行结果。',sections:[{title:'相关功能',lines:['排程明细与历史版本、产能及物料风险、按日库存和生产发货、采购与日结。']}],links:[document('每日联动业务说明',daily+'/README.md')]},
  {id:'ai',title:'AI 助手与协同',meta:'排程分析、问题、任务',summary:'保存原排程对话、记录问题处理、跟踪协作任务与实际回执。',sections:[{title:'相关功能',lines:['冻结计划的分析与确认、问题提报和复验、GitHub 资料查询、协作派发与进度。']}],links:[document('AI 协作工作台说明','docs/ai-collaboration-workbench.md')]},
 ],
 ontology:[
  {id:'aps-ontology-v7',title:'生产排程知识图谱',meta:'v7 · 三层字段连线',summary:'沿着业务流程查看排程涉及的对象、规则和证据，再追溯到底层字段与输入资料。',
   links:[document('图谱版本与来源说明','docs/issue-log/2026-11-04/ontology-v7/README.md')]},
 ],
 scenarios:[
  {id:'joint',title:'资源联合排程',meta:'设备、工装、人员与日历',summary:'比较工序在机器、人员、工装与工作时间共同约束下的可行位置。',sections:[{title:'验证关注点',lines:['工序先后、人员技能与数量、设备停机、工装借用和归还边界。','保存重开后仍能查到同一计划、原始输入及冲突解释。']},{title:'测试数据集',lines:['联合资源场景原始 19 张 CSV。软件试算使用另行记录的适配数据与资源设置。']}],links:[document('资源联合验证说明','qa/uat07-bundle-README.md'),document('人员与设备验证依据','qa/uat04-README.md')]},
  {id:'material',title:'缺料与条件供给',meta:'配方、库存、预计到料、交付',summary:'从配方计算实际所需的物料量，再匹配库存批次、预计到料和排程时点。',sections:[{title:'验证关注点',lines:['投料、收率及库存数量守恒，缺少物料时定位到对应需求和工序。','到料延期、待检和效期影响交付，重算后原计划仍可追溯。']},{title:'测试数据集',lines:['物料场景原始 19 张 CSV，另有可运行的配方、批次与预计供给模拟数据。']}],links:[document('物料与供给验证说明','qa/uat05-README.md')]},
  {id:'alternatives',title:'插单与多方案比较',meta:'同一基准、已执行保护',summary:'以同一个已保存计划比较插单、条件变化和方案采用的影响。',sections:[{title:'验证关注点',lines:['核对已开始和已完成任务的保护、优先需求、预计交期和受影响任务。','比较差异后才采用选定方案，原基准方案保留。']},{title:'测试数据集',lines:['已冻结的基准计划及对应业务、约束两份工作簿，另设模拟插单和资源变化。']}],links:[issue('插单和影响追溯说明',155),issue('同基准方案比较说明',156)]},
  {id:'day',title:'每日生产与库存联动',meta:'输入、生产、发货、补货、日结',summary:'从当天期初开始，完成准备、排程采用、实际收发与日结，再核对次日承接。',sections:[{title:'验证关注点',lines:['采用计划后再登记真实耗料、产出和发货。','待检收货、未收数量、历史日报及重复日结的数量边界。']},{title:'测试数据集',lines:['每日联动模拟期初样例及已执行样例，包含原料、包材、成品和采购。']}],links:[document('整合场景及样例说明',daily+'/USER-VALIDATION.md'),issue('每日联动原任务',170)]},
 ],
};

export const workspaceRoles=[
 {id:'APS-PM',name:'项目协调',summary:'核对需求与变更，协调实施和验收，维护开发任务及进度。'},
 {id:'APS-Dev',name:'开发与自测',summary:'实现需求、修正缺陷，运行任务级测试并交付验证证据。'},
 {id:'APS-Test',name:'开发与任务级自测',summary:'按已分配范围实施和自测，与开发工作区协作。'},
 {id:'APS-Test2',name:'历史测试与结果核对',summary:'保留并核对历史测试证据，处理本工作区的已授权专项。'},
 {id:'APS-QA',name:'业务验收',summary:'在场景、数据和版本就绪后组织业务验收和复验。'},
 {id:'APS-Design',name:'业务设计资料',summary:'提供已有需求设计、业务规则及验证场景说明。'},
];

export const developmentSummaries={
 172:{title:'AI 协作工作台',summary:'在 APS 内集中查阅项目资料、排程对话、问题处理和协作任务，沿用原有业务入口与处理记录。'},
 170:{title:'每日需求、生产与库存联动',summary:'把当天资料确认、计划采用、实际生产发货、采购收货和次日承接串成完整业务日流程。'},
 157:{title:'按天计划与按分钟排程',summary:'分别支持按日比较交期与产能，以及按分钟核对工序和资源占用。选择粒度后使用对应的计划和数据。'},
 156:{title:'同基准多方案试算',summary:'在同一个基准计划上比较不同方案的交期和资源影响，核对差异后采用其中一个方案。'},
 155:{title:'紧急插单与影响核对',summary:'在保留实际执行情况的前提下，将新需求加入计划，查看原需求交期和原排程的变化。'},
 146:{title:'每日数据模拟与联动',summary:'准备每日业务数据和事件，保存可恢复的模拟状态，用于核对每日计划与执行。'},
 141:{title:'排程策略选择',summary:'按本次业务条件选择排程策略，并在结果中核对采用的方式及适用范围。'},
 140:{title:'生产主计划综合报表',summary:'按日查看需求、供应和差额，点开指标查看取数范围、业务含义及支持明细。'},
 50:{title:'排程结果视图与分钟计划',summary:'按需求交付、设备、人员工装、物料和工序核对同一计划，并查询造成未排或迟交的原因。'},
 45:{title:'排程工作台操作流程',summary:'把准备本次需求、选择计算策略和核对结果串成一条流程，保存当前业务范围与计划版本。'},
 49:{title:'业务资料查询与导出',summary:'在同一计划版本下查询物料清单、需求、库存、产能及补料，并按筛选范围导出。'},
};
