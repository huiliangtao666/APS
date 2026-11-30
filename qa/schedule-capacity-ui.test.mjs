import {planViews} from '../src/lib/plan-views.mjs';
import * as runStatus from '../src/lib/workbook-run-status.mjs';
import {workbookView} from '../src/lib/workbook-view.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import ts from 'typescript';
import {capacityFixture,capacityIdentity} from './capacity-analysis-fixture.mjs';import {analyzeCapacity,capacityOptions} from '../server/capacity-analysis.mjs';
const el=(type,props)=>({type,props:props||{}}),nodes=t=>Array.isArray(t)?t.flatMap(nodes):t&&typeof t==='object'?[t,...nodes(t.props?.children)]:[],text=t=>Array.isArray(t)?t.map(text).join(''):t&&typeof t==='object'?text(t.props?.children):t==null?'':String(t);
function deferred(){let resolve,reject;const promise=new Promise((r,j)=>{resolve=r;reject=j;});return {promise,resolve,reject};}
function harness(file,name,props){
 const compiled=ts.transpileModule(fs.readFileSync(new URL('../src/'+file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 const slots=[],effects=[],cleanup=[],timers=new Map();let cursor=0,dirty=true,tree;
 const react={useMemo(fn){cursor++;return fn();},useId(){return 'TEST-ID-'+cursor++;},useState(initial){const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return [slots[i],v=>{const next=typeof v==='function'?v(slots[i]):v;if(!Object.is(next,slots[i])){slots[i]=next;dirty=true;}}];},useRef(initial){return slots[cursor++]??={current:initial};},useEffect(fn,deps){const i=cursor++,old=slots[i];if(!old||deps.some((d,j)=>!Object.is(d,old[j]))){slots[i]=deps;effects.push(()=>{cleanup[i]?.();cleanup[i]=fn();});}}};
 const module={exports:{}},types={sameQueryIdentity:(a,b)=>a.fingerprint===b.fingerprint&&a.datasetId===b.datasetId&&a.version===b.version,queryUrl:(kind,value)=>kind+':'+JSON.stringify(value),queryReports:[['bom','物料BOM'],['demand','需求'],['inventory','库存'],['capacity','产能'],['replenishment','补料']]};
 const defaults=capacityOptions({input:capacityFixture(),identity:{dayZero:'2026-10-31'}}).defaults;
 function require(id){if(id==='./lib/plan-views.mjs')return {planViews};if(id==='react')return react;if(id==='react/jsx-runtime')return {jsx:el,jsxs:el,Fragment:'fragment'};if(id==='./lib/workbook-run-status.mjs')return runStatus;if(id==='./lib/workbook-view.mjs')return {workbookView};if(id==='./QueryReportsTypes')return types;if(id==='./lib/workbook-dates')return {workbookDate:n=>new Date(Date.parse('2026-10-31T00:00:00Z')+Number(n)*86400000).toISOString().slice(0,10)};if(id==='./CapacityDialog')return {CapacityDialog:'CapacityDialog',capacityNumber:v=>typeof v==='number'?v.toLocaleString('zh-CN',{maximumFractionDigits:3}):'-'};if(id==='./CapacityParameters')return {CapacityParameters:'CapacityParameters',capacityScenarioDefaults:defaults};return new Proxy({}, {get:(_,key)=>String(key)});}
 vm.runInNewContext(compiled,{exports:module.exports,module,require,URLSearchParams,crypto:{randomUUID:()=> 'UI-TRIAL'},window:{innerHeight:1000,innerWidth:1600,setTimeout:fn=>{const id=timers.size+1;timers.set(id,fn);return id;},clearTimeout:id=>timers.delete(id)}},{timeout:1000});
 const h={props,async tick(){const entry=timers.entries().next().value;assert.ok(entry,'scheduled poll');timers.delete(entry[0]);await entry[1]();await h.flush();},all:()=>nodes(tree),text:()=>text(tree),find(p){const x=h.all().find(p);assert.ok(x,'expected component element');return x;},button(label){return h.find(n=>n.type==='button'&&text(n)===label);},label(label){return h.find(n=>n.props['aria-label']===label);},component(label){return h.find(n=>n.type===label||n.type?.name===label);},update(p){h.props={...h.props,...p};dirty=true;},async flush(){for(let j=0;j<30;j++){if(dirty){cursor=0;dirty=false;tree=module.exports[name](h.props);}for(const effect of effects.splice(0))effect();await Promise.resolve();await Promise.resolve();}assert.equal(dirty,false);},close(){for(const f of cleanup)f?.();}};return h;
}

const identity={datasetId:'D',version:1,runId:'BASE',fingerprint:'E7',dayZero:'2026-10-31'},run={id:'BASE',datasetId:'D',resultHash:'HASH',selection:{startDay:1,endDay:4,currentDay:1},result:{tasks:[{id:'T'}],demandResults:[{id:'N'}]}};
const draft=[{id:'CP119|C|每班可用人数',before:1,after:3}];
const response={identity,day:1,meaning:'冻结来源',days:[1,2,3].map(day=>({day,date:'2026-11-0'+day,capacityKg:10,pressure:1,peakLoad:1,taskCount:1})),summary:{total:1,onTime:0,late:0,unplanned:1,unknown:0,pressure:1},resources:[],suggestions:[],options:[],execution:{hasPlan:false},canSimulate:true};
async function setup({canWrite=true,saved,wait,failTrial=false,initialPatches=draft,baseOptions,trialOptions,trialWaits,failPollOnce=false}={}){
 const calls=[];let adopted;
 const complete={id:'CANDIDATE',datasetId:'D',version:1,inputHash:'CANDIDATE-INPUT',resultHash:'CANDIDATE-HASH',status:'completed',result:{verification:{status:'pass'},tasks:[],demandResults:[]}},trialIdentity={...identity,runId:'CANDIDATE',inputHash:complete.inputHash,resultHash:complete.resultHash,fingerprint:'TRIAL'},trialResponse={...response,identity:trialIdentity,days:response.days.map(d=>({...d,capacityKg:20,pressure:0})),summary:{...response.summary,onTime:1,unplanned:0,pressure:0},resources:[],options:trialOptions||[{id:draft[0].id,value:3,name:'班组',field:'每班可用人数'}]};
 const group={id:'GROUP',token:'TOKEN',liveIdentity:{liveVersion:1,parameterRevision:0},definition:{runSeconds:30},scenarios:[{id:'SCENE',revision:1,attempts:[{revision:1,run:complete}],conditions:[{type:'capacity',patches:initialPatches}]}]};
 const api=async(path,body)=>{calls.push({path,body});if(path.includes('/equipment/context?'))return {identity:trialIdentity};if(path==='/workbooks/schedule-capacity'){if(body.identity.runId==='CANDIDATE'){if(failTrial)throw Error('模拟分析读取失败');if(trialWaits){const wait=deferred();trialWaits.push({...wait,result:{...trialResponse,day:body.day,date:'2026-11-0'+body.day}});return wait.promise;}return trialResponse;}return wait?wait.promise:{...response,options:baseOptions||[{id:draft[0].id,value:1,name:'班组',field:'每班可用人数'}]};}if(path.includes('?datasetId='))return saved?[group]:[];if(path==='/workbooks/scenario/groups')return {...group,definition:{runSeconds:body.config.runSeconds},scenarios:[]};if(path.endsWith('/scenarios'))return group;if(path.endsWith('/batch'))return {...group,pendingOwned:true};if(path==='/workbooks/scenario/groups/GROUP'){if(failPollOnce){failPollOnce=false;throw Error('temporary disconnect');}return group;}if(path.endsWith('/query'))return {results:[{metrics:{summary:{onTime:0}}},{id:'SCENE',runId:'CANDIDATE',metrics:{summary:{onTime:1},changes:{records:[]}}}]};if(path.endsWith('/candidate'))return {state:'adopted'};if(path==='/workbooks/runs/CANDIDATE')return complete;throw Error(path);};
 const h=harness('ScheduleCapacity.tsx','ScheduleCapacity',{identity,run,api,canWrite,onRun:r=>adopted=r});await h.flush();Object.assign(h,{calls,adopted:()=>adopted});return h;
}
test('real replanning requires explicit factual confirmation and sends cumulative native changes',async()=>{
 const h=await setup();h.component('ScheduleCapacityParameters').props.onChange(draft);await h.flush();h.button('模拟排程并更新图表').props.onClick();await h.flush();assert.match(h.text(),/请先确认任务均未开工/);assert.equal(h.calls.filter(c=>c.path==='/workbooks/scenario/groups').length,0);
 h.find(n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:true}});await h.flush();h.button('模拟排程并更新图表').props.onClick();await h.flush();const creation=h.calls.find(c=>c.path==='/workbooks/scenario/groups');assert.equal(creation.body.purpose,'capacity-bottleneck');assert.equal(creation.body.expectedResultHash,'HASH');assert.equal(creation.body.facts.tasks[0].status,'not_started');assert.equal(creation.body.config.runSeconds,90);assert.equal(h.calls.find(c=>c.path.endsWith('/scenarios')).body.conditions[0].patches,draft);assert.equal(h.calls.find(c=>c.path.endsWith('/batch')).body.solver,'basic');h.close();
});
test('saved trial restores budget; adoption selects actual run and dirty drafts cannot be adopted',async()=>{
 const h=await setup({saved:true});assert.equal(h.label('瓶颈试算秒数').props.value,30);assert.equal(h.button('发布生效').props.disabled,false);h.button('发布生效').props.onClick();await h.flush();assert.equal(h.calls.filter(c=>c.path.endsWith('/candidate')).length,0);h.button('确认发布生效').props.onClick();await h.flush();assert.equal(h.adopted().id,'CANDIDATE');assert.equal(h.calls.find(c=>c.path.endsWith('/candidate')).body.capacityScope,'dataset');h.component('ScheduleCapacityParameters').props.onChange([{...draft[0],after:4}]);await h.flush();assert.equal(h.button('发布生效').props.disabled,true);assert.match(h.text(),/参数草稿已修改/);h.close();
});
test('read-only permissions block simulation and adoption; daily selection keeps chart without opening dialog',async()=>{
 const h=await setup({canWrite:false,saved:true});assert.equal(h.button('模拟排程并更新图表').props.disabled,true);assert.equal(h.button('发布生效').props.disabled,true);h.label('排产瓶颈日期').props.onChange({target:{value:'2'}});await h.flush();assert.equal(h.calls.filter(c=>c.path==='/workbooks/schedule-capacity').at(-1).body.day,2);assert.ok(!h.all().some(n=>n.type==='ScheduleCapacityDetails'));assert.equal(h.component('ScheduleCapacityChart').props.days.length,3);h.close();
});

test('minute E7 shows the original theory and adjustment sections and submits minute facts',async()=>{
 const bound={...identity,version:2,timeUnit:'minute',minuteOrigin:'2026-10-31T00:00:00+08:00'},minuteRun={...run,version:2,result:{...run.result,timeUnit:'minute'}},calls=[];
 const group={id:'V2',token:'KNOWN',definition:{runSeconds:120},scenarios:[]};
 const h=harness('ScheduleCapacity.tsx','ScheduleCapacity',{identity:bound,run:minuteRun,canWrite:true,api:async(path,body)=>{
  calls.push([path,body]);
  if(path.includes('?datasetId='))return [];
  if(path==='/workbooks/scenario/groups')return group;
  if(path.endsWith('/scenarios')||path.endsWith('/batch'))return {...group,scenarios:[{id:'SCENE',conditions:body.conditions||[]}]};
  assert.equal(path,'/workbooks/schedule-capacity');assert.equal(body.identity,bound);
  return {...response,identity:bound,day:body.day,timeUnit:'minute',maxRunSeconds:120,theoretical:{selected:{total:1200}},summary:{...response.summary,late:2},bottlenecks:{lateness:[{days:1,count:2}]}};
 }});
 await h.flush();
 assert.match(h.text(),/分钟排程/);assert.match(h.text(),/所选组合理论上限/);
 assert.equal(h.button('模拟排程并更新图表').props.disabled,true);
 h.label('排产瓶颈日期').props.onChange({target:{value:'2'}});await h.flush();
 assert.deepEqual(calls.filter(([path])=>path==='/workbooks/schedule-capacity').map(([,body])=>body.day),[1,2]);
 h.component('ScheduleCapacityParameters').props.onChange(draft);await h.flush();
 h.find(n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:true}});await h.flush();
 h.button('模拟排程并更新图表').props.onClick();await h.flush();
 const [,created]=calls.find(([path])=>path==='/workbooks/scenario/groups');
 assert.equal(created.facts.observationTime,'2026-10-31T16:00:00.000Z');
 assert.equal(created.purpose,'capacity-bottleneck');
 assert.ok(calls.some(([path])=>path.endsWith('/batch')));
 h.close();
});

test('E7 loads lazily and stays mounted while inspecting other result views',async()=>{
 const bound={...identity,inputHash:'INPUT',resultHash:'RESULT'},r={...run,inputHash:'INPUT',resultHash:'RESULT',version:1},calls=[];
 const h=harness('EquipmentSchedule.tsx','EquipmentSchedule',{run:r,canExport:false,api:async path=>{calls.push(path);if(path.includes('/context?'))return {identity:bound,preferenceScope:'TEST'};throw Error('private other-view query intentionally unavailable');}});await h.flush();assert.ok(!h.all().some(n=>n.type==='ScheduleCapacity'));
 h.button('产能排产瓶颈分析').props.onClick();await h.flush();assert.equal(h.component('ScheduleCapacity').props.identity.fingerprint,'E7');h.button('任务明细').props.onClick();await h.flush();assert.ok(h.component('ScheduleCapacity'));assert.ok(h.all().some(n=>n.type==='div'&&n.props.hidden===true&&n.props.children?.type==='ScheduleCapacity'));h.close();
});

const summaryData={...response,date:'2026-11-01',resources:[{id:'E1',kind:'equipment',load:1},{id:'E2',kind:'equipment',load:.2},{id:'TL',kind:'tools',load:null},{id:'C',kind:'crew',load:1}],suggestions:[{id:'ADD',label:'新增设备',reason:'设备实际占用已满',patch:{id:'add|E1',before:0,after:1}}],theoretical:{selected:{total:381.237,byKind:{equipment:1000,tools:666.666,crew:381.237},bottlenecks:[{name:'调配灌装组'}]}}};
test('E7 homepage summarizes resources and opens details instead of rendering task lists',async()=>{
 const h=await setup();assert.equal(h.button('查看基线').props['aria-pressed'],true);assert.ok(!h.text().includes('冻结来源'));assert.ok(!h.all().some(n=>n.type==='h3'&&text(n)==='产能排产瓶颈分析'));assert.ok(h.component('ScheduleCapacitySummary'));assert.ok(!h.all().some(n=>n.type==='ScheduleResourceDetails'));assert.ok(!h.text().includes('所选日实际资源负荷与计算支撑'));h.close();
});
test('shared limit bars and actual pressure summaries select their own category',async()=>{
 const seen=[],h=harness('ScheduleCapacitySummary.tsx','ScheduleCapacitySummary',{data:summaryData,onDialog:d=>seen.push(d),onSuggestion:s=>seen.push(s),disabled:false});await h.flush();
 assert.match(h.text(),/共享资源共同约束/);assert.match(h.text(),/1,000 千克/);assert.match(h.text(),/381.237/);assert.match(h.text(),/资料未完整 1 项/);assert.match(h.text(),/调配灌装组/);
 h.label('设备上限计算与明细').props.onClick();assert.equal(seen.at(-1).kind,'category');assert.equal(seen.at(-1).category,'equipment');h.label('工装实际排产压力明细').props.onClick();assert.equal(seen.at(-1).kind,'resource-category');assert.equal(seen.at(-1).category,'tools');h.button('加入本次调整').props.onClick();assert.equal(seen.at(-1).id,'ADD');h.close();
});
test('category popup contains only its resource class with targeted calculation and sources',async()=>{
 for(const category of ['equipment','tools','crew']){
  const h=harness('ScheduleCapacityDetails.tsx','ScheduleCapacityDetails',{data:summaryData,dialog:{kind:'category',category},onDialog(){},onClose(){}});await h.flush();const list=h.component('ScheduleResourceDetails').props.resources;assert.ok(list.length>0);assert.ok(list.every(r=>r.kind===category));const component={equipment:'CapacityEquipmentExplanation',tools:'CapacityToolExplanation',crew:'CapacityCrewExplanation'}[category];assert.ok(h.component(component));assert.match(h.text(),/理论上限/);assert.match(h.text(),/数据来源/);h.close();
 }
});
test('all improvement details preserve cumulative draft callbacks and busy state',async()=>{
 let applied;const h=harness('ScheduleCapacityDetails.tsx','ScheduleCapacityDetails',{data:summaryData,dialog:{kind:'suggestions'},onDialog(){},onClose(){},onSuggestion:s=>applied=s,disabled:false});await h.flush();assert.match(h.text(),/设备实际占用已满/);h.button('加入本次调整').props.onClick();assert.equal(applied.id,'ADD');h.update({disabled:true});await h.flush();assert.equal(h.button('加入本次调整').props.disabled,true);h.close();
});

test('locating a task from the floating details closes it before switching views',async()=>{
 const seen=[],h=await setup();h.update({onTask:id=>seen.push(id)});await h.flush();h.component('ScheduleCapacitySummary').props.onDialog({kind:'resource-category',category:'equipment'});await h.flush();h.component('ScheduleCapacityDetails').props.onTask('T');await h.flush();assert.deepEqual(seen,['T']);assert.ok(!h.all().some(n=>n.type==='ScheduleCapacityDetails'));h.close();
});

test('latest simulated analysis replaces every summary and can switch back to the frozen baseline',async()=>{
 const h=await setup({saved:true});assert.equal(h.component('ScheduleCapacitySummary').props.data.identity.runId,'CANDIDATE');assert.match(h.text(),/最新模拟 · 尚未发布/);assert.equal(h.component('ScheduleCapacityParameters').props.options[0].value,1,'draft still anchored to original baseline');h.button('查看基线').props.onClick();await h.flush();assert.equal(h.component('ScheduleCapacitySummary').props.data.identity.runId,'BASE');h.button('查看最新模拟').props.onClick();await h.flush();assert.equal(h.component('ScheduleCapacitySummary').props.data.summary.onTime,1);h.close();
});
test('second iteration rebases recommendations onto original values and keeps the same baseline',async()=>{
 const h=await setup({saved:true});h.component('ScheduleCapacitySummary').props.onSuggestion({patch:{id:draft[0].id,before:3,after:5}});await h.flush();const patches=h.component('ScheduleCapacityParameters').props.patches;assert.equal(patches[0].before,1);assert.equal(patches[0].after,5);assert.equal(h.button('发布生效').props.disabled,true);h.find(n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:true}});await h.flush();h.button('模拟排程并更新图表').props.onClick();await h.flush();const submitted=h.calls.filter(c=>c.path.endsWith('/scenarios')).at(-1);assert.equal(submitted.body.conditions[0].patches[0].before,1);assert.equal(submitted.body.conditions[0].patches[0].after,5);assert.equal(h.calls.filter(c=>c.path==='/workbooks/scenario/groups').length,0,'same group, same original baseline');h.close();
});
test('failed simulated chart analysis cannot publish an otherwise completed trial',async()=>{
 const h=await setup({saved:true,failTrial:true});assert.match(h.text(),/模拟图表刷新失败/);assert.equal(h.button('发布生效').props.disabled,true);assert.equal(h.component('ScheduleCapacitySummary').props.data.identity.runId,'BASE');h.close();
});

test('publication scope can remain local to this plan and requires a separate final confirmation',async()=>{
 const h=await setup({saved:true});h.button('发布生效').props.onClick();await h.flush();h.label('产能发布范围').props.onChange({target:{value:'plan'}});await h.flush();assert.match(h.text(),/共享产能参数保留/);assert.equal(h.calls.filter(c=>c.path.endsWith('/candidate')).length,0);h.button('确认发布生效').props.onClick();await h.flush();const request=h.calls.find(c=>c.path.endsWith('/candidate'));assert.equal(request.body.capacityScope,'plan');assert.equal(request.body.expectedParameterRevision,undefined);h.close();
});

test('an additional simulated physical resource increments the original template count',async()=>{
 const add={id:'add|E',kind:'add',object:'E',value:0},h=await setup({saved:true,initialPatches:[...draft,{id:add.id,before:0,after:1}],baseOptions:[{id:draft[0].id,value:1},add],trialOptions:[{id:'add|SIM',kind:'add',object:'SIM',sourceObject:'E',value:0}]});h.component('ScheduleCapacitySummary').props.onSuggestion({patch:{id:'add|SIM',before:0,after:1}});await h.flush();const patch=h.component('ScheduleCapacityParameters').props.patches.find(p=>p.id===add.id);assert.equal(patch.before,0);assert.equal(patch.after,2);assert.ok(!h.component('ScheduleCapacityParameters').props.patches.some(p=>p.id==='add|SIM'));h.close();
});
test('late chart responses cannot replace a newer simulated date',async()=>{
 const waits=[],h=await setup({saved:true,trialWaits:waits});assert.equal(waits.length,1);assert.equal(h.button('发布生效').props.disabled,true);h.label('排产瓶颈日期').props.onChange({target:{value:'2'}});await h.flush();assert.equal(waits.length,2);waits[1].resolve(waits[1].result);await h.flush();assert.equal(h.component('ScheduleCapacitySummary').props.data.day,2);waits[0].resolve(waits[0].result);await h.flush();assert.equal(h.component('ScheduleCapacitySummary').props.data.day,2);h.close();
});

test('a simulated task opens its own exact candidate task view without losing parameter drafts',async()=>{
 const h=await setup({saved:true});h.component('ScheduleCapacitySummary').props.onDialog({kind:'resources'});await h.flush();h.component('ScheduleCapacityDetails').props.onTask('SIM-TASK');await h.flush();const view=h.component('WorkbookRunView');assert.equal(view.props.run.id,'CANDIDATE');assert.equal(view.props.initialView,'E6');assert.equal(view.props.initialTaskId,'SIM-TASK');assert.equal(h.component('ScheduleCapacityParameters').props.patches[0].after,3);h.close();
});

test('a late simulated task uses its own supported date window instead of an invalid 44-day query',async()=>{
 const bound={...identity,inputHash:'INPUT',resultHash:'RESULT'},r={...run,inputHash:'INPUT',resultHash:'RESULT',version:1,selection:{startDay:1,endDay:44},result:{timeUnit:'day',tasks:[{id:'LATE',start:35,end:36}]}},calls=[];
 const h=harness('EquipmentSchedule.tsx','EquipmentSchedule',{run:r,initialView:'E6',initialTaskId:'LATE',canExport:false,api:async path=>{calls.push(path);if(path.includes('/context?'))return {identity:bound,preferenceScope:'TEST'};throw Error('private payload inspection');}});await h.flush();const request=JSON.parse(new URLSearchParams(calls.find(p=>p.includes('/query?')).split('?')[1]).get('request'));assert.equal(request.taskId,'LATE');assert.equal(request.fromDate,'2026-12-05');assert.ok((Date.parse(request.toDateInclusive)-Date.parse(request.fromDate))/86400000<28);h.close();
});

test('capacity bars and pressure line use separate scales; clicking a date selects without opening details',async()=>{
 let selected;const h=harness('ScheduleCapacityChart.tsx','ScheduleCapacityChart',{days:[response.days[0],{...response.days[1],capacityKg:0,pressure:4},{...response.days[2],capacityKg:null,capacityError:'missing'}],day:1,disabled:false,onDayChange:d=>selected=d});await h.flush();
 assert.match(h.text(),/左轴：kg\/日/);assert.match(h.text(),/右轴：项/);assert.ok(h.all().some(n=>n.type==='polyline'&&n.props.points));assert.equal(h.all().filter(n=>n.type==='circle').length,3);
 const days=h.all().filter(n=>n.type==='g'&&n.props.role==='button');assert.match(days[1].props['aria-label'],/上限 0 kg/);assert.match(days[2].props['aria-label'],/上限 -/);days[1].props.onClick();assert.equal(selected,2);days[2].props.onKeyDown({key:'Enter',preventDefault(){}});assert.equal(selected,3);
 h.update({disabled:true});await h.flush();h.all().find(n=>n.type==='g'&&n.props.role==='button').props.onClick();assert.equal(selected,3);h.close();
});
test('latest simulation updates daily capacity bars as well as summary and retains a separate activation step',async()=>{
 const h=await setup({saved:true});assert.equal(h.component('ScheduleCapacityChart').props.days[0].capacityKg,20);assert.equal(h.component('ScheduleCapacityChart').props.days[0].pressure,0);assert.equal(h.calls.filter(c=>c.path.endsWith('/candidate')).length,0);
 h.button('查看基线').props.onClick();await h.flush();assert.equal(h.component('ScheduleCapacityChart').props.days[0].capacityKg,10);h.button('查看最新模拟').props.onClick();await h.flush();assert.equal(h.component('ScheduleCapacityChart').props.days[0].capacityKg,20);assert.match(h.component('ParameterHint').props.description,/不是生效倒计时/);h.close();
});
test('a temporary progress request failure retries automatically and still refreshes simulated analysis',async()=>{
 const h=await setup({failPollOnce:true});h.component('ScheduleCapacityParameters').props.onChange(draft);h.find(n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:true}});await h.flush();h.button('模拟排程并更新图表').props.onClick();await h.flush();await h.tick();assert.match(h.text(),/正在自动重试/);await h.tick();assert.ok(!h.text().includes('模拟进度读取失败'));assert.equal(h.component('ScheduleCapacityChart').props.days[0].capacityKg,20);assert.equal(h.calls.filter(c=>c.path.endsWith('/candidate')).length,0);h.close();
});

test('adopting a CR updates the shared result-view owner even without an outer callback',async()=>{
 const old={...run,version:10,inputHash:'OLD-IN',resultHash:'OLD-OUT',result:{source:{datasetId:'D',version:10},timeUnit:'day',tasks:[],demandResults:[]}},next={...old,id:'CR1',inputHash:'NEW-IN',resultHash:'NEW-OUT',planRevision:{label:'V10 CR1',number:1},provenance:undefined};
 const h=harness('WorkbookRunView.tsx','WorkbookRunView',{run:old,api:async()=>{},canWrite:true});await h.flush();h.component('EquipmentSchedule').props.onRun(next);await h.flush();assert.equal(h.component('EquipmentSchedule').props.run.id,'CR1');assert.equal(h.component('EquipmentSchedule').props.run.inputHash,'NEW-IN');
 h.update({run:{...old,id:'HISTORY'}});await h.flush();assert.equal(h.component('EquipmentSchedule').props.run.id,'HISTORY','explicit history selection replaces the local adopted view');h.close();
});
test('all six result tabs query the adopted CR identity instead of the previous run',async()=>{
 const revised={...run,id:'CR1',version:10,inputHash:'NEW-IN',resultHash:'NEW-OUT',planRevision:{label:'V10 CR1'},result:{timeUnit:'day',tasks:[]}},bound={...identity,version:10,runId:'CR1',inputHash:'NEW-IN',resultHash:'NEW-OUT',fingerprint:'CR1'},calls=[];
 const h=harness('EquipmentSchedule.tsx','EquipmentSchedule',{run:revised,canExport:false,api:async path=>{calls.push(path);if(path.includes('/context?'))return {identity:bound,preferenceScope:'TEST'};throw Error('query identity inspection');}});await h.flush();
 for(const label of ['设备甘特','需求交付','设备负荷','人员工装','物料风险','任务明细']){h.button(label).props.onClick();await h.flush();const q=JSON.parse(new URLSearchParams(calls.filter(p=>p.includes('/query?')).at(-1).split('?')[1]).get('request'));assert.equal(q.identity.runId,'CR1');assert.equal(q.identity.inputHash,'NEW-IN');assert.equal(q.identity.resultHash,'NEW-OUT');assert.equal(h.label('当前计划版本').props.children,'V10 CR1');}
 h.close();
});
