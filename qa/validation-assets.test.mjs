import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import express from 'express';
import {createValidationAssetsRouter} from '../server/collaboration-validation-assets.mjs';
import {validationManifest,extraValidationEntries,validationUat,validationPrototypes} from '../server/collaboration-validation-content.mjs';
import {ruleDetails} from '../server/rules-knowledge.mjs';
test('all historical prototypes and the 18 full UAT data groups are connected, without treating shell files as complete prototypes',()=>{
 assert.equal(validationPrototypes.length,12);assert.equal(validationUat.length,18);assert.equal(extraValidationEntries.length,34);
 const used=new Set(extraValidationEntries.flatMap(entry=>entry.assets.map(a=>a.id)));
 assert.deepEqual([...used].sort(),Object.keys(validationManifest.assets).sort());
 for(const entry of extraValidationEntries){
  assert.ok(entry.summary.length>15);assert.ok(entry.sections.some(s=>s.title==='应当核对什么'));
  for(const ref of entry.relatedRules||[])assert.equal(ruleDetails(ref.id).title,ref.title);
 }
 for(const entry of validationUat){
  const a=validationManifest.assets[entry.id];assert.equal(a.fullInputFiles,19);assert.equal(a.stageInputFiles,19);
  for(const suffix of ['业务操作与边界说明.txt','预期问题与业务验收断言.csv','场景完整输入与参考结果.json','候选安排_核对样例.csv','参考安排_一种可行方案.csv'])assert.ok(a.files.some(f=>f.name.endsWith(suffix)),entry.id+' '+suffix);
  assert.equal(a.files.filter(f=>f.name.endsWith('.svg')).length,3);
 }
 assert.ok(validationManifest.assets['query-r2'].bytes>3900000);
 assert.ok(validationManifest.assets['query-r3'].bytes>3900000);
 assert.ok(validationManifest.assets['equipment-minute'].bytes>1200000);
 assert.equal(validationManifest.assets['meat-v2'].files.length,2);
 assert.ok(validationManifest.assets['meat-v2'].files.every(f=>/^[a-f0-9]{64}$/.test(f.sha256)));
});
async function fixture(t,options={}){
 const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'aps-knowledge-assets-'));
 const archive=path.join(dataDir,options.separateArchive?'original-archive':'knowledge-assets');fs.mkdirSync(archive);
 const original=Buffer.from('<!doctype html><h1>原型完整样例</h1><script>document.body.dataset.example="yes"</script>');
 const sha=createHash('sha256').update(original).digest('hex');fs.writeFileSync(path.join(archive,sha),original);
 const asset={id:'demo',name:'原型.html',kind:'prototype',private:true,sha256:sha,bytes:original.length,source:{archive:'上传包.zip'},files:[]};
 const manifest={assets:{demo:asset,public:{...asset,id:'public',private:false}}};
 const app=express();app.use('/assets',createValidationAssetsRouter({dataDir,assetDir:archive,env:{},manifest,...options}));
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 t.after(async()=>{await new Promise(r=>server.close(r));fs.rmSync(dataDir,{recursive:true,force:true});});
 return {base:'http://127.0.0.1:'+server.address().port+'/assets',dataDir,archive,original,sha};
}
test('private originals never fall back to unsigned identity, even though public source examples remain readable',async t=>{
 const f=await fixture(t);
 for(const suffix of ['/demo','/demo/download']){
  const r=await fetch(f.base+suffix,{headers:{'x-praetor-user':'huiliang.tao','x-test-actor':'admin'}});assert.equal(r.status,503);assert.ok(!(await r.text()).includes('原型完整样例'));
 }
 assert.equal((await fetch(f.base+'/public')).status,200);
 assert.equal((await fetch(f.base+'/unknown')).status,404);
 assert.equal((await fetch(f.base+'/__proto__')).status,404);
});
test('authorized previews retain full bytes, download hashes and origin; corrupt originals are refused',async t=>{
 const f=await fixture(t,{authorize:(_req,_res,next)=>next()});
 const preview=await fetch(f.base+'/demo'),body=await preview.json();assert.equal(preview.status,200);assert.equal(body.html,f.original.toString());assert.equal(body.sha256,f.sha);assert.match(preview.headers.get('cache-control'),/private.*no-store/);
 const download=await fetch(f.base+'/demo/download');assert.equal(download.status,200);assert.deepEqual(Buffer.from(await download.arrayBuffer()),f.original);assert.match(download.headers.get('content-disposition'),/attachment/);
 fs.writeFileSync(path.join(f.archive,f.sha),Buffer.alloc(f.original.length,65));
 assert.equal((await fetch(f.base+'/demo')).status,503);assert.equal((await fetch(f.base+'/demo/download')).status,503);
});
test('changing the isolated business database cannot hide the existing original archive',async t=>{
 const f=await fixture(t,{separateArchive:true,authorize:(_req,_res,next)=>next()});
 assert.equal(fs.existsSync(path.join(f.dataDir,'knowledge-assets')),false);
 assert.equal((await fetch(f.base+'/public')).status,200);
 assert.equal((await fetch(f.base+'/demo')).status,200);
});
