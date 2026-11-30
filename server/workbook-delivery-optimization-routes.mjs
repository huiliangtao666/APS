import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {hash} from './workbook-model.mjs';
import {computationInput} from './workbook-workbench.mjs';
import {deliveryOptimizationChanges,deliveryOptimizationMetrics,preservesDeliveryCoverage} from './workbook-delivery-optimization.mjs';

const totalMs=120_000;
const solveMs=105_000;
const visible=({resultRef,resultHash,...trial})=>trial;

export function registerDeliveryOptimization(router,ctx,{savedOptimization,effectiveInput,verify}) {
 const {handle,permission,workerFactory,workers,snapshot,persist,deliveryTrialsDir}=ctx;
 if(!deliveryTrialsDir)return;
 const active=new Map();
 function trialFile(id){return path.join(deliveryTrialsDir,id+'.json');}
 function readJson(file){
  try{return JSON.parse(fs.readFileSync(file,'utf8'));}
  catch(error){if(error.code!=='ENOENT')throw error;return null;}
 }
 function save(group,value){
  fs.mkdirSync(deliveryTrialsDir,{recursive:true});
  const target=trialFile(group.id),temp=target+'.'+randomUUID()+'.tmp';
  try{fs.writeFileSync(temp,JSON.stringify(value),{flag:'wx',mode:0o600});fs.renameSync(temp,target);}
  finally{fs.rmSync(temp,{force:true});}
 }

 router.get('/optimizations/:id/delivery-trial',permission('read'),handle((req,res)=>{
  const group=savedOptimization(req);
  if(!group)return res.status(404).json({error:'optimization_not_found'});
  const current=active.get(group.id);
  if(current)return res.json(visible(current));
  const trial=readJson(trialFile(group.id));
  if(trial?.status==='running')Object.assign(trial,{status:'interrupted',message:'计算进程已结束，可重新试算。'});
  res.json(trial?visible(trial):null);
 }));

 router.get('/optimizations/:id/delivery-trial/history',permission('read'),handle((req,res)=>{
  const group=savedOptimization(req);
  if(!group)return res.status(404).json({error:'optimization_not_found'});
  const file=hash([group.owner,group.run.datasetId])+'.json';
  res.json(readJson(path.join(deliveryTrialsDir,'history',file)));
 }));

 router.post('/optimizations/:id/delivery-trial',permission('calculate'),handle((req,res)=>{
  const group=savedOptimization(req);
  if(!group)return res.status(404).json({error:'optimization_not_found'});
  const strategy=req.body.strategy;
  const current=active.get(group.id);
  if(current?.strategy===strategy)return res.status(202).json(visible(current));
  const candidate=group.candidates.find(item=>item.strategy===strategy&&item.status==='valid'&&item.resultRef);
  if(!candidate||!['ready','confirmed'].includes(group.status)||group.run.provenance.timeUnit!=='minute')
   return res.status(409).json({error:'delivery_trial_unavailable',message:'请选择已通过校验的分钟方案。'});
  if(workers.size)return res.status(409).json({error:'delivery_trial_busy',message:'已有排程正在计算，请稍后试算。'});
  const baseline=snapshot(candidate.resultRef),frozen=snapshot(group.run.inputRef);
  if(hash(baseline)!==candidate.resultHash||hash(frozen)!==group.run.inputHash||
   verify(group.run,baseline,effectiveInput(group.run),group.schedulingPolicy).status!=='pass')
   return res.status(409).json({error:'delivery_trial_reference_invalid',message:'起始方案或冻结条件未通过复核。'});
  const before=deliveryOptimizationMetrics(baseline);
  const trial={id:randomUUID(),strategy,status:'running',before,improvements:[before.lateDays],trace:[],
   startedAt:new Date().toISOString(),budgetSeconds:totalMs/1000};
  if(before.lateDays===0){
   Object.assign(trial,{status:'unchanged',after:before,stop:'zero',finishedAt:new Date().toISOString(),
    message:'累计逾期已是 0 订单·天，已排订单全部按期。'});
   save(group,trial);
   return res.json(visible(trial));
  }
  save(group,trial);
  let worker;
  try{
   worker=workerFactory({workbookData:computationInput(frozen),selection:group.run.selection,
    deliveryOptimization:{baseline,budgetMs:solveMs}});
  }catch(error){
   Object.assign(trial,{status:'failed',message:'计算进程未能启动。'});
   save(group,trial);
   return res.status(503).json(visible(trial));
  }

  const slots=[trial.id,randomUUID()];
  let settled=false,completion,checkpoint;
  const finish=(result,reason)=>{
   if(settled)return completion;
   settled=true;
   clearTimeout(timer);
   completion=(async()=>{
    try{
     await worker.terminate();
     const plan=result?.plan??checkpoint;
     const context=result??trial;
     if(!plan&&reason!=='budget')throw Error('Worker returned no candidate');
     const after=plan?deliveryOptimizationMetrics(plan,baseline):before;
     const improved=after.lateDays<before.lateDays;
     if(plan&&improved){
      plan.solver={...baseline.solver,deliveryOptimization:{strategy,trialId:trial.id,objective:'total-tardiness-days'}};
      const validation=verify(group.run,plan,effectiveInput(group.run),group.schedulingPolicy);
      if(validation.status!=='pass'||!preservesDeliveryCoverage(baseline,plan))throw Error('Independent recheck failed');
      plan.verification=validation;
      Object.assign(trial,{resultRef:persist(plan),resultHash:hash(plan),checkScope:validation.scope,
       changes:deliveryOptimizationChanges(baseline,plan)});
     }
     const stop=reason??context.stop;
     Object.assign(trial,{status:improved?'improved':'unchanged',after,trace:context.trace,
      improvements:context.improvements,finishedAt:new Date().toISOString(),stop});
     save(group,trial);
    }catch(error){
     Object.assign(trial,{status:'failed',message:'本次试算未完成校验，请重新试算。',finishedAt:new Date().toISOString()});
     try{save(group,trial);}catch{console.error('Could not save delivery optimization status');}
    }finally{
     active.delete(group.id);
     for(const slot of slots)workers.delete(slot);
    }
   })();
   return completion;
  };
  const timer=setTimeout(()=>void finish(undefined,'budget'),totalMs);
  active.set(group.id,trial);
  for(const slot of slots)workers.set(slot,{terminate:()=>finish(undefined,'interrupted')});
  worker.on('message',message=>{
   if(settled)return;
   if(message?.kind==='delivery-trial-progress'){
    trial.trace=message.trace;trial.improvements=message.improvements;
    if(message.plan)checkpoint=message.plan;
   }else if(message?.kind==='delivery-trial-result')void finish(message);
   else if(message?.kind==='failure')void finish(undefined,'interrupted');
  });
  worker.once('error',()=>void finish(undefined,'interrupted'));
  worker.once('exit',()=>void finish(undefined,'interrupted'));
  res.status(202).json(visible(trial));
 }));
}
