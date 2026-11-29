import {currentWorkbookRuns,workbookRunSummary} from './workbook-read-metadata.mjs';

// Source file identity survives parameter imports, online edits and working copies.
export function workbookLibrary(set,runs=[]){
 const groups=new Map();
 for(const base of set.versions){
  const d=set.parameterWorkspaces?.[base.version]||base,key=d.fileHash||'version:'+d.version;
  if(!groups.has(key))groups.set(key,{key,name:d.name,fileHash:d.fileHash,versions:[],runs:[]});
  groups.get(key).versions.push({version:d.version,createdAt:d.createdAt,parameterRevision:d.parameterRevision||0,originVersion:d.originVersion});
 }
 for(const run of currentWorkbookRuns(runs.filter(r=>r.datasetId===set.id))){
  const source=set.versions.find(v=>v.version===run.version);
  const group=groups.get(run.provenance?.fileHash)||groups.get(source?.fileHash||'version:'+run.version);
  if(group)group.runs.push(workbookRunSummary(run));
 }
 // A working copy belongs to its source; it must not replace that source's
 // default version merely because it is the latest global editing workspace.
 const result=[...groups.values()].map(g=>({...g,defaultVersion:[...g.versions].reverse().find(v=>!v.originVersion)?.version??g.versions[0].version}));
 const latestVersion=set.versions.at(-1)?.version;
 return {datasetId:set.id,latestVersion,defaultVersion:result.find(g=>g.versions.some(v=>v.version===latestVersion))?.defaultVersion,groups:result};
}

export function registerWorkbookLibrary(router,ctx){
 const {permission,handle,read,readMetadata,write,dataset,meta,persist,summary,tableRefs,audit,actorKey}=ctx;
 router.get('/datasets/:id/library',permission('read'),handle((req,res)=>{
  const state=readMetadata(),set=state.datasets.find(d=>d.id===req.params.id);
  if(!set)return res.status(404).json({error:'dataset_not_found'});
  res.json(workbookLibrary(set,state.runs));
 }));
 router.post('/datasets/:id/working-copy',permission('edit'),handle((req,res)=>{
  const state=read(),latest=meta(state,req.params.id),source=meta(state,req.params.id,req.body.sourceVersion);
  if(!latest||!source)return res.status(404).json({error:'dataset_not_found'});
  if(!Number.isSafeInteger(req.body.sourceVersion))return res.status(400).json({error:'explicit_version_required'});
  if(req.body.expectedVersion!==latest.version||req.body.expectedParameterRevision!==(latest.parameterRevision||0)||req.body.sourceParameterRevision!==(source.parameterRevision||0))return res.status(409).json({error:'version_conflict',message:'数据或配置已变化，请刷新后重新选择。'});
  if(source.version===latest.version)return res.json({...summary(dataset(state,req.params.id)),reused:true});
  const d=structuredClone(dataset(state,req.params.id,source.version)),at=new Date().toISOString();
  d.originVersion=source.version;d.version=latest.version+1;d.createdAt=at;d.checkedAt=null;d.checksInvalidated=true;
  d.overlay=[...(d.overlay||[]),{operation:'working-copy',version:d.version,sourceVersion:source.version,at,actor:actorKey(req),reason:req.body.reason}];
  const ref=persist(d),entry={...summary(d),ref,tableRefs:tableRefs(d,ref),parameterBindings:Object.fromEntries(Object.keys(d.tables).map(t=>[t,(d.bindings||[]).filter(b=>b.sheet===t)]))};
  state.datasets.find(s=>s.id===d.id).versions.push(entry);
  audit(state,req,'workbook_working_copy',{datasetId:d.id,version:d.version,sourceVersion:source.version});write(state);
  res.json(summary(d));
 }));
}
