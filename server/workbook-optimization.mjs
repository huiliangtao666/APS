import {hash, rows} from './workbook-model.mjs';

export const algorithms = {
 baseline: {id:'greedy',name:'原顺序贪心调度',method:'按导入顺序处理需求，逐步安排完整工序链。工序接不上时撤销该次安排，再处理下一笔。',focus:'快速生成可行排程，便于观察原顺序对资源分配的影响。'},
 delivery: {id:'edd',name:'最早交期规则（EDD）',method:'先按最晚到货日排序，同一天按最晚发运日、需求编号排序，然后安排各笔需求。',focus:'优先给交期紧的需求分配产能。'},
 cleaning: {id:'product_batching',name:'同品排序启发式',method:'把同一成品的需求相邻排序，组内按交期排列。生产批由本轮合批设置和资源约束决定。',focus:'减少成品切换，降低清洗占用。'},
 annealing: {id:'simulated_annealing',name:'模拟退火（SA）',method:'从原顺序生成初始解，交换两笔需求的顺序后重排。按目标评分，随搜索推进逐步减少接受较差交换的概率。',focus:'跳出当前顺序附近的局部最优。'},
 tabu: {id:'tabu_search',name:'禁忌搜索（TS）',method:'从原顺序出发，比较交换需求顺序后得到的候选。短期限制重复交换，能刷新最好结果的交换可例外。',focus:'减少反复尝试相同交换，把计算时间用在其他排序上。'},
 backfill: {id:'shift_backfill',name:'按交期跨班次补排',method:'先按同品顺序初排，再按交期和班次负荷为未排需求尝试其他时段。每笔补排仍需通过资源、工艺和物料检查。',focus:'保留初排任务，利用其他班次扩大排入范围。'},
 mergeDelivery: {id:'edd_demand_merge',name:'最早交期规则与需求合批',method:'按交期处理需求，在兼容且合计能装入一批时尝试合批。逐单检查到货和效期，合批失败后继续逐笔试排。',focus:'优先考虑紧交期需求，同时减少重复开批。'}
};
export const strategies = Object.keys(algorithms);
export const comparisonAlgorithms=['baseline','delivery','cleaning','annealing','tabu'];
export const searchTimeoutMs = 120_000;
export const isOptimizationSearch = strategy => strategy === 'annealing' || strategy === 'tabu';
const objectives = ['delivery', 'cleaning', 'stability'];
const objectiveLosses = {
 onTime: (m, count) => count - (m.scheduled - m.late),
 coverage: m => m.unplanned,
 delivery: m => m.lateDays,
 cleaning: m => m.cleaningMinutes / 60
};

export function validateObjectives(value) {
 if (!Array.isArray(value) || value.length !== objectives.length ||
     new Set(value).size !== objectives.length || value.some(id => !objectives.includes(id))) {
  throw Error('请按优先级排列交期、清洗和计划变动，每个目标只能选择一次。');
 }
 return value;
}

export function freezeOptimizationObjective(value, demandCount, timeUnit) {
 if (value === undefined) return undefined;
 const available = Object.keys(objectiveLosses).filter(id => id !== 'cleaning' || timeUnit === 'minute');
 const minimumScheduled = value?.minimumScheduled ?? 0;
 if (!Number.isInteger(minimumScheduled) || minimumScheduled < 0 || minimumScheduled > demandCount) {
  throw Error('最少排入笔数须为 0 至本轮需求笔数之间的整数。');
 }
 if (value?.mode === 'single' && available.includes(value.goal)) {
  return {mode:'single', goal:value.goal, minimumScheduled, demandCount};
 }
 if (value?.mode === 'weighted' && value.weights && typeof value.weights === 'object' && !Array.isArray(value.weights)) {
  const entries = Object.entries(value.weights);
  if (entries.every(([id, weight]) => available.includes(id) && Number.isInteger(weight) && weight >= 0 && weight <= 100) &&
      entries.reduce((total, [, weight]) => total + weight, 0) === 100) {
   const weights = Object.fromEntries(available.map(id => [id, value.weights[id] ?? 0]));
   return {mode:'weighted', weights, minimumScheduled, demandCount};
  }
  throw Error('请为可用目标填写 0 至 100 的整数权重，合计须为 100%。');
 }
 throw Error('请选择本轮可用的优化目标。');
}

export function optimizationScore(metrics, objective) {
 const loss = objective.mode === 'single'
  ? objectiveLosses[objective.goal](metrics, objective.demandCount) * 100
  : Object.entries(objective.weights).reduce((total, [id, weight]) =>
    total + weight * objectiveLosses[id](metrics, objective.demandCount), 0);
 return loss / objective.demandCount;
}

export function meetsOptimizationMinimum(metrics, objective) {
 return !objective || metrics.scheduled >= objective.minimumScheduled;
}

const numberOrder = (a, b, field) => Number(a[field]) - Number(b[field]);
const textOrder = (a, b, field) => String(a[field]).localeCompare(String(b[field]));
const deliveryOrder = (a, b) => numberOrder(a, b, '最晚到货日') ||
 numberOrder(a, b, '按要求日最晚发运日') || textOrder(a, b, '需求编号');

export function orderOptimizationDemands(demands, strategy) {
 if (strategy === 'baseline' || strategy === undefined) return demands;
 if (Array.isArray(strategy)) {
  const byId = new Map(demands.map(demand => [demand['需求编号'], demand]));
  if (strategy.length !== demands.length || new Set(strategy).size !== demands.length ||
      strategy.some(id => !byId.has(id))) throw Error('搜索顺序与冻结需求不匹配');
  return strategy.map(id => byId.get(id));
 }
 if (strategy === 'delivery') return demands.toSorted(deliveryOrder);
 if (strategy === 'cleaning') {
  const byProduct = new Map();
  for (const demand of demands.toSorted(deliveryOrder)) {
   const product = demand['成品编号'];
   if (!byProduct.has(product)) byProduct.set(product, []);
   byProduct.get(product).push(demand);
  }
  return Array.from(byProduct.values()).flat();
 }
 throw Error('未知排程策略');
}

const taskKey = task => JSON.stringify([task.orderId, task.productId, task.routeStepId,...(task.demandIds?[task.demandIds.toSorted()]:[])]);
const taskAssignment = task => [task.start, task.end, task.machine, task.crew, task.quantity, (task.tools || []).toSorted()];

// A generated task number can shift when demands are reordered. Match
// assignments by business identity and count unmatched split batches.
function assignmentCounts(tasks) {
 const groups = new Map();
 for (const task of tasks) {
  const key = taskKey(task), assignment = JSON.stringify(taskAssignment(task));
  if (!groups.has(key)) groups.set(key, new Map());
  const counts = groups.get(key);
  counts.set(assignment, (counts.get(assignment) || 0) + 1);
 }
 return groups;
}

function taskChanges(tasks, baseline) {
 const current = assignmentCounts(tasks), previous = assignmentCounts(baseline);
 let changed = 0;
 for (const key of new Set([...current.keys(), ...previous.keys()])) {
  const a = current.get(key) || new Map(), b = previous.get(key) || new Map();
  let added = 0, removed = 0;
  for (const assignment of new Set([...a.keys(), ...b.keys()])) {
   const difference = (a.get(assignment) || 0) - (b.get(assignment) || 0);
   added += Math.max(0, difference);
   removed += Math.max(0, -difference);
  }
  changed += Math.max(added, removed);
 }
 return changed;
}

const sum = (values, get) => values.reduce((total, value) => total + get(value), 0);
const sortedRows = rows => rows.map(row => JSON.stringify(row)).toSorted();

export function optimizationSignature(plan) {
 const demands = sortedRows(plan.demandResults.map(r => [r.id, r.status, r.readyDay, r.arrivalDay]));
 const tasks = sortedRows(plan.tasks.map(t => [taskKey(t), taskAssignment(t),
  t.cleaning ? [t.cleaning.start, t.cleaning.end, t.cleaning.resource, t.cleaning.rule] : null]));
 return hash({demands, tasks});
}

export function optimizationMetrics(plan, baseline) {
 const unplanned = plan.demandResults.filter(r => r.status === 'unplanned');
 const late = plan.demandResults.filter(r => r.status === 'scheduled' && r.lateDays > 0);
 const cleaning = plan.timeUnit === 'minute' ? plan.tasks.flatMap(t => t.cleaning ? [t.cleaning] : []) : null;
 return {
  scheduled: plan.demandSummary.scheduled,
  unplanned: unplanned.length,
  unplannedKg: sum(unplanned, r => r.quantity),
  late: late.length,
  lateDays: sum(late, r => r.lateDays),
  cleaningCount: cleaning?.length ?? null,
  cleaningMinutes: cleaning ? sum(cleaning, c => c.end - c.start) : null,
  ...(plan.demandMerge?{mergedBatches:plan.demandMerge.batches.length,mergedDemands:sum(plan.demandMerge.batches,b=>b.demands.length)}:{}),
  changedTasks: baseline ? taskChanges(plan.tasks, baseline.tasks) : null
 };
}

export function rankOptimization(candidates, priorities, objective) {
 const valid = candidates.filter(c => c.status === 'valid' && meetsOptimizationMinimum(c.metrics, objective));
 return valid.toSorted((a, b) => compareOptimization(a.metrics, b.metrics, priorities, objective) ||
  strategies.indexOf(a.strategy) - strategies.indexOf(b.strategy));
}

export function compareOptimization(a, b, priorities, objective) {
 if (objective) {
  const aShortfall = Math.max(0, objective.minimumScheduled - a.scheduled);
  const bShortfall = Math.max(0, objective.minimumScheduled - b.scheduled);
  if (aShortfall !== bShortfall) return (aShortfall - bShortfall) / Math.max(aShortfall, bShortfall);
  const difference = (optimizationScore(a, objective) - optimizationScore(b, objective)) / 100;
  return Math.abs(difference) > 1e-10 ? difference : 0;
 }
 const metrics = {delivery: ['late', 'lateDays'], cleaning: ['cleaningMinutes', 'cleaningCount'], stability: ['changedTasks']};
 for (const field of ['unplannedKg', 'unplanned', ...priorities.flatMap(id => metrics[id])]) {
  if (a[field] === null || b[field] === null) continue;
  const difference = a[field] - b[field];
  if (Math.abs(difference) > 1e-6) return difference / Math.max(1, Math.abs(a[field]), Math.abs(b[field]));
 }
 return 0;
}

// Verify frozen selection/coverage separately so the engine cannot change
// the comparison denominator or relabel a partial plan.
export function optimizationCoverageIssues(input, selection, plan) {
 const ids = selection.demandIds && new Set(selection.demandIds);
 const selected = rows(input, '每日需求').filter(r => Number(r['需求日']) >= selection.startDay &&
  Number(r['需求日']) < selection.endDay && (!ids || ids.has(r['需求编号'])));
 const byId = new Map(selected.map(r => [r['需求编号'], r]));
 const seen = new Set();
 if (byId.size !== selected.length || plan.demandResults.length !== selected.length ||
     plan.demandResults.some(r => {
      const row = byId.get(r.id), duplicate = seen.has(r.id);
      seen.add(r.id);
      return duplicate || !row || r.unit !== '千克' || r.quantity !== Number(row['需求千克']) ||
       r.productId !== row['成品编号'] || !['scheduled', 'unplanned'].includes(r.status);
     })) return ['候选需求编号、产品或数量与冻结清单不匹配'];
 const scheduled = plan.demandResults.filter(r => r.status === 'scheduled').length;
 if (plan.demandSummary?.records !== selected.length || plan.demandSummary?.totalKg !== sum(selected, r => Number(r['需求千克'])) ||
     plan.demandSummary?.scheduled !== scheduled || plan.demandSummary?.unplanned !== selected.length - scheduled ||
     plan.status !== (scheduled === selected.length ? 'completed' : 'partial')) return ['候选排入状态与冻结需求汇总不匹配'];
 if (plan.demandResults.some(r => r.latestArrivalDay !== Number(byId.get(r.id)['最晚到货日']) ||
     (r.status === 'scheduled'
      ? !Number.isFinite(r.arrivalDay) || r.lateDays !== Math.max(0, r.arrivalDay - r.latestArrivalDay) ||
       (selection.maxLateDays !== undefined && r.lateDays > selection.maxLateDays)
      : r.arrivalDay !== null || r.lateDays !== null))) return ['候选交期指标与冻结需求不匹配'];
 return [];
}
