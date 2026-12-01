import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';

const problem=(code,message,status=500)=>Object.assign(Error(message),{code,message,status});

export function assistantWorkspaceFile({workspaceRoot='/workspace',worker,file}){
 if(worker.workspace!==worker.returnWorkspace)return null;
 let actual,root;
 try{actual=fs.realpathSync(file);root=fs.realpathSync(workspaceRoot);if(!fs.statSync(actual).isFile())return null;}catch{return null;}
 const relative=path.relative(root,actual);
 if(!relative||path.isAbsolute(relative)||relative==='..'||relative.startsWith('..'+path.sep))return null;
 return {kind:'workspace-file',workspaceId:worker.workspace,path:relative.split(path.sep).join('/')};
}

// This is request-scoped business context, never credentials or a new data authority.
// Local workers read it through their own workspace; remote workers receive the
// same scoped document through the existing Open Agent multipart attachment API.
export function prepareAssistantContext({dataDir,workspaceRoot='/workspace',worker,requestId,packet}){
 if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(requestId))throw problem('ASSISTANT_CONTEXT_INVALID','请求资料编号无效。',422);
 const bytes=Buffer.from(JSON.stringify({...packet,schemaVersion:1,requestId}));
 if(bytes.length>2*1024*1024)throw problem('ASSISTANT_CONTEXT_TOO_LARGE','本次引用资料超过 2 MB，请缩小分析范围。',413);
 const sha256=createHash('sha256').update(bytes).digest('hex');
 const dir=path.resolve(dataDir,'aps-assistant','request-context'),file=path.join(dir,requestId+'.json');
 fs.mkdirSync(dir,{recursive:true,mode:0o700});
 try{fs.writeFileSync(file,bytes,{flag:'wx',mode:0o600});}
 catch(error){
  if(error.code!=='EEXIST')throw error;
  if(createHash('sha256').update(fs.readFileSync(file)).digest('hex')!==sha256)
   throw problem('ASSISTANT_CONTEXT_CHANGED','请求资料已变化，请重新提交新请求。',409);
 }
 const local=assistantWorkspaceFile({workspaceRoot,worker,file});
 const source={datasetId:packet.context.dataset,version:packet.context.version,runId:packet.context.runId};
 const common={format:'json',schemaVersion:1,requestId,bytes:bytes.length,sha256,source};
 if(local)return {reference:{...common,...local}};
 const name='aps-request-context-'+requestId+'.json';
 return {reference:{...common,kind:'attachment',fileName:name},attachment:{name,type:'application/json',bytes}};
}
