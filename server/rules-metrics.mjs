import fs from 'node:fs';
import path from 'node:path';

export function ruleMetrics(entry,referenceCount=null){
 return {referenceCount,
  scenarioCount:new Set((entry.maturity?.scenarios||[]).map(scene=>scene.path+':'+scene.line)).size,
  sourceFileCount:new Set((entry.sources||[]).map(source=>source.path)).size};
}

// Aggregate explicit rule associations only. Reading a page, repeating a
// callback or confirming the same proposal is not a new analysis reference.
export function createRuleReferenceCounter(dataDir){
 const directory=dataDir&&path.join(dataDir,'aps-assistant');
 let fingerprint,counts;
 return ruleId=>{
  if(!directory)return null;
  try{
   let files;
   try{files=fs.readdirSync(directory).filter(name=>name.endsWith('.json')).sort();}
   catch(error){if(error.code==='ENOENT')return 0;throw error;}
   const entries=files.map(name=>({name,stat:fs.lstatSync(path.join(directory,name))})).filter(entry=>entry.stat.isFile());
   const signature=entries.map(({name,stat})=>[name,stat.mtimeMs,stat.ctimeMs,stat.size].join(':')).join('|');
   if(signature!==fingerprint){
    const next=new Map(),seen=new Set();
    for(const {name} of entries){
     const job=JSON.parse(fs.readFileSync(path.join(directory,name),'utf8'));
     if(!job.id||seen.has(job.id)||job.status!=='completed'||!['consult','plan','rule','direct-plan'].includes(job.mode))continue;
     seen.add(job.id);
     const reply=job.reply||{},references=new Set();
     for(const item of [...(reply.ruleImpacts||[]),...(reply.ruleChanges||[])]){
      if(item.ruleId)references.add(item.ruleId);
      for(const id of item.conflictsWith||[])references.add(id);
     }
     for(const id of references)next.set(id,(next.get(id)||0)+1);
    }
    counts=next;fingerprint=signature;
   }
   return counts?.get(ruleId)||0;
  }catch{return null;}
 };
}
