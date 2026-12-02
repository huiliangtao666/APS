import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {randomUUID} from 'node:crypto';

const el=(type,props)=>({type,props:props||{}}),nodes=tree=>Array.isArray(tree)?tree.flatMap(nodes):tree&&typeof tree==='object'?[tree,...nodes(tree.props?.children)]:[],text=tree=>Array.isArray(tree)?tree.map(text).join(''):tree&&typeof tree==='object'?text(tree.props?.children):tree==null?'':String(tree);
function harness(file,name,props){
 const slots=[],cleanups=[],effects=[];let cursor=0,dirty=true,tree;
 const react={useState(value){const i=cursor++;if(!(i in slots))slots[i]=typeof value==='function'?value():value;return [slots[i],value=>{const next=typeof value==='function'?value(slots[i]):value;if(!Object.is(next,slots[i])){slots[i]=next;dirty=true;}}];},useRef(value){return slots[cursor++]??={current:value};},useEffect(fn,deps){const i=cursor++,old=slots[i];if(!old||deps.some((value,n)=>!Object.is(value,old[n]))){slots[i]=deps;effects.push(()=>{cleanups[i]?.();cleanups[i]=fn();});}}};
 const module={exports:{}},source=ts.transpileModule(fs.readFileSync(new URL('../src/'+file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
 const require=name=>name==='./praetor-bridge'?{sendToChat:async()=>{},praetor:{onCommand:()=>()=>{}}}:name==='react'?react:name==='react/jsx-runtime'?{jsx:el,jsxs:el,Fragment:'fragment'}:new Proxy({}, {get:(_,key)=>String(key)});
 const events=[];vm.runInNewContext(source,{module,exports:module.exports,require,crypto:{randomUUID},Event,window:{dispatchEvent:event=>events.push(event.type)}});
 return {events,all:()=>nodes(tree),text:()=>text(tree),find(predicate){const item=nodes(tree).find(predicate);assert.ok(item,'missing element');return item;},async flush(){for(let n=0;n<35;n++){if(dirty){cursor=0;dirty=false;tree=module.exports[name](props);}for(const effect of effects.splice(0))effect();await Promise.resolve();await Promise.resolve();}assert.equal(dirty,false);}};
}
const item=(id)=>({id,updatedAt:'2026-12-02T00:00:00Z',createdAt:'2026-12-02T00:00:00Z',submittedBy:'ordinary',question:'请新增规则'+id,workspaceId:'APS-Test',datasetId:'D',version:2,ruleChanges:[]});
test('ordinary users see a read-only role list and operators allocate the selected user role',async()=>{
 for(const operator of [false,true]){
  const calls=[],data={workspaceId:'APS-Test',canManagePermissions:operator,items:[{userId:'a',name:'A',role:'user'}]};
  const h=harness('UserPermissions.tsx','UserPermissions',{api:async(url,body)=>{calls.push({url,body});if(body){data.items[0].role=body.role;return {}; }return data;}});await h.flush();
  const dialog=h.find(node=>node.type==='dialog');dialog.props.ref.current={showModal(){},close(){}};
  h.find(node=>node.type==='button'&&text(node)==='用户权限管理').props.onClick();await h.flush();
  const select=h.find(node=>node.type==='select');assert.equal(select.props.disabled,!operator);
  if(operator){select.props.onChange({target:{value:'operator'}});await h.flush();assert.equal(calls.filter(call=>call.body).length,1);assert.equal(calls.find(call=>call.body).body.userId,'a');assert.ok(h.events.includes('aps-permissions-updated'));}
  else assert.ok(h.text().includes('仅运营用户可以分配角色'));
 }
});
test('review inbox confirms individual or all pending proposals and opens the operator own result conversation',async()=>{
 const calls=[];let items=[item('one'),item('two')],refreshed=0,opened;
 const h=harness('RuleReviewInbox.tsx','RuleReviewInbox',{api:async(url,body)=>{calls.push({url,body});if(body){const results=body.ids.map(id=>({id,success:true,sessionId:'operator-session',message:'规则已完成修改。'}));items=items.filter(item=>!body.ids.includes(item.id));return {results};}return {items};},onReviewed:()=>refreshed++,onConversation:id=>{opened=id;}});
 await h.flush();h.find(node=>node.type==='button'&&text(node)==='一键确认全部（2）').props.onClick();await h.flush();
 const request=calls.find(call=>call.body).body;assert.deepEqual([...request.ids],['one','two']);assert.equal(request.decision,'approve');assert.equal(request.versions.one,item('one').updatedAt);assert.equal(refreshed,1);assert.ok(h.events.includes('aps-rules-knowledge-updated'));
 h.find(node=>node.type==='button'&&text(node)==='查看我的审核对话').props.onClick();assert.equal(opened,'operator-session');assert.ok(h.text().includes('暂无待审核'));
});
test('cancel actions preserve idempotency on retry and never claim a rule update',async()=>{
 const calls=[];let fail=true,items=[item('one')];const h=harness('RuleReviewInbox.tsx','RuleReviewInbox',{api:async(url,body)=>{if(body){calls.push(body);if(fail){fail=false;throw Error('回执未收到。');}items=[];return {results:[{id:'one',success:true,message:'规则库保持不变。'}]};}return {items};},onReviewed(){},onConversation(){}});
 await h.flush();h.find(node=>node.type==='button'&&text(node)==='取消此建议').props.onClick();await h.flush();assert.ok(h.text().includes('回执未收到'));
 h.find(node=>node.type==='button'&&text(node)==='取消此建议').props.onClick();await h.flush();assert.equal(calls[0].requestId,calls[1].requestId);assert.equal(calls[0].decision,'cancel');assert.ok(!h.events.includes('aps-rules-knowledge-updated'));
});
