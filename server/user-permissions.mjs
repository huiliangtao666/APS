import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {Router} from 'express';
import {praetorActor,readPraetorIdentityConfig,requireHuman} from '@praetor/lite-app-server';
import {openStore,subjectKey} from './auth/store.mjs';
import {isTrustedWrite} from './write-request.mjs';

const problem=(status,code,message)=>Object.assign(Error(message),{status,code});
export function createWorkspaceDirectory({env=process.env,fetcher=fetch,dataDir}={}){
 let cache,expires=0;
 return async(refresh=false)=>{
  if(cache&&!refresh&&Date.now()<expires)return cache;
  const workspace=env.PRAETOR_WORKSPACE_ID||env.APS_DIALOG_RETURN_WORKSPACE_ID,token=env.APS_DIRECTORY_API_KEY||env.PRAETOR_TOKEN;
  try{
  if(!workspace||!token||!env.PRAETOR_API_URL)throw problem(503,'WORKSPACE_MEMBERS_UNAVAILABLE','工作区名单暂不可读取。');
  const url=new URL(env.PRAETOR_API_URL),prefix=(env.PRAETOR_BASE_PATH||'').replace(/^\/+|\/+$/g,'');
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)throw problem(503,'WORKSPACE_MEMBERS_UNAVAILABLE','工作区连接配置无效。');
  if(prefix&&!url.pathname.replace(/\/$/,'').endsWith('/'+prefix))url.pathname=url.pathname.replace(/\/$/,'')+'/'+prefix;
  const response=await fetcher(url.href.replace(/\/$/,'')+'/api/workspaces/'+encodeURIComponent(workspace)+'/members',
   {headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw problem(503,'WORKSPACE_MEMBERS_UNAVAILABLE','工作区名单暂不可读取。');
  const data=await response.json(),rows=[...(data.owners||[]),...(data.owner?[data.owner]:[]),...(data.members||[])],unique=new Map();
  for(const row of rows)if(typeof row.userId==='string'&&row.userId&&!['disabled','revoked'].includes(row.status))unique.set(row.userId,{userId:row.userId,name:row.name||row.userId});
  cache=[...unique.values()];expires=Date.now()+30000;return cache;
  }catch(error){
   if(!dataDir)throw error;
   let snapshot;try{snapshot=JSON.parse(fs.readFileSync(path.join(dataDir,'auth','workspace-members.json'),'utf8'));}catch{throw error;}
   if(snapshot.version!==1||snapshot.workspaceId!==workspace||snapshot.source!=='praetor.workspace-members'||!Array.isArray(snapshot.members)||!Number.isFinite(Date.parse(snapshot.syncedAt))||snapshot.members.some(row=>typeof row.userId!=='string'||!row.userId||row.userId.includes('#')))throw error;
   const rows=snapshot.members.map(row=>({userId:row.userId,name:row.name||row.userId}));
   rows.source='verified-snapshot';rows.syncedAt=snapshot.syncedAt;return rows;
  }
 };
}

export function createAccessPolicy({dataDir,members}){
 const file=path.join(dataDir,'auth','aps-permissions.json');
 const read=()=>{try{const state=JSON.parse(fs.readFileSync(file,'utf8'));if(state.version!==1||!state.roles||Array.isArray(state.roles)||Object.values(state.roles).some(role=>!['user','operator'].includes(role))||!Array.isArray(state.audit))throw Error('invalid permission store');return state;}catch(error){if(error.code==='ENOENT')return {version:1,revision:0,roles:{},audit:[]};throw problem(503,'PERMISSIONS_UNAVAILABLE','用户权限记录暂不可读。');}};
 function role(actor,state=read()){
  const member=members?.member(actor);
  if(member?.status!=='active')return 'user';
  // Only the explicitly initialized first business administrator is migrated.
  // Historical workspace-wide admin grants never become operations grants.
  return state.roles[actor]||((member.role==='admin'&&member.by==='init')?'operator':'user');
 }
 return {role,canOperate:actor=>members?.member(actor)?.status==='active'&&role(actor)==='operator',
  setRole(actor,target,nextRole,rosterKeys){
   if(!['user','operator'].includes(nextRole))throw problem(422,'PERMISSION_ROLE','请选择普通用户或运营用户。');
   fs.mkdirSync(path.dirname(file),{recursive:true});const lock=file+'.lock';
   try{fs.mkdirSync(lock);}catch(error){if(error.code==='EEXIST')throw problem(409,'PERMISSION_BUSY','正在保存其他权限调整，请刷新后重试。');throw error;}
   try{
    const state=read();if(role(actor,state)!=='operator'||members.member(actor)?.status!=='active')throw problem(403,'OPERATIONS_REQUIRED','仅运营用户可以分配权限。');
    if(!rosterKeys.includes(target))throw problem(422,'WORKSPACE_MEMBER_REQUIRED','只能为当前工作区用户分配权限。');
    if(nextRole==='user'&&role(target,state)==='operator'&&!rosterKeys.some(key=>key!==target&&role(key,state)==='operator'))throw problem(409,'LAST_OPERATOR','至少保留一位运营用户。');
    state.roles[target]=nextRole;state.revision++;state.audit.push({id:randomUUID(),at:new Date().toISOString(),actor,target,role:nextRole});
    const tmp=file+'.'+randomUUID()+'.tmp';try{fs.writeFileSync(tmp,JSON.stringify(state),{flag:'wx',mode:0o600});fs.renameSync(tmp,file);}finally{fs.rmSync(tmp,{force:true});}
    return {role:nextRole,revision:state.revision};
   }finally{fs.rmdirSync(lock);}
  }};
}

export function createUserPermissions({dataDir,env=process.env,directory=createWorkspaceDirectory({env,dataDir}),members,authorize}={}){
 const config=readPraetorIdentityConfig(env),store=members||(config?openStore(dataDir):null),policy=createAccessPolicy({dataDir,members:store});
 const identity=praetorActor({env}),issuer=config?.issuer||env.PRAETOR_APP_CONTEXT_ISSUER;
 const principal=authorize||((req,res,next)=>{
  if(!config||!store)return res.status(503).json({error:'MANAGED_IDENTITY_REQUIRED',message:'请从托管身份的 APS 入口登录。'});
  identity(req,res,()=>{(async()=>{
   const person=requireHuman(req),actor=subjectKey(person);let member=store.member(actor);
   if(!member){const roster=await directory();const row=roster.find(row=>row.userId===person.sub);if(row)member=store.ensureWorkspaceMember(actor,row.name);}
   if(member?.status!=='active')throw problem(403,'APP_MEMBERSHIP_REQUIRED','当前账号不是已授权的工作区成员。');
   const accessRole=policy.role(actor);req.apsAssistant={actor,name:person.sub,role:accessRole==='operator'?'admin':'planner',accessRole};next();
  })().catch(error=>res.status(error.status||403).json({error:error.code||'APP_IDENTITY',message:error.message}));});
 });
 const router=Router(),handle=fn=>async(req,res)=>{try{res.set('Cache-Control','private, no-store').json(await fn(req));}catch(error){res.status(error.status||503).json({error:error.code||'PERMISSIONS_UNAVAILABLE',message:error.message});}};
 router.use(principal);
 const capabilities=actor=>({role:policy.role(actor),canManagePermissions:!!policy.canOperate(actor),canApplyRules:!!policy.canOperate(actor),canModifyCode:!!policy.canOperate(actor),canPlan:true});
 router.get('/me',handle(req=>({userId:req.apsAssistant.actor.split('#').at(-1),...capabilities(req.apsAssistant.actor)})));
 async function roster(refresh){
  try{const list=await directory(refresh);return {rows:list.map(row=>({...row,key:issuer+'#'+row.userId})),source:list.source||'workspace',syncedAt:list.syncedAt,
   ...(list.source==='verified-snapshot'?{note:'当前使用已通过平台核实的工作区名单，最近同步于 '+list.syncedAt.slice(0,19).replace('T',' ')+'。可通过工作区助手同步更新。'}:{})};}
  catch(error){return {rows:(store?.listMembers()||[]).map(row=>({key:row.key,userId:row.key.split('#').at(-1),name:row.name||row.key.split('#').at(-1)})),source:'registered',note:'工作区名单暂不可读取，当前显示已登记的应用用户。'};}
 }
 router.get('/members',handle(async req=>{const result=await roster(true);return {...result,workspaceId:env.PRAETOR_WORKSPACE_ID||env.APS_DIALOG_RETURN_WORKSPACE_ID,...capabilities(req.apsAssistant.actor),items:result.rows.map(row=>({...row,role:policy.role(row.key)})),rows:undefined};}));
 router.post('/members/role',handle(async req=>{
  if(!isTrustedWrite(req))throw problem(403,'csrf','请求来源校验失败。');
  if(!policy.canOperate(req.apsAssistant.actor))throw problem(403,'OPERATIONS_REQUIRED','仅运营用户可以分配权限。');
  if(!['user','operator'].includes(req.body?.role))throw problem(422,'PERMISSION_ROLE','请选择普通用户或运营用户。');
  const result=await roster(true);if(!['workspace','verified-snapshot'].includes(result.source))throw problem(503,'WORKSPACE_MEMBERS_UNAVAILABLE','请在工作区名单恢复后分配权限。');
  const target=result.rows.find(row=>row.userId===req.body?.userId);if(!target)throw problem(422,'WORKSPACE_MEMBER_REQUIRED','未找到当前工作区用户。');
  if(!store.member(target.key))store.ensureWorkspaceMember(target.key,target.name);
  return policy.setRole(req.apsAssistant.actor,target.key,req.body.role,result.rows.map(row=>row.key));
 }));
 return {router,principal,...policy,capabilities};
}
