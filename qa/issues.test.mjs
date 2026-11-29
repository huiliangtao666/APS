import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import express from 'express';
import {createIssueRouter} from '../server/issues.mjs';

const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2Z0AAAAASUVORK5CYII=';
const users={owner:{key:'owner-key',name:'提报人'},member:{key:'member-key',name:'内部成员',member:true},
 admin:{key:'admin-key',name:'管理员',member:true,admin:true},anonymous:{key:'other-key',name:'另一账号'}};

async function fixture(t){
 const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'aps-issue-qa-'));
 const app=express();
 app.use(express.json());
 const authorize=(req,res,next)=>{
  req.issueActor=users[req.get('x-qa-user')];
  return req.issueActor?next():res.sendStatus(401);
 };
 app.use('/issues',createIssueRouter({dataDir,authorize}));
 const http=app.listen(0,'127.0.0.1');
 await new Promise(resolve=>http.once('listening',resolve));
 t.after(async()=>{await new Promise(resolve=>http.close(resolve));fs.rmSync(dataDir,{recursive:true,force:true});});
 const api=(route='',{who='owner',body,headers={}}={})=>fetch('http://127.0.0.1:'+http.address().port+'/issues'+route,{
  ...(body?{method:'POST',body:JSON.stringify(body)}:{}),headers:{'x-qa-user':who,'Content-Type':'application/json',...headers}
 });
 const create={id:randomUUID(),reporter:'模拟用户',description:'需求交付的筛选问题',context:{page:'排程结果',datasetId:'DEMO',planLabel:'V3',businessDate:'2026-11-17'},images:[{type:'image/png',data:png}]};
 const read=async(...args)=>{const response=await api(...args);assert.ok(response.ok,await response.clone().text());return response.json();};
 return {api,read,create,route:'/'+create.id,dataDir};
}

test('report persists bounded screenshots, resists replay and limits viewer visibility',async t=>{
 const {api,read,create,route,dataDir}=await fixture(t);
 assert.equal((await api()).status,200);
 assert.equal((await api('',{who:'missing'})).status,401);
 assert.equal((await api('',{body:create,headers:{'sec-fetch-site':'cross-site'}})).status,403);
 assert.equal((await api('',{body:{...create,images:[{type:'image/png',data:'YQ=='}]}})).status,422);
 const response=await api('',{body:create});
 assert.equal(response.status,201);
 const report=await response.json();
 assert.match(report.number,/^APS-\d{8}-[\dA-F]{8}$/);
 assert.equal((await api('',{body:create})).status,200);
 assert.equal((await api('',{who:'admin',body:create})).status,409);
 assert.equal((await api('',{body:{...create,description:'修改原内容'}})).status,409);
 assert.equal(fs.readdirSync(path.join(dataDir,'issues')).length,1);
 assert.equal((await read('?q=需求交付&reporter=模拟&status=open',{who:'member'})).total,1);
 assert.equal((await read('',{who:'anonymous'})).total,0);
 assert.equal((await api(route,{who:'anonymous'})).status,404);
 assert.equal((await api(route+'/screenshots/screenshot-1.png',{who:'anonymous'})).status,404);
 const screenshot=await api(route+'/screenshots/screenshot-1.png',{who:'member'});
 assert.equal(screenshot.headers.get('content-type'),'image/png');
 assert.equal(screenshot.headers.get('x-content-type-options'),'nosniff');
 assert.equal(Buffer.from(await screenshot.arrayBuffer()).toString('base64'),png);
 const detail=await read(route,{who:'member'});
 assert.equal(detail.context.planLabel,'V3');
 assert.equal(detail.canEdit,false);
 assert.equal(detail.owner,undefined);
 assert.equal(detail.history[0].actor,'提报人');
});

test('one issue holds approved analysis, one scoped execution and manual closure',async t=>{
 const {api,read,create,route}=await fixture(t);
 await read('',{body:create});
 const analysis=randomUUID(),execution=randomUUID();
 const request={action:'request',mode:'analysis',revision:1,requestId:analysis,text:'请核对筛选'};
 const first=await read(route,{body:request});
 assert.equal(first.status,'progress');
 assert.equal(first.assistant.length,1);
 assert.equal((await read(route,{body:request})).assistant.length,1);
 const proposal={state:'proposal',summary:'分页后的筛选被重置',evidence:'复现两页',suggestion:'保留同一筛选项',verification:'切页后核对筛选项'};
 assert.equal((await api(route,{body:{action:'result',requestId:analysis,reply:proposal}})).status,409);
 assert.equal((await api(route,{who:'admin',body:{action:'begin',requestId:analysis}})).status,404);
 const later=await read(route,{body:{action:'begin',requestId:analysis}});
 assert.equal(later.assistant[0].status,'running');
 assert.equal((await api(route,{body:{action:'begin',requestId:analysis}})).status,409);
 const answer=await read(route,{body:{action:'result',requestId:analysis,reply:proposal}});
 assert.equal(answer.assistant[0].reply.suggestion,proposal.suggestion);
 const confirm={action:'request',mode:'execute',revision:1,requestId:execution,proposalId:analysis};
 assert.equal((await api(route,{body:confirm})).status,403);
 assert.equal((await api(route,{who:'admin',body:{...confirm,proposalId:randomUUID()}})).status,409);
 const authorized=await read(route,{who:'admin',body:confirm});
 assert.equal(authorized.assistant[1].proposalId,analysis);
 await read(route,{who:'admin',body:{action:'begin',requestId:execution}});
 assert.equal((await api(route,{body:{action:'edit',revision:1,description:create.description,verification:'',status:'closed'}})).status,409);
 assert.equal((await api(route,{who:'admin',body:{action:'cancel',requestId:execution}})).status,409);
 const applied={action:'result',requestId:execution,reply:{state:'applied',summary:'已修复',verification:'人工检查通过'}};
 const reviewed=await read(route,{who:'admin',body:applied});
 assert.equal(reviewed.status,'review');
 assert.equal((await read(route,{who:'admin',body:applied})).history.length,reviewed.history.length);
 assert.equal((await api(route,{who:'admin',body:{...confirm,requestId:randomUUID()}})).status,409);
 const closed=await read(route,{body:{action:'edit',revision:1,description:create.description,verification:'已核验',status:'closed'}});
 assert.equal(closed.status,'closed');
 assert.equal(closed.history.at(-1).actor,'提报人');
 assert.equal((await api(route,{body:{...request,revision:2,requestId:randomUUID()}})).status,409);
 assert.equal((await read('?status=closed')).total,1);
});

test('description revision invalidates old advice and preserves original text',async t=>{
 const {api,read,create,route}=await fixture(t);
 await read('',{body:create});
 const id=randomUUID();
 await read(route,{body:{action:'request',mode:'analysis',revision:1,requestId:id,text:'请分析'}});
 await read(route,{body:{action:'begin',requestId:id}});
 await read(route,{body:{action:'result',requestId:id,reply:{state:'proposal',summary:'建议更新',suggestion:'调整原过滤'}}});
 const next=await read(route,{body:{action:'edit',revision:1,description:'现在是另一个问题',verification:'',status:'progress'}});
 assert.equal(next.revision,2);
 assert.equal(next.history.find(event=>event.type==='description').before,create.description);
 const request={action:'request',mode:'execute',revision:2,requestId:randomUUID(),proposalId:id};
 assert.equal((await api(route,{who:'admin',body:request})).status,409);
});
