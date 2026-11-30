// Offline hook interactions exercise real components with child/API fixtures.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as keys from '../src/lib/workflow-task-selection.mjs';
import * as dates from '../src/lib/workbook-dates.ts';
import * as view from '../src/lib/workbook-view.mjs';
import * as status from '../src/lib/workbook-run-status.mjs';
const ID='APS-UAT04-HAM-MINUTE-202611-R1';
const element=(type,props)=>({type,props:props||{}});
const nodes=t=>Array.isArray(t)?t.flatMap(nodes):t&&typeof t==='object'?[t,...nodes(t.props?.children)]:[];
const text=t=>Array.isArray(t)?t.map(text).join(''):t&&typeof t==='object'?text(t.props?.children):t==null?'':String(t);
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
function hooks(file,exportName,props){
 const compiled=ts.transpileModule(fs.readFileSync(new URL('../src/'+file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
 const slots=[],cleanups=[],effects=[];let cursor=0,dirty=true,tree;
 const react={useState(v){const i=cursor++;if(!(i in slots))slots[i]=typeof v==='function'?v():v;return [slots[i],v=>{const next=typeof v==='function'?v(slots[i]):v;if(!Object.is(next,slots[i])){slots[i]=next;dirty=true;}}];},useRef(v){return slots[cursor++]??={current:v};},useEffect(fn,deps){const i=cursor++,old=slots[i];if(!old||!deps||deps.some((d,n)=>!Object.is(d,old[n]))){slots[i]=deps;effects.push(()=>{cleanups[i]?.();cleanups[i]=fn();});}}};
 const module={exports:{}};
 function require(name){if(name==='react')return react;if(name==='react-dom')return {createPortal:t=>t};if(name==='react/jsx-runtime')return {jsx:element,jsxs:element,Fragment:'fragment'};if(name.includes('workflow-task-selection'))return keys;if(name.includes('workbook-dates'))return dates;if(name.includes('workbook-view'))return view;if(name.includes('workbook-run-status'))return status;if(name==='./WorkbookOptimization')return {defaultPriorities:['delivery','cleaning','stability'],OptimizationPriorities:'OptimizationPriorities',OptimizationComparison:'OptimizationComparison'};return new Proxy({}, {get:(_,k)=>String(k)});}
 const sessionStorage={getItem:()=>null,setItem:()=>{}};
 vm.runInNewContext(compiled,{exports:module.exports,require,module,URLSearchParams,sessionStorage,window:{setTimeout:()=>1,clearTimeout:()=>{},addEventListener(){},removeEventListener(){}}});
 const h={props,exports:module.exports,all:()=>nodes(tree),text:()=>text(tree),find(pred){const x=h.all().find(pred);assert.ok(x,'missing element');return x;},button(label){return h.find(n=>n.type==='button'&&text(n)===label);},component(name){return h.find(n=>n.type===name);},async flush(){for(let i=0;i<25;i++){if(dirty){cursor=0;dirty=false;tree=module.exports[exportName](h.props);if(exportName==='InputData'&&tree.type?.name==='DatasetWorkbench')tree=tree.type(tree.props);}for(const e of effects.splice(0))e();await Promise.resolve();await Promise.resolve();}assert.equal(dirty,false);},update(p){h.props={...h.props,...p};dirty=true;},cleanup(){for(const c of cleanups)c?.();}};
 return h;
}
async function parent({ready=true,canWrite=true,pending,pendingRuns,runSummaries,libraryDefaultVersion,debugRun,activeRun}={}){
 const calls=[],detail={id:ID,version:10,parameterRevision:2,productionContract:'workbook-minute-v2',readiness:{ready:true,issues:[]}};
 const library=()=>({latestVersion:detail.version,defaultVersion:libraryDefaultVersion??detail.version,groups:[{key:'OLD',name:'first.xlsx',versions:[{version:8,parameterRevision:0}],runs:[]},{key:'CURRENT',name:'current.xlsx',versions:[{version:detail.version,parameterRevision:detail.parameterRevision}],runs:[]}]});
 async function api(path,body){calls.push({path,body});path=path.replace('&current=1','');if(path==='/workbooks/runs/DEBUG?view=workbench'){if(!debugRun)throw Error('run_not_found');return debugRun;}if(activeRun&&path==='/workbooks/runs/'+activeRun.id+'?view=workbench')return activeRun;if(path.split('?')[0].endsWith('/workbench'))return {datasets:[{id:ID,name:'test',version:detail.version}],detail:{...detail},library:library(),activeResultRunId:activeRun?.id};if(path==='/workbooks/schema')return {tables:{每日需求:{kind:'输入'}}};if(path==='/workbooks/datasets')return [{id:ID,name:'test',version:detail.version}];if(path==='/workbooks/datasets/'+ID)return {...detail};if(path.endsWith('/library'))return library();if(path.endsWith('/working-copy')){detail.version++;detail.parameterRevision=0;return {...detail};}if(path.endsWith('/drafts'))return [];if(path.endsWith('/optimizations/latest'))return null;if(path.endsWith('/optimizations'))return {id:'COMPARISON',status:'running',priorities:body.priorities};if(path==='/workbooks/runs?summary=1&datasetId='+ID)return pendingRuns?pendingRuns.promise:runSummaries||[{id:'OLD',datasetId:ID,version:8,status:'completed'}];if(path.endsWith('/readiness'))return pending?pending.promise:{ready,token:'FRESH',issues:ready?[]:[{sheet:'每日需求',message:'客户未配置'}]};if(path.endsWith('/run'))return {id:'NEW',datasetId:ID,version:10,status:'queued',selection:body.selection};if(path==='/workbooks/runs/OLD?view=workbench')return {id:'OLD',datasetId:ID,version:8,status:'completed',selection:{currentDay:1,startDay:1,endDay:3,demandIds:['N1']}};throw Error('unexpected '+path);}
 const h=hooks('InputData.tsx','InputData',{api,canWrite,canExport:true,reason:'test',...(debugRun!==undefined?{startupResult:{datasetId:ID,runId:'DEBUG'}}:{})});await h.flush();
 Object.assign(h,{calls,detail,async confirm(){let c=h.component('WorkflowTaskList');c.props.onSource({key:keys.workflowSourceKey({datasetId:ID,version:detail.version,parameterRevision:detail.parameterRevision,parameterScope:c.props.scope,startDay:c.props.selection.startDay}),fingerprint:'SOURCE'});await h.flush();h.component('WorkflowTaskList').props.onConfirm(['N1','N2'],'SOURCE');await h.flush();}});return h;
}

test('debug startup opens the exact frozen run ahead of the normal run list',async()=>{
 const run={id:'DEBUG',datasetId:ID,version:10,status:'partial',result:{source:{datasetId:ID,version:10}}};
 const h=await parent({debugRun:run});
 assert.equal(h.button('排程结果').props['aria-current'],'page');
 assert.equal(h.find(node=>node.type===h.exports.WorkbookResult).props.run,run);
 assert.ok(h.calls.every(call=>!call.body));
 h.cleanup();
});

test('startup opens the result activated in the assistant for the pinned source',async()=>{
 const run={id:'ACTIVE',datasetId:ID,version:10,status:'partial',assistantSourceRunId:'DEBUG',assistantAppliedAt:'2026-11-29T01:00:00Z',result:{source:{datasetId:ID,version:10}}};
 const h=await parent({debugRun:null,activeRun:run});
 assert.equal(h.button('排程结果').props['aria-current'],'page');
 assert.equal(h.find(node=>node.type===h.exports.WorkbookResult).props.run,run);
 assert.ok(h.calls.some(call=>call.path.endsWith('/workbench?preferredRunId=DEBUG')));
 assert.equal(h.find(node=>node.type==='select'&&node.props['aria-label']==='重开冻结运行').props.value,'DEBUG');
 assert.equal(h.component('WorkbookChangeHistory').props.runId,'ACTIVE');
 h.cleanup();
});

test('one assistant follows the selected plan across workbench pages',async()=>{
 const run={id:'DEBUG',datasetId:ID,version:10,status:'partial',result:{source:{datasetId:ID,version:10}}};
 const h=await parent({debugRun:run});
 for(const page of ['排程结果','数据导入','排程流程','插单','业务数据查询与维护','配置参数查询与维护','生产主计划']){
  h.button(page).props.onClick();await h.flush();
  const assistants=h.all().filter(node=>node.type==='ScheduleAnalysis');
  assert.equal(assistants.length,1,page);
  assert.equal(assistants[0].props.run,run,page);
  assert.equal(assistants[0].props.planId,run.id,page);
  assert.equal(assistants[0].props.pageLabel,page);
 }
 assert.ok(h.calls.every(call=>!call.path.includes('/assistant/')));
 h.cleanup();
});

test('missing debug run leaves the regular workflow and saved-run picker usable',async()=>{
 const h=await parent({debugRun:null});
 assert.equal(h.button('排程流程').props['aria-current'],'page');
 assert.equal(h.component('ScheduleAnalysis').props.run,undefined);
 assert.match(h.text(),/调试默认排程结果无法打开/);
 const picker=h.find(node=>node.type==='select'&&node.props['aria-label']==='重开冻结运行');
 picker.props.onChange({target:{value:'OLD'}});await h.flush();
 assert.equal(h.find(node=>node.type===h.exports.WorkbookResult).props.run.id,'OLD');
 h.cleanup();
});

test('three expanded steps, separate import and parameters; collapsing preserves child',async()=>{
 const h=await parent();const steps=h.all().filter(n=>n.type==='UrgentFlowStep');assert.deepEqual(steps.map(n=>n.props.title),['确认本次任务清单','设置排产策略并执行','排程结果']);assert.ok(steps.every(n=>n.props.open));
 assert.ok(!h.all().some(n=>n.type==='ParameterPanel'||n.type==='WorkbookImportCards'));
 steps[0].props.onToggle();await h.flush();assert.equal(h.component('UrgentFlowStep').props.open,false);assert.ok(h.component('WorkflowTaskList'));
 h.button('数据导入').props.onClick();await h.flush();assert.ok(h.component('WorkbookImportCards'));assert.ok(!h.all().some(n=>n.type==='UrgentFlowStep'));
 h.button('配置参数查询与维护').props.onClick();await h.flush();h.component('ParameterPanel').props.onImport();await h.flush();assert.ok(h.component('WorkbookImportCards'));
 h.cleanup();
});
test('confirm gates execution; execute checks fresh input then sends exact task IDs',async()=>{
 const h=await parent();assert.equal(h.button('执行单方案').props.disabled,true);await h.confirm();assert.equal(h.button('执行单方案').props.disabled,false);
 h.button('执行单方案').props.onClick();await h.flush();const posts=h.calls.filter(c=>c.body);assert.ok(posts[0].path.endsWith('/readiness'));assert.ok(posts[1].path.endsWith('/run'));assert.deepEqual(posts[1].body.selection.demandIds,['N1','N2']);assert.equal(posts[1].body.readinessToken,'FRESH');assert.equal(posts[1].body.expectedParameterRevision,2);assert.equal(posts[1].body.currentVersion,true);
 const result=h.component('WorkflowRunSummary');assert.equal(result.props.run.id,'NEW');assert.ok(!h.all().some(n=>n.type===h.exports.WorkbookResult));assert.equal(h.button('执行单方案').props.disabled,true);h.cleanup();
});
test('objective order and exact confirmed demand selection are sent together for comparison',async()=>{
 const h=await parent();assert.equal(h.button('生成对比方案').props.disabled,true);
 await h.confirm();
 h.component('OptimizationPriorities').props.onChange(['stability','cleaning','delivery']);await h.flush();
 h.find(n=>n.props['aria-describedby']==='workbook-late-limit-hint').props.onChange({target:{value:'5'}});
 h.find(n=>n.props['aria-describedby']==='workbook-demand-merge-hint').props.onChange({target:{checked:true}});
 h.find(n=>n.props['aria-describedby']==='workbook-shift-backfill-hint').props.onChange({target:{checked:false}});
 await h.flush();
 assert.equal(h.component('WorkflowTaskList').props.confirmed,true);
 h.button('生成对比方案').props.onClick();await h.flush();
 const posts=h.calls.filter(c=>c.body);assert.equal(posts.length,2);
 assert.ok(posts[0].path.endsWith('/readiness'));assert.ok(posts[1].path.endsWith('/optimizations'));
 assert.deepEqual(posts[1].body.priorities,['stability','cleaning','delivery']);
 assert.deepEqual(posts[1].body.selection.demandIds,['N1','N2']);
 assert.equal(posts[1].body.selection.maxLateDays,5);
 assert.equal(posts[1].body.selection.allowDemandMerge,true);
 assert.equal(posts[1].body.selection.allowShiftBackfill,false);
 assert.equal(h.component('OptimizationComparison').props.group.id,'COMPARISON');
 assert.equal(h.button('生成对比方案').props.disabled,true);h.cleanup();
});
test('switching or resetting solver settings retains demand confirmation',async()=>{
 const h=await parent();await h.confirm();
 h.component('SolverChoice').props.onChange({solver:'cp-sat'});await h.flush();
 assert.equal(h.component('WorkflowTaskList').props.confirmed,true);
 assert.equal(h.button('执行排程').props.disabled,false);
 h.button('恢复默认策略').props.onClick();await h.flush();
 assert.equal(h.button('生成对比方案').props.disabled,false);
 assert.deepEqual([...h.component('WorkflowTaskList').props.selection.demandIds],['N1','N2']);
 h.cleanup();
});
test('comparison UI requires a selected candidate and acknowledgment for a partial plan',async()=>{
 const candidate={strategy:'cleaning',status:'valid',planStatus:'partial',algorithm:{name:'同品分组启发式'},metrics:{
  scheduled:1,unplanned:1,unplannedKg:6,late:1,lateDays:2,cleaningCount:0,cleaningMinutes:0,changedTasks:1
 }};
 const duplicate={...candidate,strategy:'annealing',status:'duplicate',sameAs:'cleaning',algorithm:{name:'模拟退火（SA）'},
  search:{evaluations:3,evaluatedNeighbors:2,accepted:1,improvements:0,maxEvaluations:12,stop:'time_limit'}};
 const group={id:'C',version:2,startDay:1,endDay:2,demandCount:2,timeUnit:'minute',status:'ready',parallelism:2,
  priorities:['cleaning','delivery','stability'],candidates:[candidate,duplicate,{strategy:'delivery',status:'invalid'}],recommended:'cleaning'};
 const confirmed=[];
 const h=hooks('WorkbookOptimization.tsx','OptimizationComparison',{group,canConfirm:true,onConfirm:(...args)=>confirmed.push(args),onOpen(){}});
 await h.flush();
 assert.equal(h.button('确认并保存所选方案').props.disabled,true);
 assert.equal(h.all().filter(n=>n.props.type==='radio').length,1);
 assert.match(h.text(),/模拟退火.*2 个邻域已试算/);
 assert.match(h.text(),/最多 2 路同时计算/);
 const activeDetails=()=>h.find(n=>n.type?.name==='CandidateExplanation').props.candidate.strategy;
 assert.equal(activeDetails(),'cleaning');
 h.button('模拟退火搜索').props.onClick();await h.flush();
 assert.equal(activeDetails(),'annealing');
 h.find(n=>n.props['aria-label']==='选择同品集中').props.onChange();await h.flush();
 assert.match(h.text(),/所选方案预计 1 笔逾期，合计 2 天/);
 assert.equal(h.button('确认并保存所选方案').props.disabled,true);
 h.find(n=>n.props.type==='checkbox').props.onChange({target:{checked:true}});await h.flush();
 h.button('确认并保存所选方案').props.onClick();
 assert.deepEqual(confirmed,[['cleaning',true]]);h.cleanup();
});
test('blocked checks never create runs and keep actionable reason',async()=>{
 const h=await parent({ready:false});await h.confirm();h.button('执行单方案').props.onClick();await h.flush();assert.ok(!h.calls.some(c=>c.path.endsWith('/run')));assert.match(h.text(),/客户未配置/);h.cleanup();
});
test('changing selection, dates, or parameter revision invalidates confirmation',async()=>{
 const h=await parent();await h.confirm();h.component('WorkflowTaskList').props.onSelection(['N1']);await h.flush();assert.equal(h.button('执行单方案').props.disabled,true);
 await h.confirm();h.find(n=>n.props['aria-label']==='本次窗口天数').props.onChange({target:{value:'3'}});await h.flush();assert.equal(h.button('执行单方案').props.disabled,true);
 h.find(n=>n.props['aria-label']==='本次窗口天数').props.onChange({target:{value:'14'}});await h.flush();assert.equal(h.button('执行单方案').props.disabled,true,'returning to old dates still requires confirmation');
 await h.confirm();h.detail.parameterRevision=3;h.component('WorkflowTaskList').props.onRefresh();await h.flush();assert.equal(h.button('执行单方案').props.disabled,true);h.cleanup();
});
test('a context update during readiness cannot submit the obsolete run',async()=>{
 const pending=deferred(),h=await parent({pending});await h.confirm();h.button('执行单方案').props.onClick();await h.flush();h.component('WorkflowTaskList').props.onSelection(['N1']);await h.flush();pending.resolve({ready:true,token:'OLD'});await h.flush();assert.ok(!h.calls.some(c=>c.path.endsWith('/run')));assert.match(h.text(),/已变化/);h.cleanup();
});
test('a strategy update during readiness leaves the tasks confirmed and rejects the stale check',async()=>{
 const pending=deferred(),h=await parent({pending});await h.confirm();
 h.button('执行单方案').props.onClick();await h.flush();
 h.find(n=>n.props['aria-describedby']==='workbook-late-limit-hint').props.onChange({target:{value:'5'}});
 await h.flush();pending.resolve({ready:true,token:'OLD'});await h.flush();
 assert.ok(!h.calls.some(c=>c.path.endsWith('/run')));
 assert.equal(h.component('WorkflowTaskList').props.confirmed,true);
 assert.equal(h.button('执行单方案').props.disabled,false);
 assert.match(h.text(),/排产设置已变化/);h.cleanup();
});
test('historical results reopen in their own page; copying branches the source and requires confirmation',async()=>{
 const h=await parent();h.find(n=>n.props['aria-label']==='重开冻结运行').props.onChange({target:{value:'OLD'}});await h.flush();let r=h.find(n=>n.type===h.exports.WorkbookResult);assert.equal(r.props.run.version,8);assert.ok(r.props.onExport&&r.props.onRun);r.props.onCopy();await h.flush();assert.deepEqual([...h.component('WorkflowTaskList').props.selection.demandIds],['N1']);assert.equal(h.component('WorkflowTaskList').props.version,11);assert.equal(h.calls.find(c=>c.path.endsWith('/working-copy')).body.sourceVersion,8);assert.equal(h.button('执行单方案').props.disabled,true);h.cleanup();
});
test('read-only role cannot confirm, edit strategy or execute',async()=>{
 const h=await parent({canWrite:false});assert.equal(h.component('WorkflowTaskList').props.disabled,true);assert.equal(h.component('SolverChoice').props.disabled,true);await h.confirm();assert.equal(h.button('执行单方案').props.disabled,true);h.cleanup();
});
test('mapping issues locate the independent import page instead of obsolete A2',async()=>{
 const h=await parent();h.detail.readiness.issues=[{code:'G01',sheet:'工艺路线',message:'在工作台A2选择单线映射'}];h.component('WorkflowTaskList').props.onRefresh();await h.flush();assert.ok(!h.text().includes('A2'));h.find(n=>n.type==='button'&&text(n).includes('缺少产线归属映射')).props.onClick();await h.flush();assert.ok(h.component('WorkbookImportCards'));h.cleanup();
});

test('task table pages the full source; filtering retains selection and confirms exact IDs',async()=>{
 const rows=Array.from({length:140},(_,i)=>({'需求编号':'N'+i,'需求日':'1','需求箱数':'1','需求千克':i===0?'0':'6'}));let selected,confirmed,source;
 const props={datasetId:ID,version:10,parameterRevision:2,scope:'dataset',selection:{currentDay:1,startDay:1,endDay:4},disabled:false,confirmed:false,onSource:s=>source=s,onSelection:ids=>selected=ids,onConfirm:(ids,f)=>confirmed={ids,f},onRefresh(){},onImport(){},onMaintain(){}};
 const h=hooks('WorkflowTaskList.tsx','WorkflowTaskList',{...props,api:async()=>({datasetId:ID,version:10,parameterRevision:2,scope:'dataset',startDay:1,total:140,rows,fingerprint:'ALL'})});await h.flush();assert.equal(h.all().filter(n=>n.type==='input'&&n.props.type==='checkbox').length,100);assert.ok(source);
 h.button('下一页需求').props.onClick();await h.flush();assert.equal(h.all().filter(n=>n.type==='input'&&n.props.type==='checkbox').length,40);
 h.find(n=>n.props['aria-label']==='本次任务查询').props.onChange({target:{value:'N139'}});await h.flush();assert.equal(h.all().filter(n=>n.type==='input'&&n.props.type==='checkbox').length,1);
 h.button('确认本次任务清单').props.onClick();assert.equal(confirmed.ids.length,140);assert.equal(confirmed.f,'ALL');
 h.button('清空选择').props.onClick();assert.equal(selected.length,0);h.update({selection:{...props.selection,demandIds:[]}});await h.flush();assert.equal(h.button('确认本次任务清单').props.disabled,true);h.cleanup();
});
test('task table rejects stale async source and can retry a failed read',async()=>{
 const old=deferred();let source,calls=0,fail=false;
 const h=hooks('WorkflowTaskList.tsx','WorkflowTaskList',{api:async(path)=>{calls++;if(calls===1)return old.promise;if(fail)throw Error('读取失败');return {datasetId:ID,version:2,parameterRevision:0,scope:'dataset',startDay:1,total:1,rows:[{'需求编号':'NEW','需求日':'1','需求千克':'0','需求箱数':'0'}],fingerprint:'NEW'};},datasetId:ID,version:1,parameterRevision:0,scope:'dataset',selection:{startDay:1,endDay:4,currentDay:1},disabled:false,confirmed:false,onSource:s=>source=s,onSelection(){},onConfirm(){},onRefresh(){},onImport(){},onMaintain(){}});
 await h.flush();h.update({version:2});await h.flush();assert.equal(source.fingerprint,'NEW');old.resolve({datasetId:ID,version:1,parameterRevision:0,scope:'dataset',startDay:1,total:0,rows:[],fingerprint:'OLD'});await h.flush();assert.equal(source.fingerprint,'NEW');assert.match(h.text(),/NEW/);
 fail=true;h.button('刷新清单').props.onClick();await h.flush();assert.equal(source,undefined);assert.match(h.text(),/读取失败/);fail=false;h.button('刷新清单').props.onClick();await h.flush();assert.equal(source.fingerprint,'NEW');assert.match(h.text(),/0 千克/);h.cleanup();
});

test('task confirmation becomes available before a slow run picker finishes loading',async()=>{
 const pendingRuns=deferred(),h=await parent({pendingRuns});assert.ok(h.component('WorkflowTaskList'));assert.ok(!h.all().some(n=>n.props?.value==='OLD'));await h.confirm();assert.equal(h.button('执行单方案').props.disabled,false);
 pendingRuns.resolve([{id:'OLD',datasetId:ID,version:8,status:'completed'}]);await h.flush();assert.ok(h.all().some(n=>n.type==='option'&&n.props.value==='OLD'));h.cleanup();
});
test('formal capacity activation selects CR result and refreshes the shared run picker',async()=>{
 const list=[{id:'OLD',datasetId:ID,version:8,status:'completed'}],h=await parent({runSummaries:list});h.find(n=>n.props['aria-label']==='重开冻结运行').props.onChange({target:{value:'OLD'}});await h.flush();
 const revised={id:'CR1',datasetId:ID,version:10,status:'completed',selection:{currentDay:1,startDay:1,endDay:4},planRevision:{label:'V10 CR1',number:1},capacityPublication:{scope:'dataset'}};list.unshift(revised);h.find(n=>n.type===h.exports.WorkbookResult).props.onRun(revised);await h.flush();
 assert.equal(h.find(n=>n.type===h.exports.WorkbookResult).props.run.id,'CR1');assert.equal(h.find(n=>n.props['aria-label']==='重开冻结运行').props.value,'CR1');assert.match(h.text(),/V10 CR1/);assert.match(h.text(),/七视图已统一更新/);h.button('排程流程').props.onClick();await h.flush();assert.equal(h.button('执行单方案').props.disabled,true,'shared parameter revision requires a new task confirmation');h.cleanup();
});


test('dataset selection precedes enter action; latest data is reused and old data branches for maintenance',async()=>{
 const h=await parent();h.button('数据导入').props.onClick();await h.flush();
 assert.ok(h.all().indexOf(h.component('WorkbookLibrary'))<h.all().indexOf(h.button('进入排程流程')));
 assert.ok(!h.all().some(n=>n.type==='WorkbookMappingImport'));
 h.button('进入排程流程').props.onClick();await h.flush();assert.equal(h.component('WorkflowTaskList').props.version,10);assert.ok(!h.calls.some(c=>c.path.endsWith('/working-copy')));
 h.button('数据导入').props.onClick();await h.flush();h.component('WorkbookLibrary').props.onSelect(8);await h.flush();assert.equal(h.component('WorkbookLibrary').props.selectedVersion,8);
 h.component('WorkbookLibrary').props.onMaintain(8);await h.flush();const call=h.calls.find(c=>c.path.endsWith('/working-copy'));assert.deepEqual({...call.body},{sourceVersion:8,sourceParameterRevision:0,expectedVersion:10,expectedParameterRevision:2});assert.ok(h.component('QueryReports'));assert.equal(h.component('QueryReports').props.context.version,11);h.button('数据导入').props.onClick();await h.flush();assert.equal(h.component('WorkbookLibrary').props.selectedVersion,8,'returning to import retains chosen source rather than the working copy');h.cleanup();
});


test('initial library uses source default; only a confirmed import selects the newly committed version',async()=>{
 const h=await parent({libraryDefaultVersion:8});h.button('数据导入').props.onClick();await h.flush();
 assert.equal(h.component('WorkbookLibrary').props.selectedVersion,8);assert.equal(h.calls.filter(c=>c.body).length,0);
 h.detail.version=11;await h.component('WorkbookImportCards').props.onCommitted({version:11});await h.flush();
 assert.equal(h.component('WorkbookLibrary').props.selectedVersion,11,'commit receipt selects new import even when previous source default was already chosen');
 h.cleanup();
});


test('workflow result keeps a compact summary; its version link opens the exact saved run without a write',async()=>{
 const h=await parent();h.find(n=>n.props['aria-label']==='重开冻结运行').props.onChange({target:{value:'OLD'}});await h.flush();
 h.button('排程流程').props.onClick();await h.flush();const compact=h.component('WorkflowRunSummary');assert.equal(compact.props.run.id,'OLD');assert.ok(!h.all().some(n=>n.type===h.exports.WorkbookResult));
 const before=h.calls.length;compact.props.onOpen();await h.flush();const full=h.find(n=>n.type===h.exports.WorkbookResult);assert.equal(full.props.run.id,'OLD');assert.equal(full.props.run.version,8);
 assert.deepEqual(h.calls.slice(before).map(c=>c.path),['/workbooks/runs/OLD?view=workbench']);assert.ok(h.calls.slice(before).every(c=>c.body===undefined));h.cleanup();
});


test('insertion result version opens its exact run through the shared result page without a write',async()=>{
 const h=await parent();h.button('插单').props.onClick();await h.flush();const before=h.calls.length;
 h.component('UrgentOrders').props.onOpenResult('OLD');await h.flush();const full=h.find(n=>n.type===h.exports.WorkbookResult);assert.equal(full.props.run.id,'OLD');assert.equal(full.props.run.version,8);
 assert.deepEqual(h.calls.slice(before).map(c=>c.path),['/workbooks/runs/OLD?view=workbench']);assert.ok(h.calls.slice(before).every(c=>c.body===undefined));h.cleanup();
});
test('insertion result link cannot discard unsaved task facts while navigating',async()=>{
 const h=await parent();h.button('插单').props.onClick();await h.flush();h.component('UrgentOrders').props.onGuard({dirty:true,save:async()=>{},discard(){}});await h.flush();const before=h.calls.length;
 h.component('UrgentOrders').props.onOpenResult('OLD');await h.flush();assert.equal(h.calls.length,before);assert.ok(!h.all().some(n=>n.type===h.exports.WorkbookResult));assert.match(h.text(),/请先保存或放弃当前编辑/);h.cleanup();
});
