import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {listRules,ruleDetails} from '../server/rules-knowledge.mjs';

const element=(type,props)=>({type,props:props||{}});
const nodes=t=>Array.isArray(t)?t.flatMap(nodes):t&&typeof t==='object'?[t,...nodes(t.props?.children)]:[];
const text=t=>Array.isArray(t)?t.map(text).join(''):t&&typeof t==='object'?text(t.props?.children):t==null?'':String(t);
function harness(file,name,api){
 const compiled=ts.transpileModule(fs.readFileSync(new URL('../src/'+file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
 const slots=[],effects=[],cleanups=[],timers=new Map();let cursor=0,dirty=true,tree,timerId=0;
 const react={useState(value){const i=cursor++;if(!(i in slots))slots[i]=typeof value==='function'?value():value;return [slots[i],value=>{const next=typeof value==='function'?value(slots[i]):value;if(!Object.is(slots[i],next)){slots[i]=next;dirty=true;}}];},
  useRef(value){const i=cursor++;if(!(i in slots))slots[i]={current:value};return slots[i];},
  useReducer(reducer,value){const [state,setState]=react.useState(value);return [state,action=>setState(previous=>reducer(previous,action))];},
  useEffect(fn,deps){const i=cursor++,old=slots[i];if(!old||deps.some((v,n)=>!Object.is(v,old[n]))){slots[i]=deps;effects.push(()=>{cleanups[i]?.();cleanups[i]=fn();});}}};
 const module={exports:{}};
 const navigation={exports:{}};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../src/data-asset-navigation.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{module:navigation,exports:navigation.exports});
 const require=name=>name==='./data-asset-navigation'?navigation.exports:name==='react'?react:name==='react/jsx-runtime'?{jsx:element,jsxs:element,Fragment:'fragment'}:new Proxy({}, {get:(_,key)=>String(key)});
 function expand(tree){if(Array.isArray(tree))return tree.map(expand);if(!tree||typeof tree!=='object')return tree;if(typeof tree.type==='function'&&['AssetDirectory','AssetQuery','AssetPagination'].includes(tree.type.name))return expand(tree.type(tree.props));return {...tree,props:{...tree.props,children:expand(tree.props.children)}};}
 vm.runInNewContext(compiled,{module,exports:module.exports,require,URLSearchParams,setTimeout:fn=>{timers.set(++timerId,fn);return timerId;},clearTimeout:id=>timers.delete(id)});
 return {all:()=>nodes(tree),text:()=>text(tree),find(predicate){const result=nodes(tree).find(predicate);assert.ok(result,'missing expected element');return result;},async flush(){for(let n=0;n<45;n++){
  if(dirty){cursor=0;dirty=false;tree=module.exports[name]({api,navigation:element('nav',{children:'知识分类'})});if(typeof tree?.type==='function'&&tree.type.name==='WorkspaceColumns')tree=tree.type(tree.props);else if(tree?.type==='WorkspaceColumns')tree=element('section',{children:[tree.props.left,tree.props.right]});tree=expand(tree);}
  for(const effect of effects.splice(0))effect();for(const [id,fn]of [...timers]){timers.delete(id);fn();}
  await Promise.resolve();await Promise.resolve();
 }assert.equal(dirty,false);},cleanup(){for(const cleanup of cleanups)cleanup?.();}};
}
test('knowledge tab enters the dedicated rules page without fetching a GitHub rules directory',async()=>{
 const calls=[],h=harness('CollaborationPanels.tsx','ProjectKnowledge',async url=>{calls.push(url);return {items:[]};});
 await h.flush();assert.ok(!h.all().some(node=>node.type==='button'&&text(node)==='开发任务'));h.find(node=>node.type==='button'&&text(node)==='规则与约束').props.onClick();await h.flush();
 assert.ok(h.all().some(node=>node.type==='RulesKnowledge'));assert.ok(!calls.some(url=>url.includes('section=rules')));h.cleanup();
});
test('the ontology tab keeps its full graph through a dedicated searchable asset library',async()=>{
 const calls=[],h=harness('CollaborationPanels.tsx','ProjectKnowledge',async url=>{calls.push(url);return {items:[]};});await h.flush();
 h.find(n=>n.type==='button'&&text(n)==='知识图谱').props.onClick();await h.flush();
 assert.ok(h.all().some(n=>n.type==='DataAssetsLibrary'));assert.ok(!calls.some(url=>url.includes('section=ontology')));h.cleanup();
});
test('asset categories stay compact while the main directory supports search, paging, associated definitions and full back/forward history',async()=>{
 const calls=[],id='DA-'+'1'.repeat(20),other='DA-'+'2'.repeat(20);
 const api=async url=>{calls.push(url);if(!url.includes('?'))return {id:url.endsWith(other)?other:id,title:'物料编号',links:[],incoming:[],children:[],source:{},facts:{},sections:[]};return {category:new URL(url,'http://fixture').searchParams.get('category'),filters:[{key:'scope',label:'资料来源',options:[{value:'current',label:'当前应用结构',count:81}]}],items:[{id,title:'物料主数据',summary:'登记物料的业务标识和相关属性。',category:'table',scope:'current',kind:'输入',status:'当前结构声明'}],total:81,page:new URL(url,'http://fixture').searchParams.get('page')==='2'?2:1,pages:3,categories:[{id:'table',label:'数据原表与源结构',count:105},{id:'field',label:'表字段与数据字典',count:1278}],scopes:[{id:'current',label:'当前应用结构'}],kinds:['输入'],statuses:['当前结构声明'],totals:{assets:6266,currentTables:40,currentFields:514,graphTables:65,graphFields:764,entities:19,properties:574,sourceMappings:565}};};
 const h=harness('DataAssetsLibrary.tsx','DataAssetsLibrary',api);await h.flush();
 assert.equal(new URL(calls[0],'http://fixture').searchParams.get('category'),'');
 assert.ok(!h.all().some(n=>n.type==='OntologyGraph'),'default is the full directory');
 const left=h.find(n=>n.props['aria-label']==='数据资产分类');assert.doesNotMatch(text(left),/物料主数据|登记物料/);
 assert.match(h.text(),/6,266/);assert.match(h.text(),/登记物料的业务标识/);
 h.find(n=>n.type==='button'&&text(n)==='下一页').props.onClick();await h.flush();assert.ok(calls.at(-1).includes('page=2'));
 h.find(n=>n.type==='input'&&n.props.type==='search').props.onChange({target:{value:'物料编号'}});await h.flush();assert.ok(calls.at(-1).includes('page=1'));
 h.find(n=>n.type==='button'&&text(n)==='下一页').props.onClick();await h.flush();
 const pane=h.find(n=>n.props['aria-label']==='数据资产浏览').props.ref;pane.current={scrollTop:0};
 const listPane=h.find(n=>n.props.className==='ai-asset-table-wrap').props.ref;listPane.current={scrollTop:640};
 h.find(n=>n.type==='button'&&text(n)==='物料主数据').props.onClick();await h.flush();
 assert.equal(pane.current.scrollTop,0);
 h.find(n=>typeof n.type==='function'&&n.type.name==='DataAssetDetail').props.onChoose(other);await h.flush();assert.ok(calls.at(-1).endsWith(other));
 h.find(n=>n.type==='button'&&text(n)==='← 后退').props.onClick();await h.flush();assert.ok(calls.at(-1).endsWith(id));
 h.find(n=>n.type==='button'&&text(n)==='前进 →').props.onClick();await h.flush();assert.ok(calls.at(-1).endsWith(other));
 h.find(n=>n.type==='button'&&text(n)==='返回资产清单').props.onClick();await h.flush();
 assert.equal(h.find(n=>n.type==='input').props.value,'物料编号');assert.equal(listPane.current.scrollTop,640);
 assert.match(h.text(),/显示第 51–81 项/);
 h.find(n=>n.type==='button'&&text(n).startsWith('完整知识图谱')).props.onClick();await h.flush();assert.ok(h.all().some(n=>n.type==='OntologyGraph'));
 assert.equal(h.find(n=>n.type==='button'&&text(n)==='前进 →').props.disabled,true,'new branch clears forward history');
 assert.ok(calls.every(url=>url.startsWith('/collaboration/data-assets')));h.cleanup();
});
test('source reading and nested documents occupy the right pane, return to the same card and reset on category changes',async()=>{
 const api=async()=>({items:[{id:'v2',title:'V2 正式基线',links:[{label:'V2需求设计',url:'https://github.com/huiliangtao666/APS/blob/main/docs/design.md'}]}]});
 const h=harness('CollaborationPanels.tsx','ProjectKnowledge',api);await h.flush();
 const selected=()=>h.find(node=>node.type==='button'&&text(node)==='V2 正式基线');
 const entry=h.find(node=>typeof node.type==='function'&&node.type.name==='EntryDetail');
 entry.props.onOpen({label:'V2需求设计',url:'https://github.com/huiliangtao666/APS/blob/main/docs/design.md'});await h.flush();
 assert.equal(selected().props['aria-pressed'],true);
 let reader=h.find(node=>node.type==='KnowledgeReader');assert.equal(reader.props.link.label,'V2需求设计');
 reader.props.onOpen({label:'关联文档',url:'https://github.com/huiliangtao666/APS/blob/main/docs/related.md'});await h.flush();
 reader=h.find(node=>node.type==='KnowledgeReader');assert.equal(reader.props.link.label,'关联文档');reader.props.onBack();await h.flush();
 reader=h.find(node=>node.type==='KnowledgeReader');assert.equal(reader.props.link.label,'V2需求设计');reader.props.onBack();await h.flush();
 assert.ok(h.all().some(node=>typeof node.type==='function'&&node.type.name==='EntryDetail'));assert.equal(selected().props['aria-pressed'],true);
 entry.props.onOpen({label:'V2需求设计',url:'https://github.com/huiliangtao666/APS/blob/main/docs/design.md'});await h.flush();
 h.find(node=>node.type==='button'&&text(node)==='问题').props.onClick();await h.flush();assert.ok(!h.all().some(node=>node.type==='KnowledgeReader'));h.cleanup();
});
test('scenario type and business search select visible entries and retain their prototype/data associations',async()=>{
 const api=async()=>({items:[{id:'old',title:'生产与日结',validationKind:'scenario'},
  {id:'minute',title:'分钟排程与半小时刻度展示',validationKind:'prototype',assets:[{id:'equipment-minute',kind:'prototype',name:'分钟版.html'}]},
  {id:'v2',title:'完整 V2.0 仿真数据',validationKind:'dataset'}]});
 const h=harness('CollaborationPanels.tsx','ProjectKnowledge',api);await h.flush();h.find(n=>n.type==='button'&&text(n)==='验证场景').props.onClick();await h.flush();
 h.find(n=>n.type==='button'&&text(n)==='交互原型（1）').props.onClick();await h.flush();
 const entry=h.find(n=>typeof n.type==='function'&&n.type.name==='EntryDetail');assert.equal(entry.props.entry.id,'minute');assert.equal(entry.props.entry.assets[0].id,'equipment-minute');
 h.find(n=>n.type==='button'&&text(n)==='全部（3）').props.onClick();await h.flush();
 h.find(n=>n.type==='input'&&n.props.type==='search').props.onChange({target:{value:'V2.0'}});await h.flush();
 assert.equal(h.find(n=>typeof n.type==='function'&&n.type.name==='EntryDetail').props.entry.id,'v2');h.cleanup();
});
test('rules list selects business details and sources, and filtering/searching stays read-only',async()=>{
 const calls=[],api=async(url,body)=>{assert.equal(body,undefined);calls.push(url);const parsed=new URL(url,'http://fixture.test');
  if(parsed.pathname==='/collaboration/rules')return listRules(Object.fromEntries(parsed.searchParams));
  return ruleDetails(parsed.pathname.split('/').at(-1));};
 const h=harness('RulesKnowledge.tsx','RulesKnowledge',api);await h.flush();
 assert.doesNotMatch(h.text(),/一句话规则|按业务含义归纳现有代码/);
 const indicators=h.find(node=>node.props['aria-label']==='本规则指标');
 for(const label of ['成熟度','引用次数','验证场景','来源文件'])assert.ok(text(indicators).includes(label));
 assert.match(text(indicators),/—/);assert.match(h.text(),/业务说明/);assert.match(h.text(),/规则源头/);
 const ruleButtons=h.all().filter(node=>node.type==='button'&&/^\d+\. /.test(text(node)));
 assert.equal(Number(text(ruleButtons[0]).split('.')[0]),84);
 assert.ok(ruleButtons.every((node,i)=>i===0||Number(text(ruleButtons[i-1]).split('.')[0])>Number(text(node).split('.')[0])));
 assert.ok(calls.some(url=>url.includes('order=desc')));
 const examples=h.find(node=>node.props['aria-label']==='规则业务例子');
 assert.match(text(examples),/例 1：/);assert.match(text(examples),/例 2：/);assert.match(text(examples),/示意场景/);
 const maturity=h.find(node=>node.props['aria-label']==='规则成熟度现状');
 assert.match(text(maturity),/成熟度现状/);assert.match(text(maturity),/候选/);assert.match(text(maturity),/还缺什么/);
 assert.match(text(maturity),/本轮未重跑/);assert.match(text(maturity),/第 5 页/);
 const badges=h.all().filter(node=>node.type==='span'&&node.props.className?.includes('ai-maturity-badge'));
 assert.ok(badges.length);assert.ok(badges.every(node=>/^L[0-3]$/.test(text(node))));
 const levels=h.find(node=>node.props['aria-label']==='成熟度分级');assert.equal(text(levels),'L0L1L2L3');
 h.find(node=>node.type==='input'&&node.props.type==='search').props.onChange({target:{value:'需求的处理先后由所选排序方式决定'}});await h.flush();
 h.find(node=>node.type==='button'&&text(node).includes('需求的处理先后由所选排序方式决定')).props.onClick();await h.flush();
 const definitionOnly=h.find(node=>node.props['aria-label']==='规则成熟度现状');
 assert.equal(text(h.find(node=>node.type==='span'&&node.props.className?.includes('ai-maturity-badge')&&text(node)==='L1')),'L1');assert.match(text(definitionOnly),/尚未关联/);
 assert.ok(!text(definitionOnly).includes('已有考题依据'));
 assert.ok(!h.all().some(node=>node.type==='label'&&text(node).startsWith('条目类型')));
 assert.ok(!h.all().some(node=>node.type==='button'&&/^\d+\. CP\d/.test(text(node))));
 h.find(node=>node.type==='input'&&node.props.type==='search').props.onChange({target:{value:'以准时交付为目标时'}});await h.flush();
 const algorithmTab=h.find(node=>node.type==='button'&&text(node).includes('以准时交付为目标时'));
 assert.ok(Number(text(algorithmTab).split('.')[0])<=20);algorithmTab.props.onClick();await h.flush();
 assert.match(h.text(),/未排也不会从考核范围里消失/);assert.match(h.text(),/10笔需求中排入8笔/);
 h.find(node=>node.type==='input'&&node.props.type==='search').props.onChange({target:{value:'按最早交期排程'}});await h.flush();
 const tab=h.find(node=>node.type==='button'&&text(node).includes('按最早交期排程'));tab.props.onClick();await h.flush();
 assert.match(h.text(),/到货日相同的需求/);assert.ok(h.all().some(node=>node.type==='a'&&node.props.href.includes('/blob/')));
 assert.ok(h.all().some(node=>node.type==='summary'&&text(node).includes('归并前的原始记录')));
 h.find(node=>node.type==='input'&&node.props.type==='search').props.onChange({target:{value:'CP169'}});await h.flush();
 assert.match(h.text(),/生产计算精度/);assert.ok(calls.some(url=>url.includes('q=CP169')));
 h.find(node=>node.type==='input').props.onChange({target:{value:'物理人员池'}});await h.flush();
 assert.match(h.text(),/不能重复获得同一批人/);assert.match(h.text(),/举个例子/);assert.match(h.text(),/两个技能组都引用同一个5人班组/);
 h.find(node=>node.type==='input').props.onChange({target:{value:'不存在的规则关键字XYZ'}});await h.flush();
 assert.match(h.text(),/未找到匹配规则/);assert.ok(!h.text().includes('正在读取规则说明'));h.cleanup();
});
