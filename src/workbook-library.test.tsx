import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {WorkbookImportCards} from './WorkbookImportCards';
import {WorkbookLibrary,workbookLibraryTime} from './WorkbookLibrary';
import {InputData} from './InputData';

test('library shows source and schedule columns with versions, statuses and read-only access',()=>{
 const library={latestVersion:15,groups:[{key:'A',name:'第一批.xlsx',fileHash:'A',versions:[{version:4,parameterRevision:0}],runs:[{id:'SYN-r4',version:4,status:'completed'}]},{key:'B',name:'第二批.xlsx',fileHash:'B',versions:[{version:10,parameterRevision:0},{version:14,parameterRevision:2}],runs:[{id:'SYN-r10',version:10,status:'failed'},{id:'SYN-r14',version:14,status:'partial'}]},{key:'C',name:'第三批.xlsx',fileHash:'C',versions:[{version:15,parameterRevision:0}],runs:[]}]};
 const html=renderToStaticMarkup(<WorkbookLibrary library={library} selectedVersion={14} canWrite={false} canExport busy={false} onSelect={()=>{}} onRun={()=>{}} onMaintain={()=>{}} sourceUrl={v=>'source?version='+v}/>);
 for(const text of ['数据集</th>','排程结果</th>','第一批.xlsx','第二批.xlsx','第三批.xlsx','运行失败','部分未排','source?version=14','尚无排程结果'])assert.ok(html.includes(text),text);
 assert.equal((html.match(/查看 \/ 维护<\/button>/g)||[]).length,3);
 assert.match(html,/<button disabled="" aria-label="维护数据 v14">维护数据<\/button>/);
 assert.match(html,/<input[^>]*checked=""/);
});
test('workbench no longer exposes simulator navigation',()=>{
 const html=renderToStaticMarkup(<InputData api={async()=>[]} canWrite canExport reason="SYN"/>);
 assert.ok(!html.includes('每日数据模拟器'));assert.ok(html.includes('>排程结果</button>'));
});

test('source rows default to original versions and keep explicitly chosen working copies available',()=>{
 const library={latestVersion:16,groups:[{key:'A',name:'第一批.xlsx',fileHash:'A',versions:[{version:4,parameterRevision:0},{version:16,parameterRevision:0,originVersion:4}],runs:[]},{key:'B',name:'第三批.xlsx',fileHash:'B',versions:[{version:15,parameterRevision:0}],runs:[]}]};
 const props={library,canWrite:true,canExport:true,busy:false,onSelect(){},onRun(){},onMaintain(){},sourceUrl:(v:number)=>'source?version='+v};
 const html=renderToStaticMarkup(<WorkbookLibrary {...props}/>);
 assert.match(html,/<option value="4" selected="">v4<\/option>/);assert.match(html,/<option value="16">v16 · 工作副本，源自 v4<\/option>/);assert.ok(html.includes('source?version=4'));assert.ok(!html.includes(' · 当前'));
 const chosen=renderToStaticMarkup(<WorkbookLibrary {...props} selectedVersion={16}/>);assert.match(chosen,/<option value="16" selected="">v16 · 工作副本，源自 v4/);assert.ok(chosen.includes('source?version=16'));
});


test('import cards expose named download buttons and no parameter mode or online-overlay selectors',()=>{
 const html=renderToStaticMarkup(<WorkbookImportCards cardMemory={{current:{parameter:{mode:'candidate',overlayResolution:'keep'}}}} previewMemory={{current:{}}} download={async()=>{}} onMaintenance={()=>{}} api={async()=>({})} sets={[{id:'SYN',version:4}]} datasetId="SYN" version={4} canWrite canExport reason="SYN" onCommitted={async()=>{}} onBusy={()=>{}}/>);
 for(const text of ['数据模版下载','参数模版下载'])assert.match(html,new RegExp('<button[^>]*>'+text+'</button>'));
 for(const text of ['参数文件用途','重导P与在线修改','参数采用说明','<select'])assert.ok(!html.includes(text));
});
test('saved run deletion is presented separately from dataset maintenance and respects readonly/active states',()=>{
 const library={latestVersion:4,groups:[{key:'A',name:'SYN.xlsx',fileHash:'A',versions:[{version:4,parameterRevision:0}],runs:[{id:'DONE',version:4,status:'completed',createdAt:'2026-11-10T07:00:00Z'},{id:'LIVE',version:4,status:'running',createdAt:'2026-11-10T07:10:00Z'}]}]};
 const props={library,canWrite:true,canExport:false,busy:false,onSelect(){},onRun(){},onMaintain(){},onDelete:async()=>{},sourceUrl:()=>''};
 const html=renderToStaticMarkup(<WorkbookLibrary {...props}/>);assert.ok(html.includes('删除排程 V4 DONE'));assert.match(html,/<button class="workbook-delete" disabled="" aria-label="删除排程 V4 LIVE"/);assert.ok(!html.includes('删除数据集'));
 const readonly=renderToStaticMarkup(<WorkbookLibrary {...props} canWrite={false}/>);assert.match(readonly,/<button class="workbook-delete" disabled="" aria-label="删除排程 V4 DONE"/);
 assert.equal(workbookLibraryTime('2026-11-10T07:00:00Z'),'2026-11-10 15:00');
 assert.equal(workbookLibraryTime('2026-11-10T07:00:52Z',true),'2026-11-10 15:00:52');
});
