import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {prepareAssistantContext} from '../server/workbook-assistant-context.mjs';
import {assistantInstruction,assistantPacket} from '../server/workbook-assistant-contract.mjs';

function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'aps-context-ref-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 return {dataDir:path.join(root,'apps/aps/server/data'),workspaceRoot:root,worker:{workspace:'APS-Test',returnWorkspace:'APS-Test'}};
}
function packet(count){
 const ids=Array.from({length:count},(_,i)=>'DE'+String(400001+i));
 return assistantPacket({mode:'plan',text:'199 条未排，请分析瓶颈和改善办法',workspaceId:'APS-Test',sessionId:'S1',targets:ids,allowMove:false,
  context:{dataset:'D1',version:2,runId:'R1',adjustmentScope:{unplannedDemandIds:ids,scheduledDemandIds:[]},document:'文档正文不应重复转发'},
  approved:{reply:{state:'replan',summary:'历史方案正文',executionPlan:{priorityDemandIds:ids,keepDeliveryDemandIds:[]}}},
  history:[{question:'历史问题正文',summary:'历史分析正文',targets:ids,recommendations:['历史建议正文']}]});
}
test('199 unmet demands and document/history data are read by reference, with constant-size forwarding for larger plans',t=>{
 const f=fixture(t),lengths=[];
 for(const count of [199,1999]){
  const p=packet(count),id=randomUUID(),doc=prepareAssistantContext({...f,requestId:id,packet:p});
  assert.equal(doc.reference.kind,'workspace-file');assert.equal(doc.attachment,undefined);
  assert.equal(doc.reference.workspaceId,'APS-Test');assert.equal(path.isAbsolute(doc.reference.path),false);
  const bytes=fs.readFileSync(path.join(f.workspaceRoot,doc.reference.path)),loaded=JSON.parse(bytes);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),doc.reference.sha256);
  assert.equal(loaded.requestId,id);assert.equal(loaded.targets.length,count);
  assert.equal(loaded.context.adjustmentScope.unplannedDemandIds.length,count);
  assert.equal(loaded.previous[0].summary,'历史分析正文');assert.equal(loaded.approved.reply.summary,'历史方案正文');
  const prompt=assistantInstruction({...p,text:p.question,contextRef:doc.reference});lengths.push(Buffer.byteLength(prompt));
  assert.match(prompt,/199 条未排，请分析瓶颈和改善办法/);
  assert.doesNotMatch(prompt,/DE400001|DE400199|历史问题正文|历史分析正文|历史方案正文|文档正文不应重复转发/);
  const envelope=JSON.parse(prompt.split('\n').at(-1));
  for(const field of ['context','previous','targets','approved'])assert.equal(Object.hasOwn(envelope,field),false);
  assert.equal(envelope.allowMove,false);assert.equal(envelope.contextRef.source.runId,'R1');
 }
 assert.ok(Math.abs(lengths[0]-lengths[1])<20,'more source records must not expand the forwarded message');
});
test('another workspace receives a scoped document attachment rather than an unreadable source-workspace path',t=>{
 const f=fixture(t),p=packet(199);
 const doc=prepareAssistantContext({...f,worker:{workspace:'APS-Dev',returnWorkspace:'APS-Test'},requestId:randomUUID(),packet:p});
 assert.equal(doc.reference.kind,'attachment');assert.equal(doc.reference.path,undefined);
 assert.equal(doc.reference.fileName,doc.attachment.name);assert.equal(doc.attachment.type,'application/json');
 assert.deepEqual(JSON.parse(doc.attachment.bytes).targets,p.targets);
 assert.equal(createHash('sha256').update(doc.attachment.bytes).digest('hex'),doc.reference.sha256);
 const prompt=assistantInstruction({...p,text:p.question,workspaceId:'APS-Dev',contextRef:doc.reference});
 assert.doesNotMatch(prompt,/DE400001|历史分析正文|server\/data/);
});
test('invalid paths cannot create files, retained request context cannot be replaced, and unmapped data uses attachments',t=>{
 const f=fixture(t),p=packet(1),requestId=randomUUID();
 assert.throws(()=>prepareAssistantContext({...f,requestId:'../../other',packet:p}),/编号无效/);
 const first=prepareAssistantContext({...f,requestId,packet:p});
 assert.deepEqual(prepareAssistantContext({...f,requestId,packet:p}).reference,first.reference);
 assert.throws(()=>prepareAssistantContext({...f,requestId,packet:{...p,question:'different'}}),/已变化/);
 assert.throws(()=>prepareAssistantContext({...f,requestId:randomUUID(),packet:{...p,context:{...p.context,large:'x'.repeat(2*1024*1024)}}}),/2 MB/);
 const unmapped=prepareAssistantContext({...f,workspaceRoot:path.join(f.workspaceRoot,'elsewhere'),requestId:randomUUID(),packet:p});
 assert.equal(unmapped.reference.kind,'attachment');assert.ok(unmapped.attachment);
});
