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
 function require(name){
  if(name==='./WorkspaceBridge')return {readWorkspaceReturn:()=>undefined,clearWorkspaceReturn:()=>{}};
  if(name==='./issue-workspace-launch')return {readIssueWorkspaceLaunch:()=>undefined};
  if(name==='react')return react;if(name==='react-dom')return {createPortal:t=>t};if(name==='react/jsx-runtime')return {jsx:element,jsxs:element,Fragment:'fragment'};if(name.includes('workflow-task-selection'))return keys;if(name.includes('workbook-dates'))return dates;if(name.includes('workbook-view'))return view;if(name.includes('workbook-run-status'))return status;if(name==='./WorkbookOptimization')return {defaultObjective:{},optimizationRequest:()=>({}),defaultPriorities:['delivery','cleaning','stability'],OptimizationPriorities:'OptimizationPriorities',OptimizationComparison:'OptimizationComparison'};return new Proxy({}, {get:(_,k)=>String(k)});
 }
 const sessionStorage={getItem:()=>null,setItem:()=>{}};
 vm.runInNewContext(compiled,{exports:module.exports,require,module,URLSearchParams,sessionStorage,window:{setTimeout:()=>1,clearTimeout:()=>{},addEventListener(){},removeEventListener(){}}});
 const h={props,exports:module.exports,all:()=>nodes(tree),text:()=>text(tree),find(pred){const x=h.all().find(pred);assert.ok(x,'missing element');return x;},button(label){return h.find(n=>n.type==='button'&&text(n)===label);},component(name){return h.find(n=>n.type===name);},async flush(){for(let i=0;i<25;i++){if(dirty){cursor=0;dirty=false;tree=module.exports[exportName](h.props);if(exportName==='InputData'&&tree.type?.name==='DatasetWorkbench'){h.workbenchProps=tree.props;tree=tree.type(tree.props);}}for(const e of effects.splice(0))e();await Promise.resolve();await Promise.resolve();}assert.equal(dirty,false);},update(p){h.props={...h.props,...p};dirty=true;},cleanup(){for(const c of cleanups)c?.();}};
 return h;
}
async function emptyWorkbench(){
 const calls=[];
 async function api(path,body){calls.push({path,body});
  if(path==='/workbooks/schema')return {tables:{}};
  if(path==='/workbooks/datasets'||path.endsWith('/drafts')||path.startsWith('/workbooks/runs?'))return [];
  if(path.includes('/runs/'))throw Error('run_not_found');
  if(path.startsWith('/workbooks/datasets/'))return null;
  throw Error('unexpected '+path);
 }
 const h=hooks('InputData.tsx','InputData',{api,canWrite:true,canExport:true,reason:'isolated test'});
 await h.flush();return {h,calls};
}
test('one shared assistant stays present across original and collaboration pages without a saved run',async()=>{
 const {h,calls}=await emptyWorkbench();
 for(const label of ['排程流程','数据导入','插单','问题跟踪','AI 协作工作台']){
  h.button(label).props.onClick();await h.flush();
  const assistants=h.all().filter(node=>node.type==='ScheduleAnalysis');
  assert.equal(assistants.length,1,label);assert.equal(assistants[0].props.run,undefined,label);
  assert.equal(assistants[0].props.pageLabel,label);
 }
 for(const label of ['多方案试算比较','每日数据模拟器'])assert.ok(!h.all().some(node=>node.type==='button'&&text(node)===label),label);
 const prior=h.component('ScheduleAnalysis').props.openSignal;
 h.component('AiCollaboration').props.onOpenAssistant();await h.flush();
 assert.equal(h.component('ScheduleAnalysis').props.openSignal,prior+1);
 assert.ok(calls.every(call=>!call.body),'navigation never submits work');h.cleanup();
});

test('assistant selection updates the active plan and carries dataset selection across remounts',async()=>{
 const {h,calls}=await emptyWorkbench();
 const prior=h.component('ScheduleAnalysis').props.openSignal;
 const selected={id:'HEADER-PLAN',datasetId:ID,version:2,status:'partial',result:{},inputHash:'INPUT',resultHash:'RESULT'};
 h.component('ScheduleAnalysis').props.onSelectContext(selected);await h.flush();
 assert.equal(h.component('ScheduleAnalysis').props.run,selected);
 assert.equal(h.component('ScheduleAnalysis').props.openSignal,prior+1);
 assert.equal(h.component('ScheduleAnalysis').props.planId,'HEADER-PLAN');
 // Cross-dataset navigation must seed the new keyed workbench with the chosen plan.
 h.component('ScheduleAnalysis').props.onSelectContext({...selected,id:'NEW-HEAD',datasetId:'OTHER',assistantSourceRunId:'ROOT-PLAN'});await h.flush();
 assert.equal(h.workbenchProps.datasetId,'OTHER');
 assert.equal(h.workbenchProps.startupRunId,'ROOT-PLAN');
 assert.equal(h.workbenchProps.entryPage,'result');
 assert.equal(h.workbenchProps.assistantOpenSignal,prior+2);
 assert.ok(calls.every(call=>!call.body),'context selection never writes business data');
 h.cleanup();
});
