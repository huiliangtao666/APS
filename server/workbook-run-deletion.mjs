// Keep frozen objects used by other plans and audit records. A deleted run has
// no public list/detail/export entry; deleting it never mutates a dataset.
export function registerWorkbookRunDeletion(router,{read,readMetadata,write,permission,handle,audit,actorKey,workers}){
 router.use('/runs/:id',permission('read'),(req,res,next)=>{
  if(req.method==='POST'&&req.path==='/delete')return next();
  if(req.method==='GET'&&req.path==='/'&&req.query.current==='1')return next();
  if(readMetadata().runs.some(r=>r.id===req.params.id&&r.deletedAt))return res.status(410).json({error:'run_deleted',message:'该排程已删除，请从列表重新选择。'});
  next();
 });
 router.post('/runs/:id/delete',permission('edit'),handle((req,res)=>{
  const state=read(),run=state.runs.find(r=>r.id===req.params.id);
  if(!run)return res.status(404).json({error:'run_not_found',message:'该排程不存在，请刷新列表。'});
  if(req.body.datasetId!==run.datasetId||req.body.version!==run.version||typeof req.body.expectedInputHash!=='string'||!req.body.expectedInputHash||req.body.expectedInputHash!==run.inputHash||(req.body.expectedResultHash??null)!==(run.resultHash??null))return res.status(409).json({error:'run_changed',message:'排程信息已变化，请刷新后重新确认删除。'});
  if(run.deletedAt)return res.json({id:run.id,deleted:true,idempotent:true});
  if(['queued','running','cancelling'].includes(run.status)||workers.has(run.id))return res.status(409).json({error:'run_active',message:'该排程仍在计算，请等待结束后再删除。'});
  run.deletedAt=new Date().toISOString();run.deletedBy=actorKey(req);
  audit(state,req,'workbook_run_deleted',{runId:run.id,datasetId:run.datasetId,version:run.version,inputHash:run.inputHash,resultHash:run.resultHash??null});
  write(state);res.json({id:run.id,deleted:true});
 }));
}
