import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {Router} from 'express';
import {praetorActor,readPraetorIdentityConfig,requireHuman} from '@praetor/lite-app-server';
import {openStore,subjectKey} from './auth/store.mjs';
import {validationManifest} from './collaboration-validation.generated.mjs';
const failure=(message,status=404)=>Object.assign(Error(message),{status,code:'VALIDATION_ASSET'});
export function createValidationAssetsRouter({dataDir,assetDir=path.resolve(dataDir,'knowledge-assets'),env=process.env,authorize,manifest=validationManifest}={}){
 const router=Router(),dir=path.resolve(assetDir);
 console.info('[validation-assets] store:',dir);
 const members=!authorize&&readPraetorIdentityConfig(env)?openStore(dataDir):null,identity=praetorActor({env});
 const privateAccess=authorize||((req,res,next)=>{
  if(!members)return res.status(503).json({error:'MANAGED_IDENTITY_REQUIRED',message:'完整原件请从已登录的 APS 正式应用查看。'});
  identity(req,res,()=>{try{
   const person=requireHuman(req),member=members.member(subjectKey(person));
   if(member?.status!=='active')return res.status(403).json({error:'VALIDATION_MEMBERSHIP_REQUIRED',message:'加入 APS 应用后才能读取完整原件。'});
   next();
  }catch(error){res.status(error.status||403).json({error:'VALIDATION_IDENTITY_REQUIRED',message:'请登录 APS 应用后查看完整原件。'});}});
 });
 router.use((_req,res,next)=>{res.set({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});next();});
 router.use('/:id',(req,res,next)=>{
  const id=req.params.id;
  if(typeof id!=='string'||!/^[a-z0-9-]{1,80}$/.test(id)||!Object.hasOwn(manifest.assets,id))return res.status(404).json({message:'未找到此验证资料。'});
  req.validationAsset=manifest.assets[id];
  return req.validationAsset.private?privateAccess(req,res,next):next();
 });
 function bytes(asset){
  if(!/^[a-f0-9]{64}$/.test(asset.sha256))throw failure('资料来源清单无效。',503);
  let data;try{const file=path.join(dir,asset.sha256),stat=fs.lstatSync(file);if(!stat.isFile()||stat.isSymbolicLink()||stat.size!==asset.bytes||stat.size>16777216)throw Error('invalid');data=fs.readFileSync(file);}catch{throw failure('已登记此资料，但当前实例尚无完整原件。请查看来源记录。',503);}
  if(createHash('sha256').update(data).digest('hex')!==asset.sha256)throw failure('原件校验不一致，已停止提供此副本。',503);
  return data;
 }
 const handle=fn=>(req,res)=>{try{fn(req,res);}catch(error){res.status(error.status||500).json({error:error.code||'VALIDATION_ASSET',message:error.status?error.message:'验证资料暂不可读取。'});}};
 router.get('/:id',handle((req,res)=>{
  const asset=req.validationAsset,data=bytes(asset);
  const metadata={id:asset.id,kind:asset.kind,title:asset.name,name:asset.name,bytes:asset.bytes,sha256:asset.sha256,source:asset.source,files:asset.files,fullInputFiles:asset.fullInputFiles,stageInputFiles:asset.stageInputFiles};
  res.json({...metadata,...(asset.kind==='prototype'?{html:data.toString('utf8')}:asset.kind==='text'?{text:data.toString('utf8'),format:'text'}:{})});
 }));
 router.get('/:id/download',handle((req,res)=>{
  const asset=req.validationAsset,data=bytes(asset);
  res.set({'Content-Disposition':"attachment; filename=\"aps-validation-file\"; filename*=UTF-8''"+encodeURIComponent(asset.name),'Content-Type':asset.name.endsWith('.zip')?'application/zip':asset.name.endsWith('.xlsx')?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'application/octet-stream'}).send(data);
 }));
 return router;
}
