import {rows} from './workbook-model.mjs';
import {compareOptimization, optimizationMetrics, searchTimeoutMs} from './workbook-optimization.mjs';

const maxEvaluations = 12;
const tabuTenure = 4;

function randomFrom(seed) {
 let state = seed >>> 0;
 return () => {
  state = (Math.imul(1664525, state) + 1013904223) >>> 0;
  return state / 2 ** 32;
 };
}

function swapNeighbor(order, random) {
 const first = Math.floor(random() * order.length);
 const other = (first + 1 + Math.floor(random() * (order.length - 1))) % order.length;
 const next = [...order];
 [next[first], next[other]] = [next[other], next[first]];
 return {order: next, move: JSON.stringify([order[first], order[other]].toSorted())};
}

export function runOptimizationSearch({strategy, priorities, objective, seed, initialOrder, baselineTasks, calculate, report, now = Date.now, budgetMs=searchTimeoutMs}) {
 const started = now(), random = randomFrom(seed);
 const search = {evaluations:0, accepted:0, evaluatedNeighbors:0, improvements:0, maxEvaluations,
  initialOrderSource:'frozen-input',budgetSeconds:budgetMs / 1000};
 const baselinePlan = !objective && baselineTasks ? {tasks:baselineTasks} : null;
 let best;
 function evaluate(order) {
  // Leave time for the parent to receive and independently verify the incumbent.
  if (search.evaluations >= maxEvaluations || now() - started >= budgetMs - 1000) return undefined;
  const plan = calculate(order);
  search.evaluations++;
  if (search.evaluations > 1) search.evaluatedNeighbors++;
  if (plan.verification?.status !== 'pass') {
   report(search);
   return {plan:null};
  }
  const result = {order, plan, metrics:optimizationMetrics(plan, baselinePlan)};
  return result;
 }
 const compare = (a,b) => compareOptimization(a.metrics,b.metrics,priorities,objective);
 const checkpoint = candidate => {
  if (!best || compare(candidate,best) < 0) {
   if (best) search.improvements++;
   best = candidate;
   report(search, best.plan);
  } else {
   report(search);
  }
 };

 let current=evaluate(initialOrder);
 if (!current?.plan) return {search:{...search,stop:'seed_invalid'}};
 checkpoint(current);
 if (initialOrder.length < 2) return {plan:best.plan, search:{...search,stop:'no_neighborhood'}};

 const tabu = new Map();
 let iteration = 0, stop = 'trial_limit';
 while (search.evaluations < maxEvaluations) {
  iteration++;
  if (strategy === 'annealing') {
   const neighbor = evaluate(swapNeighbor(current.order, random).order);
   if (!neighbor) {stop = 'time_limit';break;}
   if (!neighbor.plan) continue;
   const delta = compare(neighbor, current);
   const temperature = 0.25 * 0.72 ** (iteration - 1);
   if (delta <= 0 || random() < Math.exp(-delta / temperature)) {
    current = neighbor;
    search.accepted++;
   }
   checkpoint(neighbor);
  } else {
   let chosen;
   for (let i = 0; i < 2 && search.evaluations < maxEvaluations; i++) {
    const move = swapNeighbor(current.order, random);
    const neighbor = evaluate(move.order);
    if (!neighbor) {stop = 'time_limit';break;}
    if (!neighbor.plan || (tabu.get(move.move) >= iteration && compare(neighbor, best) >= 0)) {
     report(search);
     continue;
    }
    if (!chosen || compare(neighbor, chosen.result) < 0) chosen = {result:neighbor, move:move.move};
    checkpoint(neighbor);
   }
   if (chosen) {
    tabu.set(chosen.move, iteration + tabuTenure);
    current = chosen.result;
    search.accepted++;
    report(search);
   }
   if (stop === 'time_limit') break;
  }
 }
 return {plan:best.plan, search:{...search,stop}};
}

export function optimizationSearchOrder(data, selection) {
 const demandIds = new Set(selection.demandIds);
 return rows(data,'每日需求').filter(row => demandIds.has(row['需求编号']) &&
  Number(row['需求日']) >= selection.startDay && Number(row['需求日']) < selection.endDay).map(row => row['需求编号']);
}
