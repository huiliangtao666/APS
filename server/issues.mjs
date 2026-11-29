import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {Router} from 'express';
import {praetorActor,readPraetorIdentityConfig,requireHuman} from '@praetor/lite-app-server';
import {openStore,subjectKey} from './auth/store.mjs';
import {isTrustedWrite} from './write-request.mjs';
import {readAssistantImages} from './workbook-assistant-images.mjs';

const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const date=/^\d{4}-\d\d-\d\d$/;
const states=new Set(['open','progress','review','closed']);
const effects={analysis:['answer','proposal','blocked'],execute:['applied','blocked']};
const problem=(status,message)=>Object.assign(Error(message),{status});
const now=()=>new Date().toISOString();
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

function field(value,max,required=false){
 if(typeof value!=='string'||value.trim().length>max||required&&!value.trim())throw problem(422,'请检查必填内容和文字长度。');
 return value.trim();
}
function reference(value={}){
 if(!value||typeof value!=='object'||Array.isArray(value))throw problem(422,'提报来源格式无效。');
 const result=Object.fromEntries(['page','datasetId','planLabel','runId'].map(key=>[key,field(value[key]??'',120)]));
 const businessDate=field(value.businessDate??'',10);
 if(businessDate&&!date.test(businessDate))throw problem(422,'业务日期格式无效。');
 return {...result,businessDate};
}

export function createIssueRouter({dataDir,authorize,env=process.env}){
 const dir=path.join(dataDir,'issues');
 fs.mkdirSync(dir,{recursive:true,mode:0o700});
 const router=Router();
 const members=!authorize&&readPraetorIdentityConfig(env)?openStore(dataDir):null;
 const identity=praetorActor({env});
 const principal=authorize||((req,res,next)=>{
  if(!members)return res.status(503).json({message:'问题跟踪需要 APS 应用的托管身份。'});
  return identity(req,res,()=>{
   try{
    const signed=requireHuman(req),key=subjectKey(signed),member=members.member(key);
    req.issueActor={key,name:signed.displayName||member?.name||signed.sub,member:member?.status==='active',
     admin:member?.status==='active'&&member.role==='admin'};
    next();
   }catch(error){res.status(error.status||403).json({message:'请使用 Praetor 账号登录后处理问题。'});}
  });
 });
 router.use((_req,res,next)=>{res.set('Cache-Control','private, no-store');next();},principal);
 const directory=id=>path.join(dir,id);
 const recordPath=id=>path.join(directory(id),'record.json');
 function read(id){
  if(typeof id!=='string'||!uuid.test(id))return;
  try{return JSON.parse(fs.readFileSync(recordPath(id),'utf8'));}
  catch(error){if(error.code!=='ENOENT')throw error;}
 }
 function save(issue){
  const temporary=path.join(directory(issue.id),randomUUID()+'.tmp');
  try{fs.writeFileSync(temporary,JSON.stringify(issue),{flag:'wx',mode:0o600});fs.renameSync(temporary,recordPath(issue.id));}
  finally{fs.rmSync(temporary,{force:true});}
 }
 const visible=(issue,actor)=>actor.member||issue.owner===actor.key;
 const editable=(issue,actor)=>actor.admin||issue.owner===actor.key;
 const summary=({id,number,description,reporter,createdAt,updatedAt,status,context})=>
  ({id,number,description:description.slice(0,240),reporter,createdAt,updatedAt,status,context});
 const detail=(issue,actor)=>{
  const {owner,submission,assistant,...publicFields}=issue;
  return {...publicFields,canEdit:editable(issue,actor),canExecute:actor.admin,
   assistant:assistant.map(({actorKey,requestDigest,...turn})=>({...turn,mine:actor.key===actorKey}))};
 };
 function addEvent(issue,type,actor,text,extra={}){
  const at=now();
  issue.updatedAt=at;
  issue.history.push({type,actor,at,text,...extra});
 }
 function get(req){
  const issue=read(req.params.id);
  if(!issue||!visible(issue,req.issueActor))throw problem(404,'未找到此问题。');
  return issue;
 }
 const api=fn=>(req,res,next)=>{
  try{
   if(req.method==='POST'&&!isTrustedWrite(req))throw problem(403,'请从 APS 工作台提交。');
   return fn(req,res);
  }catch(error){
   if(res.headersSent)return next(error);
   if(!error.status)console.error('Issue storage error:',error.code||error.name);
   return res.status(error.status||500).json({message:error.status?error.message:'暂时无法读取或保存问题，请重试。'});
  }
 };

 router.get('/viewer',api((req,res)=>res.json({name:req.issueActor.name})));
 router.get('/',api((req,res)=>{
  const q=field(req.query.q??'',120).toLocaleLowerCase(),reporter=field(req.query.reporter??'',100).toLocaleLowerCase();
  const status=req.query.status,from=req.query.from,to=req.query.to;
  if(status&&!states.has(status)||from&&!date.test(from)||to&&!date.test(to)||from&&to&&from>to)throw problem(422,'请核对筛选状态或日期范围。');
  const start=from?Date.parse(from+'T00:00:00+08:00'):-Infinity;
  const end=to?Date.parse(to+'T00:00:00+08:00')+86400000:Infinity;
  const matches=fs.readdirSync(dir).filter(id=>uuid.test(id)).map(read).filter(issue=>{
   if(!issue||!visible(issue,req.issueActor)||status&&issue.status!==status)return false;
   const created=Date.parse(issue.createdAt);
   return created>=start&&created<end&&issue.reporter.toLocaleLowerCase().includes(reporter)&&
    (issue.number+' '+issue.description).toLocaleLowerCase().includes(q);
  }).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)||b.id.localeCompare(a.id));
  const offset=Math.max(0,Math.min(Number.parseInt(req.query.offset,10)||0,matches.length));
  res.json({items:matches.slice(offset,offset+50).map(summary),total:matches.length,nextOffset:offset+50<matches.length?offset+50:null});
 }));
 router.post('/',api((req,res)=>{
  const {id}=req.body;
  if(typeof id!=='string'||!uuid.test(id))throw problem(422,'提报编号无效，请重新打开提报。');
  const actor=req.issueActor,description=field(req.body.description,6000,true),reporter=field(req.body.reporter,100,true);
  const context=reference(req.body.context),images=readAssistantImages(req.body.images);
  const submission=digest([description,reporter,context,images.map(image=>image.digest)]);
  const prior=read(id);
  if(prior){
   if(prior.owner!==actor.key||prior.submission!==submission)throw problem(409,'这次提报已保存，请查看问题清单。');
   return res.json(summary(prior));
  }
  const at=now(),calendar=new Date(Date.parse(at)+8*3600000).toISOString().slice(0,10).replaceAll('-','');
  const issue={id,number:'APS-'+calendar+'-'+id.slice(0,8).toUpperCase(),owner:actor.key,submission,reporter,description,
   verification:'',status:'open',revision:1,createdAt:at,updatedAt:at,context,images:images.map(({name,type})=>({name,type})),
   history:[{type:'reported',actor:actor.name,at,text:'提交问题。'}],assistant:[]};
  const temporary=fs.mkdtempSync(path.join(dir,'.pending-'));
  try{
   for(const image of images)fs.writeFileSync(path.join(temporary,image.name),image.bytes,{flag:'wx',mode:0o600});
   fs.writeFileSync(path.join(temporary,'record.json'),JSON.stringify(issue),{flag:'wx',mode:0o600});
   fs.renameSync(temporary,directory(id));
  }finally{fs.rmSync(temporary,{force:true,recursive:true});}
  res.status(201).json(summary(issue));
 }));
 router.get('/:id',api((req,res)=>res.json(detail(get(req),req.issueActor))));
 router.get('/:id/screenshots/:name',api((req,res)=>{
  const issue=get(req),image=issue.images.find(item=>item.name===req.params.name);
  if(!image)throw problem(404,'未找到截图。');
  res.set('X-Content-Type-Options','nosniff').type(image.type).sendFile(path.join(directory(issue.id),image.name));
 }));
 router.post('/:id',api((req,res)=>{
  const issue=get(req),actor=req.issueActor,{action,requestId,revision}=req.body;
  if(!editable(issue,actor))throw problem(403,'仅提报人或管理员可以更新此问题。');
  const active=issue.assistant.find(item=>item.status==='pending'||item.status==='running');
  const prior=issue.assistant.find(item=>item.id===requestId);
  if(action==='edit'){
   if(issue.revision!==revision)throw problem(409,'问题内容已变更，请刷新后再保存。');
   if(active)throw problem(409,'请在本轮 AI 任务回填后再修改问题。');
   if(issue.status==='closed')throw problem(409,'此问题已确认关闭。');
   const description=field(req.body.description,6000,true),verification=field(req.body.verification,4000);
   const {status}=req.body;
   if(!states.has(status))throw problem(422,'请选择问题状态。');
   if(issue.description===description&&issue.verification===verification&&issue.status===status)return res.json(detail(issue,actor));
   if(issue.description!==description){
    addEvent(issue,'description',actor.name,'修改问题描述。',{before:issue.description});
    issue.description=description;
   }
   if(issue.verification!==verification){
    addEvent(issue,'verification',actor.name,'更新验证方法。');
    issue.verification=verification;
   }
   if(issue.status!==status){
    addEvent(issue,'status',actor.name,'更新问题状态。',{status});
    issue.status=status;
   }
   issue.revision++;
   save(issue);
   return res.json(detail(issue,actor));
  }
  if(typeof requestId!=='string'||!uuid.test(requestId))throw problem(422,'AI 请求编号无效。');
  if(action==='request'){
   const {mode,proposalId}=req.body;
   if(!Object.hasOwn(effects,mode))throw problem(422,'请求类型无效。');
   if(mode==='execute'&&!actor.admin)throw problem(403,'当前账号没有执行问题修复的权限。');
   const text=field(req.body.text??'',2000,mode==='analysis');
   const requestDigest=digest([mode,proposalId,text,revision]);
   if(prior){
    if(prior.requestDigest!==requestDigest||prior.actorKey!==actor.key)throw problem(409,'此请求已被使用。');
    return res.json(detail(issue,actor));
   }
   if(issue.status==='closed'||active||issue.revision!==revision)throw problem(409,'问题已关闭、已变更或已有 AI 请求，请刷新。');
   if(mode==='execute'){
    const latest=issue.assistant.findLast(turn=>turn.mode==='analysis'&&turn.revision===revision&&turn.reply?.state==='proposal');
    if(!latest||latest.id!==proposalId||issue.assistant.some(turn=>turn.proposalId===proposalId&&turn.status!=='cancelled'))
     throw problem(409,'找不到可执行的最新建议，请重新分析。');
   }
   const turn={id:requestId,mode,text,proposalId,revision,requestDigest,actorKey:actor.key,actor:actor.name,status:'pending',createdAt:now()};
   issue.assistant.push(turn);
   if(issue.status==='open')issue.status='progress';
   addEvent(issue,mode,actor.name,mode==='execute'?'确认执行原建议。':'提交 AI 分析。',{requestId});
   save(issue);
   return res.status(201).json(detail(issue,actor));
  }
  if(!prior||prior.actorKey!==actor.key)throw problem(404,'未找到此账号提交的 AI 请求。');
  if(action==='begin'){
   if(prior.status!=='pending')throw problem(409,'此请求已接收、撤回或完成，请勿重复执行。');
   if(prior.mode==='execute'&&!actor.admin)throw problem(403,'当前账号没有执行问题修复的权限。');
   prior.status='running';
   addEvent(issue,'begin',actor.name,'AI 助手已接收请求。',{requestId});
  }else if(action==='cancel'){
   if(prior.status!=='pending'&&(prior.status!=='running'||prior.mode!=='analysis'))
    throw problem(409,'这项请求已开始执行或结束。');
   prior.status='cancelled';
   addEvent(issue,'cancel',actor.name,'撤回 AI 请求。',{requestId});
  }else if(action==='result'){
   const {reply}=req.body;
   if(!reply||!effects[prior.mode].includes(reply.state))throw problem(422,'回填类型与原任务不符。');
   const value={state:reply.state,summary:field(reply.summary,1400,true),evidence:field(reply.evidence??'',2400),
    verification:field(reply.verification??'',2000),suggestion:field(reply.suggestion??'',2200,reply.state==='proposal')};
   if(prior.status==='completed'&&digest(prior.reply)===digest(value))return res.json(detail(issue,actor));
   if(prior.status!=='running'||issue.status==='closed')throw problem(409,'此 AI 请求已结束或尚未接收。');
   prior.reply=value;
   prior.status='completed';
   prior.completedAt=now();
   if(value.state==='applied')issue.status='review';
   addEvent(issue,'result','AI问题处理助手',value.summary,{requestId});
  }else throw problem(422,'未知的问题操作。');
  save(issue);
  res.json(detail(issue,actor));
 }));
 return router;
}
