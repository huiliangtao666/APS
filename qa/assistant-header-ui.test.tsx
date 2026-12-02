import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {AssistantContextPicker} from '../src/AssistantContextPicker';

const datasets=[{id:'A',name:'日常生产'},{id:'B',name:'插单验证'},{id:'EMPTY',name:'新数据集'}];
const runs=[
 {id:'A1',datasetId:'A',version:1,status:'completed',resultHash:'a',createdAt:'2026-12-01T01:00:00Z'},
 {id:'B1',datasetId:'B',version:2,status:'partial',resultHash:'b'},
 {id:'FAIL',datasetId:'B',version:3,status:'failed',resultHash:'failed'},
 {id:'RUNNING',datasetId:'B',version:4,status:'running'},
];
test('header groups saved results by real dataset and excludes unusable runs',()=>{
 const html=renderToStaticMarkup(<AssistantContextPicker datasets={datasets} runs={runs} run={runs[1]} planId="B1"
  workspaces={[{id:'APS-Test',linked:true},{id:'Other',linked:false}]} workspaceId="APS-Test" disabled={false} onWorkspace={()=>{}} onRun={()=>{}}/>);
 for(const text of ['工作区','数据集','日常生产 · V1','插单验证 · V2','尚无已保存排程','value="B1" selected','Other（未接通）'])assert.ok(html.includes(text),text);
 assert.doesNotMatch(html,/value="FAIL"|value="RUNNING"|对话编号|inputHash|resultHash/);
});
test('header locks both selectors during pending work and retains a current result missing from a stale catalog',()=>{
 const html=renderToStaticMarkup(<AssistantContextPicker datasets={datasets} runs={[]} run={runs[0]} planId="A1"
  workspaces={[{id:'APS-Test',linked:true}]} workspaceId="APS-Test" disabled={true} onWorkspace={()=>{}} onRun={()=>{}}/>);
 assert.equal((html.match(/<select[^>]*disabled/g)||[]).length,2);
 assert.match(html,/value="A1" selected/);
});
