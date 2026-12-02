import test from 'node:test';
import assert from 'node:assert/strict';
import {createKnowledge} from '../server/collaboration-knowledge.mjs';
import {readerTarget} from '../server/collaboration-reader.mjs';
const root='https://github.com/huiliangtao666/APS',sha='a'.repeat(40),calls=[];
const path='docs/requirements/baselines/V2/requirements-design.md';
const text='# APS 需求设计说明 V2\n\n'+('业务规则说明。\n'.repeat(14000));
const file={type:'file',path,name:'requirements-design.md',size:Buffer.byteLength(text),encoding:'base64',content:Buffer.from(text).toString('base64')};
const routes={
 ['/repos/huiliangtao666/APS/commits/main']:{sha},['/repos/huiliangtao666/APS/commits/'+sha]:{sha,commit:{message:'改善文档阅读'},files:[{filename:path,status:'modified'}]},
 ['/repos/huiliangtao666/APS/contents/'+path+'?ref='+sha]:file,
 ['/repos/huiliangtao666/APS/contents/docs/requirements/baselines/V2?ref='+sha]:[file],
 '/repos/huiliangtao666/APS/issues/172':{number:172,title:'开发任务原说明',body:'## 实施说明\n\n[设计文件](../blob/main/'+path+')',comments:1,state:'open'},
 '/repos/huiliangtao666/APS/issues/172/comments?per_page=50&page=1':[{id:1,created_at:'2026-12-02T01:00:00Z',body:'已完成需求核对。'}],
};
const knowledge=createKnowledge({token:'not-in-responses',fetcher:async(url,options)=>{calls.push(url);assert.equal(options.method,'GET');assert.equal(options.redirect,'error');return Response.json(routes[new URL(url).pathname+new URL(url).search]||{message:'missing'},{status:routes[new URL(url).pathname+new URL(url).search]?200:404});}});
test('real-size V2 documents render in full with pinned links; directories retain that version',async()=>{
 assert.ok(file.size>185000&&file.size<1048576);
 const doc=await knowledge.read(root+'/blob/main/'+path);assert.equal(doc.text,text);assert.equal(doc.format,'markdown');assert.equal(doc.ref,sha);assert.ok(doc.url.includes(sha));
 const directory=await knowledge.read(root+'/tree/'+sha+'/docs/requirements/baselines/V2');assert.equal(directory.items.length,1);assert.equal(directory.items[0].url,doc.url);
});
test('task/issue and pull request links show their original body and comments through read-only requests',async()=>{
 const issue=await knowledge.read(root+'/issues/172');assert.equal(issue.title,'开发任务原说明');assert.match(issue.text,/实施说明/);assert.equal(issue.comments[0].text,'已完成需求核对。');
 const pull=await knowledge.read(root+'/pull/172');assert.equal(pull.title,issue.title);assert.ok(pull.url.endsWith('/pull/172'));
 const commit=await knowledge.read(root+'/commit/'+sha);assert.equal(commit.text,'改善文档阅读');assert.ok(commit.items[0].url.includes(sha));
 assert.ok(!JSON.stringify(issue).includes('not-in-responses'));
});
test('supplied links cannot access credentials, foreign repos, arbitrary hosts or unsafe paths',async()=>{
 for(const url of ['http://localhost:3000/secret','https://github.com.evil.test/huiliangtao666/APS/issues/1','https://user:pass@github.com/huiliangtao666/APS/issues/1','https://github.com/other/repo/issues/1',root+'/blob/main/.env',root+'/blob/main/docs/%2e%2e%2f.env',root+'/blob/main/docs/%5c.env',root+'/blob/feature/docs/a.md',root+'/issues/12/comments',root+'/blob/main/docs/%00a']){
  const count=calls.length;await assert.rejects(()=>knowledge.read(url));assert.equal(calls.length,count,url);
 }
 assert.deepEqual(readerTarget(root+'/blob/'+sha+'/'+path),{kind:'blob',ref:sha,path});
});
