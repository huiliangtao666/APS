import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter, once} from 'node:events';
import {mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {gzipSync} from 'node:zlib';
import {Worker} from 'node:worker_threads';
import express from 'express';
import {createWorkbookRouter} from '../server/workbook-router.mjs';
import {calculateWorkbook,verifyWorkbookPlan} from '../server/workbook-plan.mjs';
import {freezeOptimizationObjective, optimizationMetrics, optimizationSignature, rankOptimization} from '../server/workbook-optimization.mjs';
import {optimizationBottlenecks} from '../server/workbook-optimization-bottlenecks.mjs';
import {optimizationSearchOrder, runOptimizationSearch} from '../server/workbook-optimization-search.mjs';
import {urgentFixture, selection} from './urgent-order-fixture.mjs';
import {dayDate,hash} from '../server/workbook-model.mjs';

const demandIds = ['N1', 'N2', 'N3', 'N4'];
const request = {
 version: 1, expectedParameterRevision: 0, parameterScope: 'dataset',
 selection: {...selection, demandIds}, solver: 'basic'
};

async function fixture(t, {invalidate, partial, native, holdBaseline=false} = {}) {
 const dir = mkdtempSync(join(tmpdir(), 'aps-optimization-')), root = join(dir, 'workbooks');
 mkdirSync(root);
 const d = urgentFixture(), input = d.tables['每日需求'];
 input.push({...input[0], '需求编号': 'N4', _row: 6});
 for (const row of d.tables['换型清洗']) {
  if (row['前产品编号'] !== row['后产品编号']) {
   row['清洗分钟'] = '10';
   row['清洗人数'] = '1';
  }
 }
 if (partial) input.find(r => r['需求编号'] === 'N3')['需求箱数'] = '100000';
 const ref = 'fixture.json.gz', file = join(root, 'state.json');
 writeFileSync(join(root, ref), gzipSync(JSON.stringify(d)));
 writeFileSync(file, JSON.stringify({datasets: [{id: d.id, versions: [{id: d.id, version: d.version, ref}]}], runs: [], records: [], previews: []}));
 const workerStarts = [];
 let active = 0, peak = 0,baselineRunning=false,searchOverlappedBaseline=false,releaseBaseline;
 const baselineGate=new Promise(resolve=>{releaseBaseline=resolve;});
 const safeguard=holdBaseline?setTimeout(releaseBaseline,1000):undefined;
 t.after(()=>clearTimeout(safeguard));
 const app = express();
 app.use(express.json());
 app.use('/workbooks', createWorkbookRouter({
  dataDir: dir, requestId: () => 'TEST', actorKey: req => req.headers['x-actor'] ?? 'PLANNER',
  permission: action => (req, res, next) => req.headers['x-read-only'] && action === 'calculate' ? res.sendStatus(403) : next(),
  workerFactory({workbookData, selection, strategy, optimization, objective, refineCoverage}) {
   assert.equal(refineCoverage,true);
   assert.ok(!optimization||!Object.hasOwn(optimization,'initialPlan'));
   if(strategy==='baseline')baselineRunning=true;
   if(holdBaseline&&strategy==='annealing'){searchOverlappedBaseline=baselineRunning;releaseBaseline();}
   if(native)return new Worker(new URL('../server/calculation-worker.mjs',import.meta.url),{workerData:{workbookData,selection,strategy,optimization,objective,refineCoverage}});
   const worker = new EventEmitter();
   worker.terminate = async () => {active--;if(strategy==='baseline')baselineRunning=false;return 0;};
   workerStarts.push(strategy);
   peak = Math.max(peak, ++active);
   setImmediate(async () => {
    if(holdBaseline&&strategy==='baseline')await baselineGate;
    try {
     if (optimization) {
      const outcome = runOptimizationSearch({
       strategy,...optimization,objective,initialOrder:optimizationSearchOrder(workbookData,selection),
       calculate: order => calculateWorkbook(workbookData,selection,order),
       report: (search,plan) => worker.emit('message',{kind:'checkpoint',search:{...search},plan})
      });
      worker.emit('message',{kind:'result',...outcome});
      return;
     }
     const plan = calculateWorkbook(workbookData, selection, strategy);
     if (invalidate === strategy) plan.tasks[0].machine = 'UNKNOWN';
     worker.emit('message', {kind: 'result', plan});
    } catch (error) {
     worker.emit('error', error);
    }
   });
   return worker;
  }
 }));
 const server = app.listen(0, '127.0.0.1');
 await once(server, 'listening');
 t.after(async () => {await new Promise(resolve => server.close(resolve));rmSync(dir, {recursive: true, force: true});});
 const base = 'http://127.0.0.1:'+server.address().port+'/workbooks';
 const dataset = '/datasets/'+d.id;
 const http = (route, body, headers = {}) => fetch(base+route, body ? {
  method: 'POST', headers: {'Content-Type': 'application/json', ...headers}, body: JSON.stringify(body)
 } : {headers});
 const state = () => JSON.parse(readFileSync(file));
 async function start(priorities = ['cleaning', 'delivery', 'stability'],scope=request.selection,objective) {
  const body={...request,selection:scope};
  const readiness = await (await http(dataset+'/readiness', body)).json();
  assert.equal(readiness.ready, true, JSON.stringify(readiness.issues));
  const response = await http(dataset+'/optimizations', {...body, readinessToken: readiness.token, ...(objective?{objective}:{priorities})});
  assert.equal(response.status, 202, await response.clone().text());
  return response.json();
 }
 async function finish(id) {
  for (let attempts = 0; attempts < (native||holdBaseline?200:20); attempts++) {
   const response = await http('/optimizations/'+id);
   const group = await response.json();
   if (group.status !== 'running') return group;
   await new Promise(resolve => setTimeout(resolve, 25));
  }
  assert.fail('Optimization did not finish');
 }
 return {http, start, finish, workerStarts, peak:()=>peak, searchOverlappedBaseline:()=>searchOverlappedBaseline, state, file, dataset};
}

test('single objectives and user weights change both the recommendation and the search incumbent', () => {
 const makePlan=(scheduled,cleaningMinutes)=>({
  timeUnit:'minute',verification:{status:'pass'},demandSummary:{scheduled},
  demandResults:Array.from({length:10},(_,i)=>i<scheduled?{status:'scheduled',lateDays:0}:{status:'unplanned',quantity:100}),
  tasks:[{cleaning:{start:0,end:cleaningMinutes}}]
 });
 const plans={A:makePlan(10,120),B:makePlan(9,0)};
 const candidates=Object.values(plans).map((plan,index)=>({strategy:index===0?'baseline':'delivery',status:'valid',metrics:optimizationMetrics(plan)}));
 const frozen = value=>freezeOptimizationObjective(value,10,'minute');
 for (const [settings,winner,index] of [
  [{mode:'single',goal:'onTime'},'A',0],
  [{mode:'single',goal:'cleaning'},'B',1],
  [{mode:'weighted',weights:{onTime:90,cleaning:10}},'A',0],
  [{mode:'weighted',weights:{onTime:10,cleaning:90}},'B',1],
  [{mode:'weighted',weights:{onTime:10,cleaning:90},minimumScheduled:10},'A',0]
 ]) {
  const objective=frozen(settings);
  assert.equal(rankOptimization(candidates,undefined,objective)[0],candidates[index]);
  for (const strategy of ['annealing','tabu']) {
   const result=runOptimizationSearch({strategy,objective,seed:42,initialOrder:['A','B'],calculate:order=>plans[order[0]],report:()=>{}});
   assert.equal(result.plan,plans[winner],strategy);
  }
 }
 assert.throws(()=>frozen({mode:'weighted',weights:{onTime:90}}),/100%/);
 assert.throws(()=>freezeOptimizationObjective({mode:'single',goal:'cleaning'},10,'day'),/可用/);
});

test('the comparison API freezes weights and the coverage floor and retains the zero-lateness limit', async t => {
 const f=await fixture(t,{partial:true,native:true}), scope={...request.selection,maxLateDays:0};
 const objective={mode:'weighted',weights:{onTime:70,coverage:10,cleaning:20}};
 const body={...request,selection:scope};
 const readiness=await (await f.http(f.dataset+'/readiness',body)).json();
 const invalid=await f.http(f.dataset+'/optimizations',{...body,readinessToken:readiness.token,objective:{...objective,weights:{onTime:70}}});
 assert.equal(invalid.status,422);
 const started=await f.start(undefined,scope,objective);
 const group=await f.finish(started.id);
 assert.equal(group.status,'ready',JSON.stringify(group));
 assert.deepEqual(group.objective,{...objective,weights:{...objective.weights,delivery:0},demandCount:4,minimumScheduled:0});
 const ranked=group.candidates.filter(candidate=>candidate.status==='valid').toSorted((a,b)=>a.score-b.score);
 assert.equal(group.recommended,ranked[0].strategy);
 for (const candidate of ranked) {
  assert.equal(candidate.metrics.late,0);
  const expectedScore=(80*candidate.metrics.unplanned+20*candidate.metrics.cleaningMinutes/60)/4;
  assert.ok(Math.abs(candidate.score-expectedScore)<1e-9);
 }
 const confirmation=await f.http('/optimizations/'+group.id+'/confirm',{strategy:group.recommended,acceptPartial:true});
 assert.equal(confirmation.status,200,await confirmation.clone().text());
 const {runId}=await confirmation.json(),run=await (await f.http('/runs/'+runId)).json();
 assert.deepEqual(run.optimization.objective,group.objective);
 assert.deepEqual(run.result.solver.optimizationObjective,group.objective);
 const limitedStart=await f.start(undefined,scope,{mode:'single',goal:'delivery',minimumScheduled:4});
 const limited=await f.finish(limitedStart.id);
 assert.equal(limited.status,'failed',JSON.stringify(limited));
 assert.match(limited.failure,/最少排入 4 笔/);
 const candidate=limited.candidates.find(candidate=>candidate.status==='valid');
 assert.equal(candidate.belowMinimum,true);
 const rejected=await f.http('/optimizations/'+limited.id+'/confirm',{strategy:candidate.strategy,acceptPartial:true});
 assert.equal((await rejected.json()).error,'optimization_coverage_below_minimum');
});

test('zero-tardiness minute plans can open a delivery trial with backfill disabled', async t => {
 const f=await fixture(t);
 const started=await f.start(['delivery','cleaning','stability'],{...request.selection,allowShiftBackfill:false});
 const group=await f.finish(started.id);
 const candidate=group.candidates.find(item=>item.status==='valid'&&item.metrics.lateDays===0);
 assert.ok(candidate);
 const url='/optimizations/'+group.id;
 assert.equal((await f.http(url+'/confirm',{strategy:candidate.strategy,acceptPartial:true})).status,200);
 const before=f.state(),workerCount=f.workerStarts.length;
 const response=await f.http(url+'/delivery-trial',{strategy:candidate.strategy});
 assert.equal(response.status,200,await response.clone().text());
 const trial=await response.json();
 assert.equal(trial.status,'unchanged');
 assert.equal(trial.stop,'zero');
 assert.equal(trial.after.lateDays,0);
 assert.equal(trial.after.scheduled,candidate.metrics.scheduled);
 assert.equal(f.workerStarts.length,workerCount);
 assert.deepEqual(f.state(),before);
 assert.deepEqual(await (await f.http(url+'/delivery-trial')).json(),trial);
 const historyUrl=url+'/delivery-trial/history';
 assert.equal(await (await f.http(historyUrl)).json(),null);
 const saved=before.optimizations.find(item=>item.id===group.id);
 const historyDir=join(dirname(f.file),'delivery-trials','history');
 mkdirSync(historyDir,{recursive:true});
 const history={version:saved.run.version,demandCount:600,startDay:1,endDay:29,stages:[]};
 writeFileSync(join(historyDir,hash([saved.owner,saved.run.datasetId])+'.json'),JSON.stringify(history));
 assert.deepEqual(await (await f.http(historyUrl)).json(),history);
 assert.equal((await f.http(historyUrl,undefined,{'x-actor':'OTHER'})).status,404);
});

test('strategies use one frozen selection, verify each, deduplicate and save only the chosen plan', async t => {
 const f = await fixture(t,{holdBaseline:true});
 const started = await f.start();
 assert.equal(started.demandCount, 4);
 const group = await f.finish(started.id);
 assert.equal(group.status, 'ready', JSON.stringify(group));
 assert.deepEqual(f.workerStarts.toSorted(), ['annealing', 'baseline', 'cleaning', 'delivery', 'tabu']);
 assert.deepEqual(group.schedulingPolicy,{maxLateDays:null,allowDemandMerge:false,allowShiftBackfill:true});
 assert.equal(started.parallelism,2);
 assert.equal(f.peak(),2,'two workers overlap without exceeding the application capacity');
 assert.equal(f.searchOverlappedBaseline(),true,'annealing can start while the original-order worker is still running');
 assert.equal(group.candidateBudgetSeconds,120);
 for (const [strategy,algorithm] of [['annealing','simulated_annealing'],['tabu','tabu_search']]) {
  const candidate = group.candidates.find(c => c.strategy === strategy);
  assert.equal(candidate.algorithm.id,algorithm);
  assert.equal(candidate.search.initialOrderSource,'frozen-input');
  assert.ok(candidate.search.evaluatedNeighbors > 0);
  assert.ok(['valid','duplicate'].includes(candidate.status));
 }
 assert.equal(group.baseline,null);
 assert.equal(group.candidates[1].status, 'duplicate');
 const details='/optimizations/'+group.id+'/candidates/';
 assert.equal((await f.http(details+'baseline/details',undefined,{'x-actor':'OTHER'})).status,404);
 const repeated=await (await f.http(details+'delivery/details')).json();
 assert.equal(repeated.strategy,'delivery');
 assert.deepEqual(repeated.lateness,[]);
 assert.equal(group.candidates[2].status, 'valid');
 assert.equal(group.recommended, 'cleaning');
 assert.ok(group.candidates[2].metrics.cleaningMinutes < group.candidates[0].metrics.cleaningMinutes);
 assert.equal(group.candidates[2].metrics.changedTasks,null);
 assert.equal(f.state().runs.length, 0);
 assert.equal((await f.http('/optimizations/'+group.id, undefined, {'x-actor': 'OTHER'})).status, 404);
 const confirm = '/optimizations/'+group.id+'/confirm';
 assert.equal((await f.http(confirm, {strategy: 'delivery'})).status, 409);
 assert.equal((await f.http(confirm, {strategy: 'baseline'}, {'x-read-only': '1'})).status, 403);
 const response = await f.http(confirm, {strategy: 'baseline'});
 assert.equal(response.status, 200, await response.clone().text());
 const saved = await response.json();
 assert.equal(saved.chosen, 'baseline', 'the user may choose a passed candidate other than the recommendation');
 const run = await (await f.http('/runs/'+saved.runId)).json();
 assert.equal(run.result.verification.status, 'pass');
 assert.deepEqual(run.selection.demandIds, demandIds);
 assert.equal(run.optimization.strategy, 'baseline');
 assert.equal(run.optimization.algorithm.id, 'greedy');
 assert.equal((await (await f.http(confirm, {strategy: 'baseline'})).json()).runId, saved.runId);
 assert.equal((await f.http(confirm, {strategy: 'cleaning'})).status, 409);
 assert.equal(f.state().runs.length, 1);
 const next = await f.start(['stability', 'cleaning', 'delivery']);
 const nextGroup = await f.finish(next.id);
 assert.equal(nextGroup.baseline.runId, saved.runId);
 assert.equal(nextGroup.recommended, 'baseline');
 assert.equal((await (await f.http(f.dataset+'/optimizations/latest')).json()).id, next.id);
});

test('a resource-invalid candidate is excluded and a partial plan needs explicit confirmation', async t => {
 const f = await fixture(t, {invalidate: 'cleaning', partial: true});
 const start = await f.start();
 const group = await f.finish(start.id);
 assert.equal(group.status, 'ready', JSON.stringify(group));
 assert.equal(group.candidates[2].status, 'invalid');
 assert.equal(group.candidates[0].planStatus, 'partial');
 const confirm = '/optimizations/'+group.id+'/confirm';
 assert.equal((await f.http(confirm, {strategy: 'cleaning', acceptPartial: true})).status, 409);
 const response = await f.http(confirm, {strategy: 'baseline'});
 assert.equal((await response.json()).error, 'partial_confirmation_required');
 assert.equal(f.state().runs.length, 0);
 assert.equal((await f.http(confirm, {strategy: 'baseline', acceptPartial: true})).status, 200);
});

test('the user must obtain a new readiness check and re-run after changing the workbook', async t => {
 const f = await fixture(t);
 const priorities = ['delivery', 'cleaning', 'stability'];
 assert.equal((await f.http(f.dataset+'/optimizations', {...request, priorities, readinessToken:'stale'})).status, 409);
 assert.equal((await f.http(f.dataset+'/optimizations', {...request, priorities:['delivery', 'delivery', 'stability']})).status, 422);
 const start = await f.start(priorities);
 await f.finish(start.id);
 const state = f.state();
 state.datasets[0].versions.push({...state.datasets[0].versions[0], version: 2, ref: 'new-version.json.gz'});
 writeFileSync(f.file, JSON.stringify(state));
 const response = await f.http('/optimizations/'+start.id+'/confirm', {strategy: 'baseline'});
 assert.equal((await response.json()).error, 'INPUT_CHANGED');
 assert.equal(f.state().runs.length, 0);
});

test('metrics preserve coverage, ignore generated task IDs and report unavailable day cleaning', () => {
 const task = {id: 'generated1', orderId: 'N', productId: 'P', routeStepId: 'R', start: 1, end: 2, machine: 'M', quantity: 2};
 const plan = {timeUnit: 'day', demandResults: [{id: 'N', status: 'scheduled', quantity: 2, lateDays: 1}], demandSummary: {scheduled: 1}, tasks: [task]};
 const other = {...plan, tasks: [{...task, id: 'generated2'}]};
 assert.equal(optimizationSignature(other), optimizationSignature(plan));
 assert.equal(optimizationMetrics(other, plan).changedTasks, 0);
 assert.equal(optimizationMetrics({...other, tasks: [{...task, end: 3}]}, plan).changedTasks, 1);
 assert.equal(optimizationMetrics(plan, other).cleaningMinutes, null);
 const m = optimizationMetrics(plan, other);
 const ranked = rankOptimization([
  {strategy: 'baseline', status: 'valid', metrics: m},
  {strategy: 'delivery', status: 'valid', metrics: {...m, unplannedKg: 100, changedTasks: 0}},
  {strategy: 'cleaning', status: 'valid', metrics: {...m, changedTasks: 3}}
 ], ['stability', 'cleaning', 'delivery']);
 assert.deepEqual(ranked.map(c => c.strategy), ['baseline', 'cleaning', 'delivery']);
});

function laterShiftFixture(){
 const d=urgentFixture(), tables=d.tables;
 tables['每日需求']=tables['每日需求'].slice(0,2).map(r=>({...r,'成品编号':'P1'}));
 const stage= tables['工艺路线'].find(r=>r['成品编号']==='P1');
 tables['工艺路线'].push({...stage,'路线工序编号':'RT-P1-WAIT','工序编号':'OP2','工序顺序':'2','设备组编号':'G2','最大等待分钟':'20',_row:11});
 tables['换型清洗'].push(...['P1','P3'].map(from=>({'清洗规则编号':'G2-'+from+'-P1',
  '设备组编号':'G2','前产品编号':from,'后产品编号':'P1','清洗分钟':'0','清洗人数':'0'})));
 tables['工厂日历'].push({...tables['工厂日历'][0],'日序':'2','公历日期':'20261102',_row:4});
 tables['生产班次'].push({...tables['生产班次'][0],'班次日历编号':'SHIFT-2','开始分钟偏移':'3360','结束分钟偏移':'3540',_row:4});
 d.effectiveParameters.values.find(p=>p.field==='第一班开始分钟').value=480;
 d.effectiveParameters.values.find(p=>p.field==='第一班结束分钟').value=660;
 return {d,range:{startDay:1,endDay:3,currentDay:1,demandIds:['N1','N2']}};
}

test('minute backfill moves an entire order to a later shift and keeps the original tasks', () => {
 const {d,range}=laterShiftFixture();
 const baseline=calculateWorkbook(d,range,'cleaning'),filled=calculateWorkbook(d,range,'backfill');
 assert.equal(baseline.demandSummary.scheduled,1);
 const blocked=baseline.findings.find(f=>f.need==='N2'&&f.code==='FINITE_CAPACITY');
 assert.deepEqual(blocked.evidence.blockers.slice(0,2),['wait','shift']);
 assert.equal(blocked.evidence.latestStartMinute-blocked.evidence.predecessorEndMinute,20);
 assert.equal(filled.backfill.added,1);
 assert.equal(filled.demandSummary.scheduled,2);
 assert.equal(filled.verification.status,'pass');
 assert.deepEqual(filled.tasks.filter(t=>t.orderId==='N1'),baseline.tasks.filter(t=>t.orderId==='N1'));
 assert.ok(filled.tasks.filter(t=>t.orderId==='N2').every(t=>t.start>=3360));
});

test('extended minute windows retry the backlog after earlier dates fail, without displacing scheduled work',()=>{
 const {d,range}=laterShiftFixture(),tables=d.tables;
 for(let day=3;day<29;day++){
  tables['工厂日历'].push({...tables['工厂日历'][0],'日序':String(day),'公历日期':dayDate(day).replaceAll('-',''),_row:day+3});
  tables['生产班次'].push({...tables['生产班次'][0],'班次日历编号':'SHIFT-'+day,'开始分钟偏移':String(day*1440+480),'结束分钟偏移':String(day*1440+660),_row:day+3});
 }
 for(const opens of [6,16]){
  tables['停机安排']=[{'停机编号':'STOP-EQ2','资源编号':'EQ2','开始分钟偏移':String(2*1440),'结束分钟偏移':String(opens*1440),'信息可知时刻':'2026-11-01T00:00:00+08:00'}];
  const first=calculateWorkbook(d,{...range,endDay:15},'backfill');
  const extended=calculateWorkbook(d,{...range,endDay:29},'backfill');
  assert.equal(first.demandSummary.scheduled,1);
  assert.equal(extended.demandSummary.scheduled,2);
  assert.equal(extended.verification.status,'pass',JSON.stringify(extended.verification.issues));
  assert.deepEqual(extended.tasks.filter(t=>t.orderId==='N1'),first.tasks.filter(t=>t.orderId==='N1'));
  assert.ok(extended.tasks.filter(t=>t.orderId==='N2').every(t=>t.start>=opens*1440));
  assert.equal(extended.demandResults.find(r=>r.id==='N2').lateDays,opens-1);
  assert.equal(extended.backfill.extended.added,1);
  assert.equal(extended.backfill.extended.withinFiveDays,Number(opens===6));
  assert.ok(!extended.findings.some(f=>f.need==='N2'&&f.code==='FINITE_CAPACITY'));
 }
});

test('all comparison algorithms keep a feasible later delivery and record its lateness',async()=>{
 const {d,range}=laterShiftFixture();
 for(const strategy of ['baseline','delivery','cleaning','annealing','tabu','backfill']){
  const search=['annealing','tabu'].includes(strategy);
  const worker=new Worker(new URL('../server/calculation-worker.mjs',import.meta.url),{workerData:{
   workbookData:d,selection:range,strategy,refineCoverage:true,
   ...(search?{optimization:{priorities:['delivery','cleaning','stability'],seed:42}}:{})
  }});
  let plan;
  try{
   plan=await new Promise((resolve,reject)=>{
    worker.on('message',message=>{
     if(message.kind==='result')resolve(message.plan);
     if(message.kind==='failure')reject(Error(message.message));
    });
    worker.on('error',reject);
    worker.on('exit',code=>reject(Error('worker exited '+code+' before a result')));
   });
  }finally{
   await worker.terminate();
  }
  assert.equal(plan.verification.status,'pass',strategy);
  assert.equal(plan.demandSummary.scheduled,2,strategy);
  assert.equal(plan.backfill.added,1,strategy);
  assert.deepEqual(plan.demandResults.map(r=>r.lateDays).sort(),[0,1],strategy);
 }
});

test('lateness cap is inclusive, checks frozen delivery and rolls back rejected work',()=>{
 const {d,range}=laterShiftFixture();
 const onTime=calculateWorkbook(d,{...range,maxLateDays:0},'backfill');
 const late=calculateWorkbook(d,{...range,maxLateDays:1},'backfill');
 assert.equal(onTime.verification.status,'pass');
 assert.equal(late.verification.status,'pass');
 assert.equal(onTime.demandSummary.scheduled,1);
 assert.equal(late.demandSummary.scheduled,2);
 assert.equal(late.demandResults.find(r=>r.id==='N2').lateDays,1);
 assert.ok(!onTime.tasks.some(t=>t.orderId==='N2'));
 assert.ok(!onTime.allocations.some(a=>a.need==='N2'));
 assert.ok(onTime.findings.some(f=>f.need==='N2'&&f.code==='DELIVERY_LATE_LIMIT'));
 assert.equal(verifyWorkbookPlan(d,{...late,conditions:{...late.conditions,maxLateDays:0}}).status,'problem');
 for(const invalid of [-1,1.5,'1',null])
  assert.throws(()=>calculateWorkbook(d,{...range,maxLateDays:invalid}),/非负整数/);
});

test('an exhausted fractional supply lot cannot abort subsequent demands with a float residual',()=>{
 const d=urgentFixture(),tables=d.tables,base=tables['每日需求'][2];
 const product=tables['物料主数据'].find(r=>r['物料编号']==='P3');
 product['每箱净重千克']='1';
 tables['每日需求']=['0.1','0.7','0.5'].map((n,i)=>({...base,'需求编号':'P3-'+i,'需求箱数':n,_row:3+i}));
 const first=tables['期初库存'].find(r=>r['物料编号']==='RM3');
 first['当前数量']='0.8';first['到期日']='42';
 tables['期初库存'].push({...first,'库存批次编号':'LOT-RM3-LATER','当前数量':'1','到期日':'43',_row:9});
 assert.ok(0.8-(0.1+0.7)>0&&0.8-(0.1+0.7)<1e-9);
 const plan=calculateWorkbook(d,selection,'baseline');
 assert.equal(plan.verification.status,'pass',JSON.stringify(plan.verification.issues));
 assert.equal(plan.demandSummary.scheduled,3);
 assert.deepEqual(plan.allocations.filter(a=>a.materialId==='RM3').map(a=>[a.supplyId,a.quantity]),
  [['inventory:LOT-RM3',0.1],['inventory:LOT-RM3',0.7],['inventory:LOT-RM3-LATER',0.5]]);
});

test('eligible demands share fixed work while retaining separate delivery and quantities',()=>{
 const {d,range}=laterShiftFixture(),scope={...range,allowDemandMerge:true,maxLateDays:0};
 const control=calculateWorkbook(d,scope,'backfill',{mergeDemands:false});
 const merged=calculateWorkbook(d,scope,'backfill');
 assert.equal(control.demandSummary.scheduled,1);
 assert.equal(merged.demandSummary.scheduled,2);
 assert.equal(merged.verification.status,'pass',JSON.stringify(merged.verification.issues));
 const [batch]=merged.demandMerge.batches;
 assert.deepEqual(batch.demands,[{id:'N1',quantity:6},{id:'N2',quantity:6}]);
 assert.deepEqual(merged.tasks.filter(t=>t.productionId===batch.id).map(t=>[t.durationMinutes,t.quantity,t.demandIds]),[
  [60,12,['N1','N2']],[60,12,['N1','N2']]
 ]);
 assert.deepEqual(merged.demandResults.map(r=>[r.id,r.productionBatchId,r.lateDays]),[['N1',batch.id,0],['N2',batch.id,0]]);
 const corrupt=structuredClone(merged);
 corrupt.allocations.find(a=>a.need==='N2'&&a.consumer==='N2').quantity=5;
 assert.ok(verifyWorkbookPlan(d,corrupt).issues.some(issue=>issue.includes('批次追溯')));
 const machine=d.tables['设备与工装'].find(r=>r['资源编号']==='EQ2');
 machine['单次批量上限千克']='10';
 const rejected=calculateWorkbook(d,scope,'backfill');
 assert.equal(rejected.verification.status,'pass');
 assert.equal(rejected.demandMerge.batches.length,0);
 assert.equal(rejected.demandSummary.scheduled,1);
 assert.ok(!rejected.allocations.some(a=>a.supplyId.startsWith('production:MERGE-')));
});

test('a shared batch keeps individual transit dates and falls back when one order exceeds the limit',()=>{
 const {d,range}=laterShiftFixture(),[customer]=d.tables['客户与交付'];
 d.tables['客户与交付'].push({...customer,'客户编号':'C2','运输天数':'1'});
 d.tables['每日需求'][1]['客户编号']='C2';
 const scope={...range,allowDemandMerge:true,maxLateDays:1};
 const merged=calculateWorkbook(d,scope,'delivery');
 assert.equal(merged.verification.status,'pass',JSON.stringify(merged.verification.issues));
 assert.equal(merged.demandMerge.batches.length,1);
 assert.deepEqual(merged.demandResults.map(r=>[r.id,r.arrivalDay,r.lateDays]),[['N2',2,1],['N1',1,0]]);
 const rejected=calculateWorkbook(d,{...scope,maxLateDays:0},'delivery');
 assert.equal(rejected.verification.status,'pass');
 assert.equal(rejected.demandMerge.batches.length,0);
 assert.equal(rejected.demandResults.find(r=>r.id==='N1').status,'scheduled');
 assert.equal(rejected.demandResults.find(r=>r.id==='N2').status,'unplanned');
});

test('every comparison algorithm applies the frozen policy and preserves the merged lineage',async t=>{
 const f=await fixture(t,{native:true}),scope={...request.selection,allowDemandMerge:true,allowShiftBackfill:true,maxLateDays:0};
 const started=await f.start(undefined,scope),group=await f.finish(started.id);
 assert.equal(group.status,'ready',JSON.stringify(group));
 assert.deepEqual(group.schedulingPolicy,{maxLateDays:0,allowDemandMerge:true,allowShiftBackfill:true});
 assert.deepEqual(group.candidates.map(c=>c.strategy),['baseline','delivery','cleaning','annealing','tabu']);
 for(const candidate of group.candidates){
  assert.ok(['valid','duplicate'].includes(candidate.status),JSON.stringify(candidate));
  assert.equal(candidate.metrics.mergedBatches,1,candidate.strategy);
  assert.equal(candidate.metrics.mergedDemands,2,candidate.strategy);
  assert.equal(candidate.metrics.late,0,candidate.strategy);
  assert.ok(candidate.backfill,candidate.strategy);
 }
 const strategy=group.candidates.find(c=>c.status==='valid').strategy;
 const finished=await f.http('/optimizations/'+group.id+'/confirm',{strategy,acceptPartial:true});
 assert.equal(finished.status,200,await finished.clone().text());
 const {runId}=await finished.json(),run=await (await f.http('/runs/'+runId)).json();
 assert.equal(run.result.verification.status,'pass');
 assert.equal(run.selection.allowDemandMerge,true);
 assert.deepEqual(run.result.demandMerge.batches[0].demands.map(r=>r.id),['N1','N4']);
 const exported=await (await f.http('/runs/'+runId+'/export')).text();
 assert.ok(exported.includes('合批生产')&&exported.includes(run.result.demandMerge.batches[0].id));
 const withoutBackfill=await f.start(undefined,{...scope,allowShiftBackfill:false});
 const comparison=await f.finish(withoutBackfill.id);
 assert.deepEqual(comparison.schedulingPolicy,{maxLateDays:0,allowDemandMerge:true,allowShiftBackfill:false});
 assert.ok(comparison.candidates.every(c=>['valid','duplicate'].includes(c.status)&&c.metrics.mergedBatches===1&&c.backfill===undefined),
  JSON.stringify(comparison.candidates));
});

test('explain frozen blockers and group only scheduled late deliveries by days',()=>{
 const input={tables:{'工艺路线':[{'路线工序编号':'R','工序名称':'冷却','工序顺序':'2','设备组编号':'E','最大等待分钟':'60'}]}};
 const finding=(need,blockers)=>({need,code:'FINITE_CAPACITY',routeStepId:'R',evidence:{blockers,group:'E',predecessorEndMinute:1440,latestStartMinute:1500}});
 const plan={timeUnit:'minute',minuteOrigin:'2026-10-31T00:00:00+08:00',demandResults:[
  {id:'U1',status:'unplanned',quantity:10,lateDays:1},{id:'U2',status:'unplanned',quantity:20},{id:'U3',status:'unplanned',quantity:10},
  {id:'L1',status:'scheduled',quantity:6,lateDays:1},{id:'L2',status:'scheduled',quantity:8,lateDays:1},
  {id:'L3',status:'scheduled',quantity:9,lateDays:2},{id:'O',status:'scheduled',quantity:12,lateDays:0}
 ],findings:[finding('U1',['wait','shift']),finding('U1',['wait']),finding('U2'),finding('O',['shift']),
  {need:'U1',code:'DELIVERY_LATE_LIMIT',evidence:{lateDays:7,maxLateDays:5}},{need:'U3',code:'BACKFILL_BUDGET'}]};
 const report=optimizationBottlenecks(input,plan);
 assert.equal(report.unplanned,3);
 assert.equal(report.legacyUnclassified,1);
 assert.equal(report.deferred,1);
 assert.equal(report.stages[0].count,2);
 assert.deepEqual(report.stages[0].waitMinutes,[60]);
 assert.equal(report.constraints.find(c=>c.id==='wait').count,1);
 assert.deepEqual(report.constraints.find(c=>c.id==='late_limit').example,{demandId:'U1',lateDays:7,maxLateDays:5});
 assert.deepEqual(report.constraints.find(c=>c.id==='wait').examples,['U1']);
 assert.ok(!report.constraints.some(c=>c.id==='untried'));
 assert.deepEqual(report.lateness,[{days:1,count:2,kg:14,examples:['L1','L2']},{days:2,count:1,kg:9,examples:['L3']}]);
});
