import fs from 'node:fs';
import path from 'node:path';
import {Router} from 'express';
import {praetorActor,readPraetorIdentityConfig,requireHuman} from '@praetor/lite-app-server';
import {openStore,subjectKey} from './auth/store.mjs';
import {isTrustedWrite} from './write-request.mjs';
import {createCollaborationState,collaborationError,collaborationRoles} from './collaboration-state.mjs';
import {createCollaborationGitHub} from './collaboration-github.mjs';

export function createPlatformTaskReader(env=process.env,fetcher=fetch){
 const workspace=env.PRAETOR_WORKSPACE_ID,token=env.PRAETOR_TOKEN;
 let origin;
 try{const url=new URL(env.PRAETOR_API_URL);if(['http:','https:'].includes(url.protocol)&&!url.username&&!url.password&&!url.search&&!url.hash){const prefix=(env.PRAETOR_BASE_PATH||'').replace(/^\/+|\/+$/g,'');if(prefix&&!url.pathname.replace(/\/$/,'').endsWith('/'+prefix))url.pathname=url.pathname.replace(/\/$/,'')+'/'+prefix;origin=url.href.replace(/\/$/,'');}}catch{}
 return {
  available:Boolean(workspace&&token&&origin),
  async read(id){
   if(!workspace||!token||!origin)throw collaborationError('TASK_READER_UNAVAILABLE','当前应用尚无平台任务查询连接；请保留原任务编号。',503);
   if(!/^dlv_[a-f\d-]{36}$/i.test(id))throw collaborationError('DELIVERY_ID','平台投递编号无效。');
   let response;try{response=await fetcher(origin+'/api/workspaces/'+encodeURIComponent(workspace)+'/agent-tasks/'+encodeURIComponent(id),{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(8000)});}catch{throw collaborationError('TASK_QUERY_UNAVAILABLE','平台任务查询暂不可用；不会重新派发。',502);}
   if(!response.ok)throw collaborationError('TASK_QUERY_'+response.status,'平台未允许读取此任务；请核对原任务编号。',502);
   const delivery=await response.json();
   if(delivery.id!==id||delivery.sourceWorkspaceId!==workspace)throw collaborationError('TASK_IDENTITY','平台任务来源与当前应用不一致。',409);
   return delivery;
  },
 };
}

export function createCollaborationWorkflows({dataDir,env=process.env,authorize,state=createCollaborationState(dataDir),github=createCollaborationGitHub({env}),platform=createPlatformTaskReader(env),permissions}={}){
 const router=Router(),members=!authorize&&readPraetorIdentityConfig(env)?openStore(dataDir):null,identity=praetorActor({env});
 // Same managed identity and local issue visibility as the original issue router.
 // This adapter never changes memberships or the original issue records.
 const principal=permissions?((req,res,next)=>permissions.principal(req,res,()=>{const user=req.apsAssistant;req.collaborationActor={key:user.actor,name:user.name,member:true,admin:!!permissions.canOperate(user.actor)};next();})):authorize||((req,res,next)=>{
  if(!members)return res.status(503).json({error:'COLLABORATION_IDENTITY_REQUIRED',message:'请从应用的已配置账号入口打开协作功能。'});
  identity(req,res,()=>{try{const signed=requireHuman(req),key=subjectKey(signed),member=members.member(key);req.collaborationActor={key,name:signed.displayName||signed.sub,member:member?.status==='active',admin:member?.status==='active'&&member.role==='admin'};next();}catch(e){res.status(e.status||403).json({error:'COLLABORATION_ACTOR',message:'当前应用无法识别协作用户。'});}});
 });
 router.get('/workflow-capabilities',...(permissions?[permissions.principal]:[]),(req,res)=>res.json({github:github.capabilities(),builder:{transport:'app-bridge',roles:collaborationRoles,platformRead:platform.available,workspaceAgentRead:true,canModifyCode:permissions?!!permissions.canOperate(req.apsAssistant.actor):true}}));
 router.use(principal);
 const handler=fn=>async(req,res)=>{try{if(req.method==='POST'&&!isTrustedWrite(req))throw collaborationError('COLLABORATION_REQUEST','请从 APS 页面提交操作。',403);res.json(await fn(req));}catch(e){res.status(e.status||500).json({error:e.code||'COLLABORATION_FAILED',message:e.status?e.message:'暂时无法保存或读取协作记录。'});}};
 function localIssue(id,actor){
  if(!/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id))throw collaborationError('ISSUE_NOT_FOUND','未找到此本地问题。',404);
  let issue;try{issue=JSON.parse(fs.readFileSync(path.join(dataDir,'issues',id,'record.json'),'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
  if(!issue||!actor.member&&issue.owner!==actor.key)throw collaborationError('ISSUE_NOT_FOUND','未找到此本地问题。',404);
  return issue;
 }
 router.get('/issues/:id/github',handler(req=>{
  const actor=req.collaborationActor,issue=localIssue(req.params.id,actor),capability=github.capabilities();
  const canEdit=actor.admin||issue.owner===actor.key;
  return {link:state.link(req.params.id)||null,localRevision:issue.revision,...capability,canEdit,canCreate:canEdit&&capability.canCreate};
 }));
 router.post('/issues/:id/github',handler(async req=>{
  const actor=req.collaborationActor,issue=localIssue(req.params.id,actor),previous=state.link(issue.id);
  if(!actor.admin&&issue.owner!==actor.key)throw collaborationError('ISSUE_READ_ONLY','仅提报人或管理员可维护关联。',403);
  if(req.body.action==='link'){
   if(previous?.submission==='sending'||previous?.submission==='uncertain')throw collaborationError('GITHUB_PENDING','原提报回执尚未核清；不能覆盖关联。',409);
   const remote=await github.get(req.body.number);
   return state.saveLink(issue.id,{localId:issue.id,remote,submission:'linked',at:new Date().toISOString()});
  }
  if(req.body.action==='refresh'){
   if(!previous?.remote)throw collaborationError('GITHUB_LINK_REQUIRED','请先关联真实 GitHub Issue。');
   const remote=await github.get(previous.remote.number,previous.remote.repository);
   if(remote.id!==previous.remote.id)throw collaborationError('GITHUB_IDENTITY','原 GitHub 稳定 ID 发生变化，关联未覆盖。',409);
   return state.saveLink(issue.id,{...previous,remote,at:new Date().toISOString()});
  }
  if(req.body.action==='recover'){
   if(!previous||previous.remote)throw collaborationError('GITHUB_RECOVERY','此问题没有待核对的原提报。',409);
   const remote=await github.recover(req.body.number,issue.id);
   return state.saveLink(issue.id,{localId:issue.id,remote,submission:'recovered',at:new Date().toISOString()});
  }
  if(req.body.action==='submit'){
   if(previous?.remote)return previous;
   if(previous)throw collaborationError('GITHUB_PENDING','原提报可能已送达，请先核对；不会重复创建。',409);
   if(!github.capabilities().canCreate)throw collaborationError('GITHUB_SANDBOX_REQUIRED','未配置可写 GitHub 沙箱；生产问题库保持只读。',503);
   if(req.body.confirmed!==true||req.body.revision!==issue.revision)throw collaborationError('GITHUB_CONFIRMATION','请核对当前问题版本后明确确认沙箱提报。',409);
   state.saveLink(issue.id,{localId:issue.id,submission:'sending',at:new Date().toISOString()});
   try{
    const remote=await github.create({title:issue.number+' '+issue.description.slice(0,100),body:issue.description+'\n\n验证说明：'+issue.verification,localId:issue.id});
    return state.saveLink(issue.id,{localId:issue.id,remote,submission:'submitted',at:new Date().toISOString()});
   }catch(e){state.saveLink(issue.id,{localId:issue.id,submission:'uncertain',code:e.code,at:new Date().toISOString()});throw e;}
  }
  throw collaborationError('GITHUB_ACTION','请选择关联、刷新或确认沙箱提报。');
 }));
 function applyEvidence(task,delivery,source){
  if(delivery.targetWorkspaceId!=='APS-PM'||env.PRAETOR_WORKSPACE_ID&&delivery.sourceWorkspaceId!==env.PRAETOR_WORKSPACE_ID||!String(delivery.body||'').includes('[APS-COLLABORATION:'+task.id+']'))throw collaborationError('TASK_CORRELATION','此平台任务不属于当前协作请求。',409);
  let result=state.recordDelivery(task.id,task.actor,delivery,source);
  if(delivery.status==='completed'&&typeof delivery.result==='string'){
   let packet;try{const blocks=[...delivery.result.matchAll(/```json\s*([\s\S]*?)```/g)];packet=JSON.parse(blocks.at(-1)?.[1]||delivery.result);}catch{}
   if(packet?.schema==='aps-collaboration-result-v1'&&packet.taskId===task.id&&Array.isArray(packet.deliveries)){
    for(const child of packet.deliveries){
     if(child.sourceWorkspaceId==='APS-PM'&&child.id!==delivery.id&&task.roles.includes(child.targetWorkspaceId))result=state.recordDelivery(task.id,task.actor,child,source==='platform_read'?'platform_parent_result':'workspace_agent_parent_result');
    }
   }
  }
  return result;
 }
 async function sync(task,deliveryId){return applyEvidence(task,await platform.read(deliveryId),'platform_read');}
 router.get('/tasks',handler(req=>({tasks:state.tasks(req.collaborationActor.key)})));
 router.use('/tasks',(req,res,next)=>{if(permissions&&req.method!=='GET'&&!permissions.canOperate(req.collaborationActor.key))return res.status(403).json({error:'OPERATIONS_REQUIRED',message:'普通用户可以提出需求；修改规则或代码需由运营用户审核处理。'});next();});
 router.post('/tasks',handler(req=>state.createTask(req.body,req.collaborationActor.key)));
 router.post('/tasks/:id/handoff',handler(req=>state.handoff(req.params.id,req.collaborationActor.key)));
 router.get('/tasks/:id',handler(async req=>{
  const task=state.task(req.params.id,req.collaborationActor.key),root=task.deliveries.find(d=>d.targetWorkspaceId==='APS-PM');
  return root&&platform.available?sync(task,root.id):task;
 }));
 router.post('/tasks/:id/receipt',handler(req=>sync(state.task(req.params.id,req.collaborationActor.key),req.body.deliveryId)));
 router.post('/tasks/:id/agent-evidence',handler(req=>{
  const task=state.task(req.params.id,req.collaborationActor.key);
  if(req.body.schema!=='aps-workspace-task-evidence-v1'||!req.body.delivery||typeof req.body.delivery!=='object')throw collaborationError('TASK_EVIDENCE','缺少原工作区查询回执。');
  return applyEvidence(task,req.body.delivery,'workspace_agent_read');
 }));
 return router;
}
