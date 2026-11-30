import {randomUUID} from 'node:crypto';
import {hash} from './workbook-model.mjs';
import {computationInput} from './workbook-workbench.mjs';
import {verifyWorkbookPlan} from './workbook-plan.mjs';
import {optimizationBottlenecks} from './workbook-optimization-bottlenecks.mjs';
import {schedulingPolicy} from './workbook-scheduling-policy.mjs';
import {registerDeliveryOptimization} from './workbook-delivery-optimization-routes.mjs';
import {
 algorithms, comparisonAlgorithms, freezeOptimizationObjective, isOptimizationSearch, meetsOptimizationMinimum,
 optimizationCoverageIssues, optimizationMetrics, optimizationScore, optimizationSignature, rankOptimization, searchTimeoutMs, validateObjectives
} from './workbook-optimization.mjs';

const publicGroup = group => ({
 id: group.id,
 datasetId: group.run.datasetId,
 version: group.run.version,
 startDay: group.run.selection.startDay,
 endDay: group.run.selection.endDay,
 maxLateDays: group.run.selection.maxLateDays,
 allowDemandMerge: group.run.selection.allowDemandMerge,
 mergeComparison: group.mergeComparison,
 schedulingPolicy:group.schedulingPolicy,
 demandCount: group.run.selection.demandIds.length,
 timeUnit: group.run.provenance.timeUnit,
 coveragePolicy:group.coveragePolicy,
 createdAt: group.run.createdAt,
 status: group.status,
 failure: group.failure,
 priorities: group.priorities,
 objective: group.objective,
 baseline: group.baseline,
 recommended: group.recommended,
 chosen: group.chosen,
 runId: group.runId,
 parallelism: group.parallelism ?? 1,
 candidateBudgetSeconds:group.candidateBudgetSeconds,
 candidates: group.candidates.map(({resultRef, resultHash, signature, bottleneckReport, ...candidate}) => {
  const current=algorithms[candidate.strategy], recorded=candidate.algorithm;
  const algorithm=recorded?(recorded.id===current?.id?{...recorded,method:current.method,focus:current.focus}:recorded):current;
  return {...candidate,algorithm};
 })
});

function solveCandidate(workerFactory, data, selection, candidate, optimization, objective) {
 return new Promise((resolve, reject) => {
  let worker;
  try {
   worker = workerFactory({workbookData: data, selection, strategy:candidate.strategy, optimization, objective, refineCoverage:true});
  } catch {
   resolve({status: 'failed', message: '计算进程无法启动'});
   return;
  }
  let settled = false;
  const finish = async outcome => {
   if (settled) return;
   settled = true;
   clearTimeout(timer);
   try {
    await worker.terminate();
    resolve(outcome);
   } catch (error) {
    reject(error);
   }
  };
  let checkpoint;
  const useCheckpoint=message=>checkpoint
   ?{plan:checkpoint,search:candidate.search,message}:null;
  const timer = setTimeout(() => finish(checkpoint
   ? useCheckpoint('达到单方案总时限，保留最近通过校验的排程')
    : {status:'timed_out', message:'本算法达到 '+searchTimeoutMs/1000+' 秒时限，尚无通过校验的候选'}), searchTimeoutMs);
  worker.on('message', message => {
   if (message?.kind === 'progress') return;
   if (message?.kind === 'checkpoint' && !settled) {
    if (message.plan?.verification?.status==='pass') checkpoint = message.plan;
    if(message.search)candidate.search = message.search;
    return;
   }
   finish(message?.kind === 'result' && message.plan
    ? {plan: message.plan, search: message.search}
    : useCheckpoint('后续试排未完成，保留最近通过校验的排程')||
      {status: 'failed', search: message?.search, message: '求解未返回可用候选结果'});
  });
  worker.once('error', () => finish(useCheckpoint('计算进程中断，保留最近通过校验的排程')||{status:'failed',message:'计算进程执行失败'}));
  worker.once('exit', () => finish(useCheckpoint('计算进程退出，保留最近通过校验的排程')||{status:'failed',message:'计算进程退出，未返回候选结果'}));
 });
}

export function registerWorkbookOptimization(router, ctx, {solvers, resultProblem, effectiveInput, runProvenance}) {
 const {read, readMetadata, write, meta, dataset, audit, handle, permission, workerFactory, workers, actorKey, persist, snapshot} = ctx;
 const running = new Map();
 const owned = (state, req) => state.optimizations?.find(group => group.id === req.params.id && group.owner === actorKey(req));
 const latest = (state, req) => state.optimizations?.find(group => group.run.datasetId === req.params.id && group.owner === actorKey(req));
 const savedOptimization=(req,byDataset=false)=>ctx.readOptimization
  ?ctx.readOptimization(actorKey(req),byDataset?undefined:req.params.id,byDataset?req.params.id:undefined)
  :(byDataset?latest:owned)(readMetadata(),req);
 const update = (id, save) => {
  const state = read(), group = state.optimizations.find(item => item.id === id);
  save(group, state);
  write(state);
 };

 function verify(run, plan, input, policy) {
  const source = resultProblem({...run, status: plan.status, solver: plan.solver, result: plan});
  if (source) return {status: 'fail', issues: ['候选来源或运行条件与冻结输入不匹配']};
  const coverage = optimizationCoverageIssues(input, run.selection, plan);
  if (coverage.length) return {status: 'fail', issues: coverage};
  if(policy&&(Boolean(plan.demandMerge)!==policy.allowDemandMerge||!policy.allowShiftBackfill&&plan.backfill))
   return {status:'fail',issues:['候选的合批或补排处理与本轮排产策略不符']};
  const check = verifyWorkbookPlan(input, plan);
  if (check.notChecked?.length) return {status: 'fail', issues: check.notChecked};
  return check;
 }

 async function calculate(group, executionData, baselineRun, req) {
  const {run} = group, input = effectiveInput(run);
  const comparisonReference=baselineRun?.result??null;
  const randomSeed=parseInt(hash([run.inputHash,run.provenance.selectionHash]).slice(0,8),16);
  group.baseline = baselineRun ? {kind: 'saved', runId: baselineRun.id, createdAt: baselineRun.createdAt} : null;
  const queue=[...group.candidates];
  const passed = new Map();
  const lane = async () => {
   while (queue.length) {
    await solve(queue.shift());
   }
  };
  async function solve(candidate) {
   const search = isOptimizationSearch(candidate.strategy);
   const started = Date.now();
   candidate.startedAt = new Date(started).toISOString();
   candidate.status = 'running';
   const optimization = search ? {
    priorities:group.priorities, seed:randomSeed, baselineTasks:comparisonReference?.tasks
   } : undefined;
   const outcome = await solveCandidate(workerFactory, executionData, run.selection, candidate, optimization, group.objective);
   const {plan} = outcome;
   candidate.durationMs = Date.now() - started;
   if (outcome.search) candidate.search = outcome.search;
   if (!plan) {
    Object.assign(candidate, outcome);
   } else {
    const conditions = run.solverConditions;
    plan.solver = {
     requested: 'basic', actual: 'basic', version: run.provenance.engineIdentity,
     rawStatus: null, rawStatusMeaning: '基础引擎未使用CP-SAT原始状态',
     optimizationAlgorithm: candidate.algorithm, optimizationSearch: candidate.search,
     ...(group.objective ? {optimizationObjective:group.objective} : {}),
     objective: conditions.objective, budget: conditions.budget, conditionsHash: conditions.conditionsHash,
     coverage: plan.demandSummary, startedAt: new Date(started).toISOString(),
     finishedAt: new Date().toISOString(), durationMs: candidate.durationMs
    };
    let verification;
    try {
     verification = verify(run, plan, input, group.schedulingPolicy);
    } catch {
     verification = {status: 'fail', issues: ['校验过程中无法核实候选结果']};
    }
    if (verification.status !== 'pass') {
     Object.assign(candidate, {status: 'invalid', message: '独立校验未通过', issues: verification.issues.slice(0, 5)});
    } else {
     plan.verification = verification;
     plan.solver.independentCheck = verification;
     passed.set(candidate.strategy, plan);
     const metrics=optimizationMetrics(plan,comparisonReference);
     Object.assign(candidate, {
      status: 'checked', planStatus: plan.status, backfill:plan.backfill, message:outcome.message,
      metrics,
      ...(group.objective?.mode==='weighted'?{score:optimizationScore(metrics,group.objective)}:{}),
      ...(!meetsOptimizationMinimum(metrics,group.objective)?{belowMinimum:true}:{}),
      checkScope: ['冻结输入与参数身份', '所选需求覆盖与交期指标', ...(verification.scope || [])],
      unplannedExamples: plan.demandResults.filter(r => r.status === 'unplanned').slice(0, 5).map(r => r.id),
      lateExamples: plan.demandResults.filter(r => r.status === 'scheduled' && r.lateDays > 0).slice(0, 5).map(r => r.id)
     });
    }
   }
  }
  const results = await Promise.allSettled(Array.from({length:group.parallelism}, lane));
  for (const result of results) if (result.status === 'rejected') throw result.reason;
  const signatures = new Map();
  for (const candidate of group.candidates) {
   const plan = passed.get(candidate.strategy);
   if (!plan) continue;
   const signature = optimizationSignature(plan), same = signatures.get(signature);
   if (same) Object.assign(candidate, {status:'duplicate',sameAs:same,bottleneckReport:optimizationBottlenecks(input,plan)});
   else {
    signatures.set(signature, candidate.strategy);
    Object.assign(candidate, {status:'valid', resultRef:persist(plan), resultHash:hash(plan)});
   }
  }
  const ranked = rankOptimization(group.candidates, group.priorities, group.objective);
  update(group.id, (saved, state) => {
   saved.status = ranked.length ? 'ready' : 'failed';
   saved.baseline = group.baseline;
   saved.candidates = group.candidates;
   saved.recommended = ranked[0]?.strategy;
   if (!ranked.length) saved.failure = group.candidates.some(candidate=>candidate.belowMinimum)
    ? '本轮通过校验的方案均未达到最少排入 '+group.objective.minimumScheduled+' 笔'
    : '本轮没有通过独立校验的可选方案';
   audit(state, req, 'workbook_optimization_finished', {optimizationId: group.id, status: saved.status, validCandidates: ranked.length});
  });
 }

 router.post('/datasets/:id/optimizations', permission('calculate'), handle((req, res) => {
  const priorities = validateObjectives(req.body.priorities ?? (req.body.objective ? ['delivery','cleaning','stability'] : undefined));
  const state = read(), entry = meta(state, req.params.id);
  if (!entry) return res.status(404).json({error: 'dataset_not_found'});
  if (entry.version !== req.body.version) return res.status(409).json({error: 'INPUT_CHANGED'});
  if ((entry.parameterRevision || 0) !== req.body.expectedParameterRevision) {
   return res.status(409).json({error: 'PARAMETERS_CHANGED', message: '配置已变化，请重新确认任务清单'});
  }
  const active = latest(state, req);
  if (active?.status === 'running') {
   return res.status(409).json({error: 'optimization_in_progress', message: '已有一轮方案正在计算，请到第三步查看进度'});
  }
  const parallelism = 2 - workers.size;
  if (parallelism <= 0) return res.status(429).json({error: 'run_capacity'});
  if (!Array.isArray(req.body.selection?.demandIds) || !req.body.selection.demandIds.length) {
   return res.status(422).json({error: 'empty_demand_selection', message: '请先确认本次任务清单'});
  }
  if ((req.body.solver !== undefined && req.body.solver !== 'basic') || Object.hasOwn(req.body, 'solverMaxSeconds')) {
   return res.status(422).json({error: 'optimization_solver_invalid', message: '对比方案使用基础求解器及固定单策略时限'});
  }
  const source = dataset(state, req.params.id, entry.version), owner = actorKey(req);
  const body = {...req.body, solver: 'basic'};
  const checked = solvers.readiness(source, body, owner);
  if (!req.body.readinessToken || checked.token !== req.body.readinessToken) return res.status(409).json({error: 'READINESS_CHANGED'});
  if (!checked.ready) return res.status(422).json({error: 'not_ready', issues: checked.issues});
  const selection = checked.selection, frozen = solvers.frozenInput(source, body, owner, selection);
  const provenance = runProvenance(frozen, selection, checked);
  const objective = freezeOptimizationObjective(req.body.objective, selection.demandIds.length, provenance.timeUnit);
  const inputHash = hash(frozen), solverConditions = solvers.freeze(frozen, selection, body);
  const run = {
   datasetId: source.id, version: source.version, inputHash, inputRef: persist(frozen), selection, solverConditions,
   provenance, createdAt: new Date().toISOString()
  };
  const group = {
   id: randomUUID(), status: 'running', owner, sourceRef: entry.ref, run, priorities, objective, parallelism,
   schedulingPolicy:schedulingPolicy(selection),candidateBudgetSeconds:searchTimeoutMs/1000,
   candidates:comparisonAlgorithms.map(strategy=>({strategy,algorithm:algorithms[strategy],status:'queued'}))
  };
  const baselineRun = state.runs.find(saved => {
   if (saved.deletedAt || saved.datasetId !== run.datasetId || saved.inputHash !== inputHash ||
       saved.provenance?.selectionHash !== run.provenance.selectionHash || saved.result?.verification?.status !== 'pass') return false;
   try {
    return !resultProblem(saved);
   } catch {
    return false;
   }
  });
  (state.optimizations ??= []).unshift(group);
  audit(state, req, 'workbook_optimization_created', {optimizationId: group.id, inputHash, priorities, objective, parallelism});
  write(state);
  running.set(group.id, group);
  const executionData = {...computationInput(frozen), referenceSource: {frozenInputHash: inputHash, meaning: '参考试算保留在冻结对象'}};
  const work = Promise.resolve().then(() => calculate(group, executionData, baselineRun, req));
  const slots = Array.from({length:parallelism}, (_,index) => index === 0 ? group.id : randomUUID());
  for (const id of slots) workers.set(id, {terminate: () => work});
  void work.catch(() => {
   update(group.id, (saved, current) => {
    saved.status = 'failed';
    saved.failure = '试算中断，请重新生成方案';
    saved.baseline = group.baseline;
    saved.candidates = group.candidates;
    for (const candidate of saved.candidates) {
     if (['queued', 'running', 'checked'].includes(candidate.status)) candidate.status = 'interrupted';
    }
    audit(current, req, 'workbook_optimization_failed', {optimizationId: saved.id});
   });
  }).finally(() => {
   running.delete(group.id);
   for (const id of slots) workers.delete(id);
  }).catch(error => {
   console.error('Could not save optimization status', error.code || error.name);
  });
  res.status(202).json(publicGroup(group));
 }));

 registerDeliveryOptimization(router,ctx,{savedOptimization,effectiveInput,verify});

 router.get('/datasets/:id/optimizations/latest', permission('read'), handle((req, res) => {
  const group = savedOptimization(req,true);
  res.json(group ? publicGroup(running.get(group.id) || group) : null);
 }));

 router.get('/optimizations/:id', permission('read'), handle((req, res) => {
  const active = running.get(req.params.id);
  const group = active?.owner === actorKey(req) ? active : savedOptimization(req);
  if (!group) return res.status(404).json({error: 'optimization_not_found'});
  res.json(publicGroup(group));
 }));

 router.get('/optimizations/:id/candidates/:strategy/details', permission('read'), handle((req,res)=>{
  const group=savedOptimization(req);
  if(!group)return res.status(404).json({error:'optimization_not_found'});
  const requested=group.candidates.find(candidate=>candidate.strategy===req.params.strategy);
  const retained=requested?.status==='duplicate'?group.candidates.find(candidate=>candidate.strategy===requested.sameAs):requested;
  if(retained?.status!=='valid'||!retained.resultRef)return res.status(404).json({error:'candidate_details_unavailable',message:'此方案暂无可查看的排程结果'});
  const plan=snapshot(retained.resultRef);
  const problem=resultProblem({...group.run,status:plan.status,solver:plan.solver,result:plan,resultHash:retained.resultHash});
  if(problem)return res.status(409).json({error:problem});
  if(requested?.bottleneckReport)return res.json({strategy:requested.strategy,...requested.bottleneckReport});
  res.json({strategy:retained.strategy,...optimizationBottlenecks(effectiveInput(group.run),plan)});
 }));

 router.post('/optimizations/:id/confirm', permission('calculate'), handle((req, res) => {
  const state = read(), group = owned(state, req);
  if (!group) return res.status(404).json({error: 'optimization_not_found'});
  if (group.status === 'confirmed') {
   if (group.chosen === req.body.strategy && state.runs.some(run => run.id === group.runId && !run.deletedAt)) {
    return res.json(publicGroup(group));
   }
   return res.status(409).json({error: 'optimization_already_confirmed', message: '本轮已确认，请另行生成方案'});
  }
  const candidate = group.candidates.find(item => item.strategy === req.body.strategy && item.status === 'valid');
  if (candidate && !meetsOptimizationMinimum(candidate.metrics, group.objective)) {
   return res.status(409).json({error:'optimization_coverage_below_minimum', message:'所选方案未达到本轮最少排入笔数'});
  }
  if (group.status !== 'ready' || !candidate) {
   return res.status(409).json({error: 'optimization_not_ready', message: '请选择已通过独立校验的候选方案'});
  }
  const entry = meta(state, group.run.datasetId);
  if (entry?.ref !== group.sourceRef) return res.status(409).json({error: 'INPUT_CHANGED'});
  const plan = snapshot(candidate.resultRef);
  if (hash(plan) !== candidate.resultHash) return res.status(409).json({error: 'frozen_result_corrupt'});
  if (plan.status === 'partial' && req.body.acceptPartial !== true) {
   return res.status(409).json({error: 'partial_confirmation_required', message: '请确认已了解仍有需求未排入'});
  }
  const verification = verify(group.run, plan, effectiveInput(group.run),group.schedulingPolicy);
  if (verification.status !== 'pass') {
   return res.status(409).json({error: 'independent_result_conflict', message: '候选方案复核未通过，请重新试算'});
  }
  const runId = randomUUID();
  state.runs.unshift({
   ...group.run, id: runId, status: plan.status, solver: plan.solver,
   result: plan, resultHash: candidate.resultHash,
   startedAt: plan.solver.startedAt, finishedAt: plan.solver.finishedAt,
   optimization: {id: group.id, strategy: candidate.strategy, algorithm:candidate.algorithm ?? algorithms[candidate.strategy],
    search:candidate.search, priorities: group.priorities, objective: group.objective, baseline: group.baseline}
  });
  Object.assign(group, {status: 'confirmed', chosen: candidate.strategy, runId, confirmedAt: new Date().toISOString()});
  audit(state, req, 'workbook_optimization_confirmed', {optimizationId: group.id, strategy: candidate.strategy, runId});
  write(state);
  res.json(publicGroup(group));
 }));
}
