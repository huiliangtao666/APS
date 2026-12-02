// Assessments of preparation evidence, not approvals or test-run verdicts.
const scene=(file,contains,scope)=>({file,contains,scope});
const profile=(keys,summary,scenarios=[],gap='')=>({keys:keys.split(' '),level:scenarios.length?'L2':'L1',summary,scenarios,gap});
const optimization=(contains,scope)=>scene('qa/workbook-optimization.test.mjs',contains,scope);
export const maturityProfiles=[
 profile('local-reschedule','已写清整批保留与释放的边界，并找到整单补排、不挤掉原安排的工程考题。',[
  optimization('minute backfill moves an entire order','整单移动到后续班次时保留原有任务。')
 ],'还需补齐各局部重排入口的共同边界，确认隔离试排与执行计划不可混用的考题。'),
 profile('production-status','已有区分待确认、未开工、在制和待质检数量的具体考题，能核对不能把完工量重复当库存。',[
  scene('qa/material-indicators.test.mjs','manufacturing splits confirmed unstarted','区分已确认未开工与实际在制，缺少质检结论时不伪造合格数量。')
 ]),
 profile('risk-provenance','已有风险卡考题，区分原始库存、配方参考与冻结分配记录，不将参考批次误当实际领料。',[
  scene('qa/material-risk-card.test.mjs','risk overview shows saved dates','核对保存的日期与数量，原始库存和配方不冒充分配记录。')
 ]),
 profile('time-origin','已有日期和分钟边界考题，但日模型、分钟模型及历史原点仍应按各自适用范围确认。',[
  scene('qa/query-reports.test.mjs','calendar conversion:','检查尾窗、闰日、负日序及带偏移的分钟换算。'),
  scene('qa/material-risk-card.test.mjs','minute evidence dates use','历史运行使用自己保存的分钟原点。')
 ]),
 profile('demand-scope','已有冻结需求集合和需求状态的考题，能检查取消、预测与重复需求的部分边界。',[
  scene('src/lib/orders.test.mjs','forecast orders retain','预测保留独立类型，数量不跨单位转换。'),
  optimization('strategies use one frozen selection','不同策略使用同一冻结需求集合。')
 ]),
 profile('line-scope','单线范围已有跨线和无归属反例，工程考题能明确指出不允许的资源或订单。',[
  scene('src/lib/line-scope.test.mjs','blocks orders spanning','跨多条产线的订单会被拒绝。'),
  scene('src/lib/line-scope.test.mjs','blocks resources assigned','属于其他产线的资源不能混入。')
 ]),
 profile('demand-order','已解释不同排序方式和并列顺序，但本条跨多个入口，尚未定位覆盖全部优先级方向与并列条件的一套独立考题。',[],
  '需要业务确认各入口的优先级方向，并为同优先级、同交期和输入顺序分别补考题。'),
 profile('material-identity','主数据已有物料身份和引用关系考题，但制造、采购等补给含义仍需按业务范围签认。',[
  scene('src/lib/master-data.test.mjs','catches unknown product and material','订单、路线和资源依赖中的未知物料或产品引用会被指出。')
 ]),
 profile('unit-conversion','已有明确单位换算的工程场景，能够核对包装数量、重量和时间速率不混用。',[
  scene('qa/pack-batch.test.mjs','PACK04','按显式系数换算千克、件、袋和小时、分钟。')
 ]),
 profile('quantity-precision','已有0.1kg真实缺口和精确量化的反例，能够检查显示或小数误差不会吞掉缺料。',[
  scene('src/lib/material-allocation.test.mjs','exact0.1kg shortage','0.1kg缺口不会被容差抹掉，未就绪批次不能耗用。')
 ]),
 profile('bom-basis','已有原始配方与收率不重复扣减的精确算例，但归并规则涉及的各模型仍需分别确认。',[
  scene('qa/solver-choice-exact.test.mjs','original six-place BOM/yield','保留原始六位配方与收率，不二次扣收率。')
 ]),
 profile('bom-version','已找到配方版本、日期与投料引用的工程考题，能核对部分冲突和日期边界。',[
  scene('src/lib/bom-config.test.mjs','rejects duplicate version lines','重复版本行及版本内不一致的生效日期被拒绝。'),
  scene('src/lib/material-allocation.test.mjs','feed-date expiry and BOM effective','投料日期下的效期和配方生效边界保持一致。')
 ],'还需把产品适用范围、分钟投料工序映射和跨入口版本冲突纳入本条的确认范围。'),
 profile('production-loss','已有加权收率、目标投入及显式零覆盖的精确算例，能够核对损耗不是简单平均。',[
  scene('qa/bom-loss-selftest.mjs','C02-weighted-example','用明确配方核对加权产出与总收率。'),
  scene('qa/bom-loss-selftest.mjs','C04-explicit-zero-missing-clear-unified','检查显式零、继承与清除覆盖的差别。')
 ]),
 profile('delivery-window','已有生产完工、等待和到货边界的具体考题，但条件性交付不代表现场交付承诺。',[
  scene('qa/delivery.test.mjs','FR023 AC18','用明确的完工与等待分钟计算条件性交付日期。'),
  scene('qa/delivery.test.mjs','wait missing is unknown','缺等待条件保留未知，不自动当零。')
 ]),
 profile('shelf-life','已有批次效期、待检状态和客户余保相关工程场景，仍需按实际模型明确完整适用范围。',[
  scene('src/lib/material-allocation.test.mjs','FEFO checks expiry/status/time/quantity','一起检查质量、数量、可用时点与到期资格。'),
  scene('qa/delivery.test.mjs','exact due boundary','交付边界仍保留条件性与未知项。')
 ]),
 profile('safety-stock','覆盖天数与固定量已经用业务语言区分；尚未定位覆盖两种方式、参考需求口径和冲突处理的完整业务考题。',[],
  '先确认采用哪种目标和需求统计口径，再给出可手算的两种方式及冲突反例。'),
 profile('lot-quality fefo','已有待检、冻结、到期与批次分配顺序的正常及反例考题；这只能证明所列工程范围已具备考题。',[
  scene('src/lib/material-allocation.test.mjs','FEFO checks expiry/status/time/quantity','质量、时间、效期与余额同时满足才进入批次分配。')
 ]),
 profile('expected-supply','已有到货不等于可用、延期与显式条件供给的工程考题，能核对等待及来源数量边界。',[
  scene('src/lib/expected-supply.test.mjs','arrival alone does not permit use','到货本身不构成可用，仍需满足放行条件。'),
  scene('src/lib/material-allocation.test.mjs','expected supply is explicit','预计供给保留条件、延迟、质量和分配上限。')
 ]),
 profile('storage-conditions','环境、卫生、库位状态与容量已归纳清楚，但尚未定位同时验证这些条件的业务场景。',[],
  '补充合适与不合适环境、卫生隔离、库位停用及异单位容量的考题，不能只凭字段可保存升级。'),
 profile('purchase-selection','采购优先级、供货关系和导期已经说明；供货日历、供应上限及切换仍含预留口径，不能视为全部可验证。',[],
  '确认已采用与预留的边界，再为供应商并列、切换后导期和数量条件分别编题。'),
 profile('purchase-rounding','净缺口、起订量与倍数的关系已经定义；尚未定位一套覆盖起订、倍数、单位与建议合并边界的独立考题。',[],
  '用可手算的缺口小于起订量、刚好整倍及多来源合并例子确认预期。'),
 profile('material-transaction','已有缺料拒绝提交、重复提交幂等和过期候选不能覆盖余额的反例。',[
  scene('src/lib/material-allocation.test.mjs','shortage commit rejected','缺料不提交、重试不重复耗料、过期事务不覆盖新分配。')
 ]),
 profile('material-balance','已有按来源净算和不重复扣供给的工程考题，但连续结转的跨入口口径仍需确认。',[
  scene('qa/material-indicators.test.mjs','pending nets time-qualified supply once','有效供给只抵扣一次，保留其他需求的占用。')
 ]),
 profile('route-order','已有路线顺序、缺少关联和循环路线的考题，能用明确输入说明哪些路线不合法。',[
  scene('src/lib/process-config.test.mjs','missing, duplicate, dangling, and cyclic','检查缺失、重复、悬空和循环路线。')
 ]),
 profile('processing-duration','已有固定热加工与包装速率的算例，能检查尾批不会无依据缩短固定程序。',[
  scene('qa/pack-batch.test.mjs','PACK01','合并包装按一次作业取整，包装工时与固定热加工分别计算。'),
  scene('qa/production-batches.test.mjs','FR021 AC13','拆批后保留数量、来源与固定历时。')
 ]),
 profile('waiting-limit','已有最大等待、恰好边界及超限反例，能够验证工序衔接不是只看前序完成。',[
  scene('src/lib/process-cooling.test.mjs','B4-04','等待10分钟合法，11分钟超限，检查器拒绝错误候选。')
 ]),
 profile('continuous-processing','已有不允许跨停工拆段的反例；设备连续加工与人员参与分离的范围还需对应具体方式。',[
  scene('qa/issue6-calendar.test.mjs','factory off, continuous no splitting','停工、连续不可拆段及未知时刻不能误判通过。')
 ]),
 profile('cleaning-direction','已有实际前序变化不能破坏后续有向清洗的回归考题，尚不能代替全部矩阵的业务确认。',[
  scene('qa/minute-runtime-regression.test.mjs','reserved successor cleaning direction','插入更早任务时，后续已保留清洗方向仍然合法。')
 ]),
 profile('batch-capacity batch-compatibility','已有装载边界、尾批、程序不兼容和禁止超产的明确考题，场景可以定位到具体数据与断言。',[
  scene('qa/production-batches.test.mjs','exact capacity boundary','检查恰好容量及刚超过容量的边界。'),
  scene('qa/production-batches.test.mjs','different product, recipe, route or program','不同产品、配方、路线或程序不能合并。')
 ]),
 profile('packaging-unit','已有同一作业只取整一次、真实分开作业各自取整的对照考题。',[
  scene('qa/pack-batch.test.mjs','PACK01','合并包装606袋一次取整到610袋。'),
  scene('qa/pack-batch.test.mjs','PACK02','真实分开作业分别取整，不共享余数。')
 ]),
 profile('equipment-binding','已有工序适用设备和错误引用的检查场景；旧资源映射及阶段绑定仍需按各自范围确认。',[
  scene('src/lib/process-config.test.mjs','unique machine identifiers','核对设备编号唯一及对应工序适用关系。')
 ]),
 profile('exclusive-resource','已有设备重叠、半开区间和工序顺序的独立反例，检查器可以识别故意构造的错误安排。',[
  scene('src/lib/independent-verification.test.mjs','machine overlaps, and early successors','独立检查器对多线、设备重叠和过早后序报警。')
 ],'要达到L3还需把本条适用范围及反例验证纳入逐次变更的自动回归证明。'),
 profile('shared-space','已有共享重量超容量、延迟释放和区间峰值的考题；非生产日持续占位仍需补齐对应范围。',[
  scene('qa/joint-resources.test.mjs','cooling 600+600','两批各600kg不能同时占用1000kg冷却空间。')
 ]),
 profile('tool-occupation','已有工装取得、延迟归还和恰好释放边界的明确考题。',[
  scene('qa/joint-resources.test.mjs','10-minute delayed release','加工前取得与加工后延迟归还都计入占用。'),
  scene('qa/parameter-business-binding.test.mjs','one pool with several tools','同一物理池允许多个工具引用，但拒绝重复物理工具。')
 ]),
 profile('labor-pool','已有多个技能组不能扩大同一物理人员池的反例，能够核对物理人数与资格人数的区别。',[
  scene('qa/b08-test-core.test.mjs','multiple skills in same physical pool','同一物理池有多种技能也不会增加人数。')
 ]),
 profile('labor-skill','已有有向替代、禁止反向或传递以及同池岗位来源的场景。',[
  scene('qa/dec0203.test.mjs','no transitivity','人员资格替代不自动反向、传递，参与时段与整段占用分别核对。')
 ]),
 profile('labor-windows','已有多参与窗口、窗口重叠不重复计人及班次边界的具体考题。',[
  scene('qa/dec0203.test.mjs','multiple personnel windows','多窗口释放间隙，重叠窗口不重复计数，并检查班次边界。')
 ]),
 profile('daily-capacity','已区分理论产能、班次折算和实际可排能力；尚未关联覆盖所有共享预算及产品单位的业务考题。',[],
  '先确认按产品的单位资源耗用与共享预算，再制作可手算产能和实际排程差异的考题。'),
 profile('factory-calendar','已有停工、继承、日历未知以及冻结结果检查的考题，但内置默认值仍须由对应工厂确认。',[
  scene('qa/issue6-calendar.test.mjs','unique factory inheritance','唯一继承可用，多义继承拒绝。'),
  scene('qa/issue6-calendar.test.mjs','factory off, continuous no splitting','停工和未知日历条件不能直接通过。')
 ]),
 profile('downtime','已有日历与停机约束的工程检查；尚未将本条的未来故障可知时刻和重叠事件合并全部绑定到考题。',[
  scene('qa/issue6-calendar.test.mjs','fixed 14 invalid, 15 legal','核对冻结日历内恰好可用与不可用时段。')
 ],'补充运行当时尚未知故障、重叠停机只扣一次的业务确认场景。'),
 profile('day-minute-boundary','已有精确分钟效期与放行边界的场景，日内时点缺失时的处理仍需按当前模型确认。',[
  scene('qa/b15-lossless.test.mjs','configured expiry has exact','到期边界精确保留到次日08:00，不截成日期。'),
  scene('qa/input-data-upgrade-supply-core.test.mjs','IN22 explicit occupancy','核对半开释放与效期、质量、占用且不新增预留。')
 ]),
 profile('execution-facts protection-locks','已有保留实际完成、耗料及原始占用区间的考题，重排不能把事实清零。',[
  scene('qa/execution-facts.test.mjs','completed retains actual','已完成的原始区间、工作和耗料不重复计算。'),
  scene('qa/issue6-calendar.test.mjs','protected execution facts','受保护事实保留原区间，剩余计划按冻结日历检查。')
 ]),
 profile('urgent-source','已有插单原始来源、冻结输入及历史分配保护的工程考题。',[
  scene('qa/urgent-order.test.mjs','UO-10/18','保留已完成事实、交付数量和历史分配。')
 ]),
 profile('trial-rollback','已有取消和失败只释放本次运行资源的场景，保留批次及实际事实。',[
  scene('qa/urgent-order.test.mjs','UO-15 cancellation, timeout and failure','取消、超时和失败仅释放本轮资源，不抹去批次。')
 ]),
 profile('plan-confirmation','已有确认生命周期、部分任务与缺独立复核时拒绝的明确考题，但模拟确认不等于现场放行。',[
  scene('qa/confirmation.test.mjs','missing independent verification','缺独立复核或存在未检查启用规则时拒绝确认。'),
  scene('qa/confirmation.test.mjs','explicit partial task list','部分采用须有明确任务、数量和原因。')
 ]),
 profile('daily-close','已有日结确认、次日失败原子性和月末边界的工程场景，仍限模拟日模型。',[
  scene('qa/daily-domain.test.mjs','DI09/11','必要确认、失败时不部分写入，月末边界及来源保持不变。')
 ]),
 profile('comparison-scope','已有冻结选择、版本改变后重新就绪及不同条件不能视为公平比较的考题。',[
  scene('qa/solver-choice.test.mjs','different/missing conditions','条件不同或缺失时不称为公平比较。'),
  optimization('strategies use one frozen selection','不同策略按同一冻结输入比较。')
 ]),
 profile('rule-activation','已有必要约束不能关闭、未知能力不能假启用以及生效时点的反例。',[
  scene('src/lib/business-rules.test.mjs','necessary constraints cannot','必要规则不能删除、关闭、缩窄或延后。'),
  scene('src/lib/business-rules.test.mjs','activation requires data','启用要求数据和参数齐全，未来未支持能力保持拒绝。')
 ]),
 profile('parameter-precedence','已有来源继承、显式零、清除和半开有效期的考题，但不能据此推广为所有领域的统一继承链。',[
  scene('qa/parameter-ui-core.test.mjs','PCU08/09/12','试算零覆盖共享值，清除后恢复继承。'),
  scene('qa/parameter-layer-index.test.mjs','three-way matching','区分业务、参数及手工来源并保留半开边界。')
 ]),
 profile('frozen-provenance','已有历史版本与冻结运行不读取最新值、被篡改来源不能返回空成功的反例。',[
  scene('qa/workbook-query-report-context.test.mjs','explicit historical version','历史版本与冻结运行保持自己的来源。'),
  scene('qa/workbook-query-report-context.test.mjs','fingerprint, input, result','来源、输入、结果或参数损坏时明确拒绝。')
 ]),
 profile('input-validity','已有主数据必填、重复编号、非法数值和悬空引用的考题，仍需按实际采用能力确定必需项。',[
  scene('src/lib/master-data.test.mjs','required fields, duplicate codes','核对必填、重复编号和非法数量。')
 ]),
 profile('import-atomicity','已明确日模型与分钟模型的数据语义边界，尚未关联覆盖不同时间精度、单位和模型字段的完整考题。',[],
  '补充同一停机与放行事实在日模型、分钟模型中的输入对照，检查不支持的精度和字段是否被明确报告。'),
 profile('source-reference-tables','已区分业务输入、说明与参考结果的性质，但尚未定位覆盖全部参考工作表不进入供需的独立考题。',[],
  '为说明、索引、参考结果和实际业务输入制作混合文件，确认哪些参与计算、哪些只供阅读。'),
 profile('access-records','身份和操作记录已有局部工程检查，但本条还包含共享审批及外部系统授权边界，尚未形成完整考题。',[],
  '分别确认应用业务身份、主管批准与真实外部接口授权的范围，不能用一次登录测试证明全部业务授权。'),
 profile('report-boundary','已有按完整需求与精确数量聚合的考题，分析仍需按冻结结果及相同指标口径解释。',[
  scene('qa/query-reports.test.mjs','same-field union and cross-field intersection','在明确筛选范围后按完整明细聚合，保持十进制数量口径。'),
  scene('qa/query-reports.test.mjs','inventory matrix separates snapshot dates','库存统计区分快照日期、质量、单位和冻结来源。')
 ]),
 profile('simulation-events','已区分风险参数、随机种子和实际事件，但尚未定位本条完整的重复回放与禁止偷看未来的独立考题。',[],
  '确认实际启用的模拟范围，再用相同种子重放、未来事件隔离与明确需求不随机改写的场景验证。'),
 profile('strategy-default','已有缺省才使用基础求解、显式非法选择不回退的工程反例。',[
  scene('qa/solver-choice.test.mjs','SOL01/03/04','仅未填写时采用基础方法，错误显式值拒绝。')
 ]),
 profile('strategy-greedy strategy-edd strategy-same-product','已有不同排序策略使用同一冻结选择、逐个检查并只保存选定计划的共同场景，尚非所有排序边界的穷尽证明。',[
  optimization('strategies use one frozen selection','不同策略按同一需求范围试排、去重并保存所选方案。')
 ],'还应把本策略的并列顺序、失败撤销或同品不等于合批等特有边界单独纳入业务考题。'),
 profile('strategy-annealing strategy-tabu','已有对照权重和最低覆盖门槛的搜索考题，返回结果与独立预期方案比较。',[
  optimization('single objectives and user weights','分别用退火和禁忌搜索核对不同权重下的预期胜出方案。')
 ],'还需补足降温、暂时变差、禁忌期限及破禁条件的定向边界，不能把共同场景当成全覆盖。'),
 profile('strategy-backfill','已有后续班次补排与保护原任务的具体场景。',[
  optimization('minute backfill moves an entire order','整单补入后续班次，原任务仍保留。'),
  optimization('extended minute windows retry','扩大分钟窗口后重试积压需求，不挤掉已排任务。')
 ]),
 profile('strategy-merge-edd','已有需求共享固定加工、逐单交付与合批失败回退的考题。',[
  optimization('eligible demands share fixed work','合批保留每笔交付与数量。'),
  optimization('a shared batch keeps individual transit','各单运输日期独立，一单超限时回退。')
 ]),
 profile('objective-comparison algorithm-minimum-first algorithm-weighted-score','已有单目标、权重和最低覆盖门槛改变推荐结果的对照算例，预期不是从本次结果反抄。',[
  optimization('single objectives and user weights','给定两份已知方案，改变目标或覆盖门槛后核对预期选择。')
 ]),
 profile('algorithm-lexicographic algorithm-stability','已有覆盖指标、未排重量与生成任务编号的考题，能核对部分逐项比较及稳定性语义。',[
  optimization('metrics preserve coverage, ignore generated task IDs','按业务身份比较安排，不因生成编号变化误计变动，并检查覆盖排序。')
 ],'逐项比较的所有并列、容差与拆批组合还需逐项确认，不能把一个算例当作全部组合都已守住。'),
 profile('algorithm-on-time','已有准时目标对未排需求计损的算例，但未排与迟交共同出现的完整组合仍需单独确认。',[
  optimization('single objectives and user weights','按准时目标比较全排与少排一笔的已知方案。')
 ],'补充同时存在未排和迟交的手算考题，确认使用需求笔数而不是重量或仅已排分母。'),
 profile('algorithm-valid-start','初始方案无效就结束、少于两笔不交换的逻辑已说明；尚未定位专门覆盖这两个出口的工程考题。',[],
  '分别构造初始检查失败、零笔、一笔和两笔需求，确认返回原因及是否继续搜索。'),
 profile('algorithm-best-incumbent','已有搜索按目标返回预期胜出方案的考题，但还需要主动走入较差邻居再停机的定向反例。',[
  optimization('single objectives and user weights','搜索结果与预先给出的目标胜出方案对照。')
 ],'补充最后一次探索更差且预算结束的场景，确认交回最好记录，而不是最后探索位置。'),
 profile('algorithm-fixed-comparison','已有冻结需求集合及分母保持一致的集成场景，但漏单、改量和改交期应进一步逐种确认。',[
  optimization('strategies use one frozen selection','每个策略保留同一冻结选择及经过核对的结果。')
 ]),
 profile('search-budget','已有求解预算来源与检查预留的反例，但候选搜索次数、超时和取消组合仍需完整关联。',[
  scene('qa/solver-choice.test.mjs','budget must have a source','预算必须有来源和预留，只能在声明条件下缩短。')
 ]),
 profile('solver-model','已有物料不足、资源约束及返回方案独立检查的考题；求解能力仍限声明模型，不自动覆盖全厂现实。',[
  scene('qa/solver-choice.test.mjs','independent manual witness','独立构造分钟、人员、工装尾段和物料守恒见证。'),
  scene('qa/solver-choice.test.mjs','independent checker vetoes','检查器拒绝资源、物料与覆盖错误。')
 ]),
 profile('solver-status','已有五类状态解释的注入考题，但注入状态不等于真实引擎全路径已经验证。',[
  scene('qa/solver-choice.test.mjs','five raw statuses remain distinct','区分最优、可行、未知、不可行与模型无效，仅证明状态约定。')
 ]),
 profile('independent-check','已有故意制造错误结果让独立检查器拒绝的反例，但缺少与本条完整范围绑定的逐次自动回归交付证明。',[
  scene('qa/solver-choice.test.mjs','independent checker vetoes','检查器拒绝求解器形状正确但资源、物料或覆盖错误的候选。')
 ]),
 profile('exact-quantity','已有精度缺失、截断、溢出和单位不明的拒绝考题，精确数量语义有可定位的算例。',[
  scene('qa/solver-choice-exact.test.mjs','missing/invalid precision','精度、单位、数量或循环不合法时给出明确拒绝。'),
  scene('qa/solver-choice.test.mjs','exact scaling preserves','整数换算保留批准精度，拒绝截断与溢出。')
 ]),
 profile('assistant-dialogue','已有数据引用、跨工作区附件和开放分析到确认试排的工程场景；未据此宣称真实远端对话已验收。',[
  scene('qa/workbook-assistant-context.test.mjs','199 unmet demands','199条未排通过引用传递，正文不随明细线性增长。'),
  scene('qa/workbook-assistant.test.mjs','assistant isolates users','分析隔离用户，确认后才保存经过核对的重排。')
 ]),
 profile('assistant-protection assistant-version','已有确认后试排与保存的综合场景，但各保护条件和过期版本的细分确认仍需关联到本条。',[
  scene('qa/workbook-assistant.test.mjs','assistant isolates users','按用户隔离提问与候选，确认后才保存。'),
  scene('qa/workbook-assistant.test.mjs','saved legacy proposal carries','旧提案保留其明确优先级和交付保护。')
 ]),
];
