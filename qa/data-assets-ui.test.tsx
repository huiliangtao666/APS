import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderToStaticMarkup} from 'react-dom/server';
import {AssetDirectory,AssetOverview} from '../src/DataAssetsLibrary';
import {assetNavigation,initialAssetHistory} from '../src/data-asset-navigation';
import {createDataAssetCatalog} from '../server/collaboration-data-assets.mjs';

test('back and forward restore the filtered page and scroll across details, sources and related definitions',()=>{
 let state=assetNavigation(initialAssetHistory,{type:'filter',patch:{q:'客户 等级',scope:'v7',page:4}});
 state=assetNavigation(state,{type:'open',target:{view:'detail',id:'customer'},scrollTop:720});
 state=assetNavigation(state,{type:'open',target:{view:'source',link:{label:'来源',url:'https://github.com/huiliangtao666/APS/blob/main/README.md'}},scrollTop:300});
 state=assetNavigation(state,{type:'back',scrollTop:20});
 assert.deepEqual(state.entries[state.index].target,{view:'detail',id:'customer'});
 assert.equal(state.entries[state.index].scrollTop,300);
 state=assetNavigation(state,{type:'forward',scrollTop:300});
 assert.equal(state.entries[state.index].target.view,'source');
 state=assetNavigation(state,{type:'list',scrollTop:20});
 assert.equal(state.entries[state.index].filters.page,4);
 assert.equal(state.entries[state.index].filters.q,'客户 等级');
 assert.equal(state.entries[state.index].scrollTop,720);
 state=assetNavigation(state,{type:'category',category:'entity',scrollTop:720});
 assert.equal(state.index,state.entries.length-1,'new browsing clears obsolete forward entries');
 assert.equal(state.entries[state.index].target.view,'list');
 assert.equal(state.entries[state.index].filters.page,1);
 assert.equal(state.entries[state.index].filters.category,'entity');
});

test('query changes replace the current list state and reset restores the full asset view',()=>{
 let state=assetNavigation(initialAssetHistory,{type:'filter',patch:{kind:'概念建议',status:'概念建议',page:7}});
 state=assetNavigation(state,{type:'category',category:'table',scrollTop:50});
 assert.equal(state.entries[state.index].filters.kind,'');assert.equal(state.entries[state.index].filters.status,'');
 state=assetNavigation(state,{type:'reset'});
 assert.deepEqual(state.entries[state.index].filters,initialAssetHistory.entries[0].filters);
 state=assetNavigation(state,{type:'forward',scrollTop:0});assert.equal(state.index,state.entries.length-1);
});

test('actual asset summaries and accurate totals render in the main directory without mutating or submitting work',()=>{
 const catalog=createDataAssetCatalog({graphText:readFileSync('public/knowledge/aps-ontology-v7.html.txt','utf8'),schemaText:readFileSync('server/workbook-schema.json','utf8')});
 const data=catalog.list({category:'field',scope:'current',q:'物料编号',limit:50});
 const html=renderToStaticMarkup(<><AssetOverview data={data}/><AssetDirectory data={data} filters={{...initialAssetHistory.entries[0].filters,category:'field',scope:'current',q:'物料编号'}} onFilter={()=>assert.fail('render cannot filter')} onChoose={()=>assert.fail('render cannot navigate')}/></>);
 for(const expected of ['6,266','1,278','105','资产名称与简要说明','物料编号','当前应用结构','属于','清除查询条件','跳转页码'])assert.ok(html.includes(expected),expected);
 assert.ok(!html.includes('target="_blank"'));
 assert.ok(!html.includes('<iframe'));
});
