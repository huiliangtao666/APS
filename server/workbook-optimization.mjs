import {hash, rows} from './workbook-model.mjs';

export function orderOptimizationDemands(demands, strategy) {
 if (!Array.isArray(strategy)) return demands;
 const byId = new Map(demands.map(row => [row['需求编号'], row]));
 if (strategy.length !== demands.length || new Set(strategy).size !== demands.length ||
     strategy.some(id => !byId.has(id))) throw Error('试排顺序与冻结需求不匹配');
 return strategy.map(id => byId.get(id));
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
