import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {createHmac,randomUUID} from 'node:crypto';
import {tmpdir} from 'node:os';
import path from 'node:path';
import net from 'node:net';

for(const entry of ['server/index.mjs',process.env.APS_ASSISTANT_TEST_BUNDLE||'dist/server.mjs'])test(entry+' serves configuration and authenticates original callback bytes',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'aps-assistant-route-'));
 const dataDir=path.join(dir,'data');
 const assistantDir=path.join(dataDir,'aps-assistant');
 const callbackKey='fixture-callback-key',id=randomUUID(),delivery='fixture-delivery';
 const jobFile=path.join(assistantDir,id+'.json');
 await mkdir(assistantDir,{recursive:true});
 await writeFile(path.join(assistantDir,'callback-key'),callbackKey);
 await writeFile(jobFile,JSON.stringify({id,actor:'fixture',identity:{fingerprint:'fixture-run'},mode:'consult',status:'waiting'}));
 const probe=net.createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');
 const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
 const child=spawn(process.execPath,[entry],{env:{...process.env,NODE_ENV:'production',API_PORT:String(port),COMPANION_APP_ID:'SYN-ASSISTANT',
  PRAETOR_APP_MODE:'prod',PRAETOR_APP_DEPLOYMENT_GENERATION:'333',PRAETOR_APP_INSTANCE_ID:'lai_SYN',PRAETOR_APP_DATA_DIR:dataDir,PRAETOR_APP_UPLOADS_DIR:path.join(dir,'uploads'),
  PRAETOR_APP_CONTEXT_ISSUER:'fixture-issuer',PRAETOR_APP_CONTEXT_KEYS:JSON.stringify([{kid:'fixture',publicKey:'fixture'}]),
  PRAETOR_API_URL:'https://example.test',APS_DIALOG_WORKSPACE_ID:'APS-Test2',APS_DIALOG_RETURN_WORKSPACE_ID:'APS-Test2',APS_DIALOG_API_KEY:'fixture-worker-key'},stdio:['ignore','pipe','pipe']});
 const exited=once(child,'exit');
 t.after(async()=>{
  if(child.exitCode===null){child.kill('SIGTERM');await exited;}
  await rm(dir,{recursive:true,force:true});
 });
 await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('isolated server startup timeout')),15000);
  child.stdout.on('data',data=>{if(String(data).includes('api listening')){clearTimeout(timer);resolve();}});
  child.once('error',error=>{clearTimeout(timer);reject(error);});
  child.once('exit',code=>{clearTimeout(timer);reject(Error('isolated server exited '+code));});
 });
 const origin='http://127.0.0.1:'+port;
 const response=await fetch(origin+'/api/assistant');
 assert.equal(response.status,200);
 const config=await response.json();assert.equal(config.appId,'SYN-ASSISTANT');assert.equal(config.mode,'prod');assert.equal(config.diagnostics.deploymentGeneration,333);assert.equal(config.diagnostics.appInstanceId,'lai_SYN');assert.equal(config.diagnostics.version,'AD-20261110-5');assert.ok(Number.isFinite(Date.parse(config.diagnostics.serverTime)));
 const unknown=await fetch(origin+'/api/unknown-assistant-route');
 assert.equal(unknown.status,404);assert.deepEqual(await unknown.json(),{error:'unsupported_action'});
 const answer={state:'answer',summary:'本次采用分钟级基础排程。',findings:['已核对冻结参数。'],recommendations:[]};
 const raw=JSON.stringify({correlationId:id,returnTo:{workspaceId:'APS-Test2'},text:'正在核对冻结排程。'+JSON.stringify(answer,null,2)},null,2)+'\n';
 const signature=createHmac('sha256',callbackKey).update(delivery+'.').update(raw).digest('hex');
 const callback=body=>fetch(origin+'/praetor/agent-result',{method:'POST',body,headers:{'Content-Type':'application/json',
  'X-Praetor-Delivery':delivery,'X-Praetor-Event':'run.completed','X-Praetor-Signature':'sha256='+signature}});
 assert.equal((await callback(raw.trim())).status,401);
 assert.equal(JSON.parse(await readFile(jobFile,'utf8')).status,'waiting');
 assert.equal((await callback(raw)).status,204);
 const job=JSON.parse(await readFile(jobFile,'utf8'));
 assert.equal(job.status,'completed');
 assert.equal(job.receipt,delivery);
 assert.deepEqual(job.reply,answer);
});
