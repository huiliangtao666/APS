import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {hash} from './workbook-model.mjs';
import {workbookQueryBoundContext} from './workbook-query-report-context.mjs';
import {equipmentDomain} from './workbook-equipment.mjs';
import {scheduleCapacityAnalysis} from './schedule-capacity-analysis.mjs';
import {createWorkbookSnapshotReader} from './workbook-snapshot-reader.mjs';
import {readAnalysisRunsFile} from './workbook-analysis-index.mjs';

const invalid=(message,status=422)=>{throw Object.assign(Error(message),{status});};
const text=(v,max=4000)=>typeof v==='string'&&v.trim()&&v.length<=max?v.trim():invalid('分析文字为空或超过长度限制');
const integer=(v,max=1000000)=>Number.isSafeInteger(v)&&v>=0&&v<=max?v:invalid('分页参数无效');
const uuid=v=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v)?v:invalid('分析编号无效');
const date=(v,n)=>new Date(Date.parse(v.identity.dayZero+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const summary=r=>{const {rows,demandIds,notes,...rest}=r;return {...rest,expected:demandIds.length,received:rows.length};};
// Retain only authoritative runs, never the much larger import-preview tree.
// Snapshot reader invalidates on each file identity change and detaches callers.
export function createAnalysisRunReader(dir){
 return createWorkbookSnapshotReader(dir,{compressed:false,maxEntries:1,maxBytes:16*1024*1024,decodeFile:readAnalysisRunsFile});
}
export function analysisDemandIds(v){
 const ids=(v.run?.result?.demandResults||[]).map(r=>r.demandId??r.id);
 if(ids.some(id=>typeof id!=='string'||!id)||new Set(ids).size!==ids.length)invalid('需求结果编号缺失或重复，不能建立完整分析');
 return ids;
}
export function validateAnalysisRow(row,ids){
 if(!row||!ids.has(row.demandId))invalid('分析包含不属于本次运行的需求');
 if(!['confirmed','hypothesis','insufficient'].includes(row.confidence))invalid('须区分已证实、待验证推断与依据不足');
 return {demandId:row.demandId,headline:text(row.headline,600),bottleneck:text(row.bottleneck),evidence:text(row.evidence,8000),suggestion:text(row.suggestion),verification:text(row.verification),confidence:row.confidence};
}

// Application records only. Transport to/from the workspace agent is app-bridge;
// this store never calls an agent, polls one, or changes a scheduling snapshot.
export function createScheduleAnalysisStore(dir){
 fs.mkdirSync(dir,{recursive:true});
 const file=id=>path.join(dir,uuid(id)+'.json');
 const load=id=>{try{return JSON.parse(fs.readFileSync(file(id),'utf8'));}catch(e){if(e.code==='ENOENT')invalid('未找到该分析记录',404);throw e;}};
 const save=r=>{const target=file(r.id),tmp=target+'.'+randomUUID()+'.tmp';try{fs.writeFileSync(tmp,JSON.stringify(r),{flag:'wx',mode:0o600});fs.renameSync(tmp,target);}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}};
 const list=identity=>fs.readdirSync(dir).filter(n=>/^[a-f0-9-]{36}\.json$/.test(n)).map(n=>load(n.slice(0,-5))).filter(r=>r.identity.fingerprint===identity.fingerprint).sort((a,b)=>b.revision-a.revision);
 function create(v,{id,note,actor}){
  uuid(id);note=text(note);const existing=fs.existsSync(file(id))?load(id):null;
  if(existing){if(existing.identity.fingerprint!==v.identity.fingerprint||existing.note!==note||existing.actor!==actor)invalid('同一请求编号被用于不同分析',409);return summary(existing);}
  const old=list(v.identity),demandIds=analysisDemandIds(v);
  if(!demandIds.length)invalid('本运行没有可分析的需求');
  const record={id,identity:v.identity,actor,revision:(old[0]?.revision||0)+1,note,notes:[...(old[0]?.notes||[]),note],createdAt:new Date().toISOString(),status:'pending',demandIds,rows:[],producer:'APS-Test2',scope:'所选运行全部需求及七视图；不受页面筛选或分页限制',overview:'',executionRef:'analysis:'+id};
  for(const previous of old.filter(r=>['pending','running'].includes(r.status))){previous.status='superseded';previous.message='已被补充说明后的新分析替代';save(previous);}
  save(record);return summary(record);
 }
 function update(v,body){
  const r=load(body.id);if(r.identity.fingerprint!==v.identity.fingerprint)invalid('分析与冻结运行不一致',409);
  if(r.status==='completed'&&body.action==='complete'&&body.producer==='APS-Test2'&&body.overview===r.overview&&Array.isArray(body.rows)&&body.rows.every(row=>r.rows.some(saved=>hash(saved)===hash(row))))return summary(r);
  if(!['pending','running'].includes(r.status))invalid('该分析已结束或被新请求替代，不能覆盖',409);
  if(body.action==='fail'){r.status='failed';r.message=text(body.message,2000);save(r);return summary(r);}
  if(body.producer!=='APS-Test2')invalid('分析必须由本工作区APS-Test2生成');
  if(body.action==='checkpoint'){
   const value=body.checkpoint;
   if(!value||!Array.isArray(value.nextReads)||value.nextReads.length>12)invalid('接续记录须包含最多12项下一步读取');
   const previousSequence=integer(value.previousSequence);
   const nextReads=value.nextReads.map(validateAnalysisRead);
   const note=text(value.note,12000);
   // A checkpoint records AI work, never a claim that any demand is complete.
   // Replaying the exact confirmed write must not create a second checkpoint.
   if(r.checkpoint?.sequence===previousSequence+1&&r.checkpoint.note===note&&hash(r.checkpoint.nextReads)===hash(nextReads))return summary(r);
   if(previousSequence!==(r.checkpoint?.sequence||0))invalid('阶段进度已更新，请只读刷新manifest后接续，不能覆盖新进度',409);
   r.checkpoint={sequence:(r.checkpoint?.sequence||0)+1,note,nextReads,savedAt:new Date().toISOString()};
   r.status='running';r.startedAt??=r.checkpoint.savedAt;r.updatedAt=r.checkpoint.savedAt;save(r);return summary(r);
  }
  if(body.action==='start'){
   if(r.status==='running')return {...summary(r),alreadyStarted:true};
   r.status='running';r.startedAt=new Date().toISOString();r.updatedAt=r.startedAt;save(r);return {...summary(r),alreadyStarted:false};
  }
  if(!Array.isArray(body.rows)||body.rows.length>100)invalid('每次最多保存100项需求分析');
  const ids=new Set(r.demandIds),next=body.rows.map(row=>validateAnalysisRow(row,ids)),byId=new Map(r.rows.map(row=>[row.demandId,row]));
  for(const row of next){if(byId.has(row.demandId)&&hash(byId.get(row.demandId))!==hash(row))invalid('同一修订的需求结果已存在；重新分析请创建新修订',409);byId.set(row.demandId,row);}
  r.rows=r.demandIds.filter(id=>byId.has(id)).map(id=>byId.get(id));
  if(body.action==='complete'){
   if(r.rows.length!==ids.size)invalid(`分析尚未覆盖全部需求：${r.rows.length}/${ids.size}，请继续提交`,409);
   r.overview=text(body.overview,10000);r.checkpoint=null;r.status='completed';r.finishedAt=new Date().toISOString();
  }else if(body.action!=='append')invalid('未知分析动作');
  if(body.action==='append'&&next.length){r.status='running';r.startedAt??=new Date().toISOString();}
  r.updatedAt=new Date().toISOString();save(r);return summary(r);
 }
 return {load,list,create,update};
}


export function analysisViewWindows(v){
 const {startDay:from,endDay:to}=v.run.selection;
 if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from<0||to<=from||to>44)invalid('冻结排程日期超出七视图支持范围（第0至43日），未截断资料');
 const windows=[];
 for(let start=from;start<to;start+=28){const end=Math.min(start+28,to);windows.push({index:windows.length,fromDay:start,toDayExclusive:end,fromDate:date(v,start),toDateInclusive:date(v,end-1)});}
 return windows;
}

// Exact same finite selectors as the single read. Never an arbitrary API proxy.
export function validateAnalysisRead(q){
 const keys=['source','view','windowIndex','day','path','offset','limit'];
 if(!q||typeof q!=='object'||Array.isArray(q)||Object.keys(q).some(k=>!keys.includes(k))||!['manifest','view','capacity','input','result'].includes(q.source))invalid('批量或接续读取参数无效');
 if(q.source==='view'&&!/^E[1-6]$/.test(q.view))invalid('分析视图无效');
 if(q.windowIndex!==undefined)integer(q.windowIndex);
 if(q.day!==undefined&&!Number.isSafeInteger(q.day))invalid('查看日期无效');
 if(q.offset!==undefined)integer(q.offset);
 if(q.limit!==undefined&&!integer(q.limit,100))invalid('每页数量须大于0');
 if(q.path!==undefined&&(!Array.isArray(q.path)||q.path.length>16||q.path.some(k=>!['string','number'].includes(typeof k)||['__proto__','prototype','constructor'].includes(String(k)))))invalid('资料路径无效');
 return structuredClone(q);
}
export function readAnalysisBatch(v,q){
 if(!Array.isArray(q.requests)||!q.requests.length||q.requests.length>8)invalid('每批读取须为1至8项');
 const requests=q.requests.map(validateAnalysisRead),offset=integer(q.offset??0);
 if(offset>=requests.length)invalid('批量读取起点不存在');
 // Capacity scans the whole frozen window even when selecting a single day.
 // Keep it alone so it cannot queue several multi-second scans inside 10s.
 if(requests.some(r=>r.source==='capacity')&&requests.length>1)invalid('产能资料请单独读取，不与其他资料批量请求');
 const items=[],started=performance.now();let bytes=0,index=offset;
 while(index<requests.length){
  const request=requests[index],data=readAnalysisSource(v,request),item={index,request,data},size=Buffer.byteLength(JSON.stringify(item));
  if(size>180000){if(!items.length)invalid('单项资料超过批量读取上限，请减少该项limit或展开path',413);break;}
  if(bytes+size>180000)break;
  items.push(item);bytes+=size;index++;
  if(performance.now()-started>=1500)break;
 }
 return {items,nextIndex:index<requests.length?index:null,total:requests.length,meaning:'仅items中的资料已返回；先处理每项nextOffset/nextWindowIndex，nextIndex仅表示本批尚未返回的请求索引，不代表全部资料已读完。'};
}
export function readAnalysisSource(v,q){
 if(q.source==='batch')return readAnalysisBatch(v,q);
 const offset=integer(q.offset??0),limit=integer(q.limit??25,100);if(!limit)invalid('每页数量须大于0');
 if(q.source==='manifest')return {identity:v.identity,run:{id:v.run.id,status:v.run.status,selection:v.run.selection,planRevision:v.run.planRevision},demandIds:analysisDemandIds(v),views:['E1','E2','E3','E4','E5','E6','E7'],viewWindows:analysisViewWindows(v),viewPaging:'按windowIndex逐段读取；每段先跟随nextOffset，读完后跟随nextWindowIndex并将offset重置为0。跨段占用可重复，不可直接求和。',inputTables:Object.keys(v.input.tables),resultSections:Object.keys(v.run.result),rules:['仅分析冻结版本，不读取当前可变主数据替代历史','区分事实、推断和依据不足；每条结论提供来源编号/时点/数值及验证步骤','不得将自然时间占用率当工作利用率；不得将无新增任务当资源空闲','排程失败仅表明已试候选失败，不能据此证明全局无解','待确认采购/制造、预计供给及在制不得作为已发生实物','不得改动计划、参数、原始业务数据；不得签UAT通过']};
 if(q.source==='view'&&/^E[1-6]$/.test(q.view)){
  const windows=analysisViewWindows(v),index=integer(q.windowIndex??0),window=windows[index];if(!window)invalid('分析日期分段不存在');
  const page=equipmentDomain.query(v,{view:q.view,fromDate:window.fromDate,toDateInclusive:window.toDateInclusive,filters:{},q:'',includeBom:true,pageSize:100,chunkOffset:offset,...(q.view==='E5'?{riskScope:'all',materialSummary:true}:{})});
  // The shared view contract pages in batches of 100. Honor the smaller
  // analysis transport limit without skipping records between pages.
  const records=page.records.slice(0,limit),next=offset+records.length;
  return {...page,records,nextOffset:next<page.total?next:null,windowIndex:index,window,windowCount:windows.length,nextWindowIndex:next>=page.total&&index+1<windows.length?index+1:null};
 }
 const source=q.source==='input'?v.input:q.source==='result'?v.run.result:q.source==='capacity'?scheduleCapacityAnalysis(v,q.day===undefined?{}:{day:q.day}):invalid('未知分析资料来源');
 const segments=q.path??[];if(!Array.isArray(segments)||segments.length>16||segments.some(k=>!['string','number'].includes(typeof k)||['__proto__','prototype','constructor'].includes(String(k))))invalid('资料路径无效');
 let value=source;for(const segment of segments){if(value===null||typeof value!=='object'||!Object.hasOwn(value,segment))invalid('资料路径不存在',404);value=value[segment];}
 if(Array.isArray(value))return {source:q.source,path:segments,total:value.length,offset,records:value.slice(offset,offset+limit),nextOffset:offset+limit<value.length?offset+limit:null};
 if(value&&typeof value==='object')return {source:q.source,path:segments,keys:Object.entries(value).map(([key,val])=>({key,type:Array.isArray(val)?'array':val===null?'null':typeof val,...(val&&typeof val==='object'?{length:Array.isArray(val)?val.length:Object.keys(val).length}:{value:val})}))};
 return {source:q.source,path:segments,value};
}

export function registerScheduleAnalysis(router,ctx,dir){
 router.use('/schedule-analysis',(req,res,next)=>{res.set('X-APS-Request-ID',ctx.requestId?.(req)||randomUUID());res.set('Cache-Control','no-store');next();});
 const store=createScheduleAnalysisStore(dir),sourceContext={...ctx,read:ctx.readAnalysis||ctx.read},source=(req,identity)=>{const v=workbookQueryBoundContext(sourceContext,identity,ctx.actorKey(req));if(!v.run?.result||!['completed','partial'].includes(v.run.status))invalid('请先选择已有排程结果的运行');return v;};
 const handle=fn=>(req,res)=>{const started=performance.now();try{const value=fn(req),body=JSON.stringify(value);if(Buffer.byteLength(body)>512*1024)invalid('资料超过单次读取上限，请减少limit或继续展开指定path',413);res.set('X-APS-Elapsed-Ms',String(Math.round(performance.now()-started)));res.type('application/json').send(body);}catch(e){console.warn(JSON.stringify({event:'schedule_analysis_error',traceId:res.get('X-APS-Request-ID'),analysisId:/^[a-f0-9-]{36}$/.test(req.body?.id||'')?req.body.id:null,code:e.code||'SCHEDULE_AI_INVALID',status:e.status||422}));res.set('X-APS-Elapsed-Ms',String(Math.round(performance.now()-started)));res.status(e.status||422).json({error:'SCHEDULE_AI_INVALID',message:e.message});}};
 router.get('/schedule-analysis',ctx.permission('read'),handle(req=>{const identity=JSON.parse(String(req.query.identity||'null')),v=source(req,identity),records=store.list(v.identity);return {identity:v.identity,latest:records[0]?summary(records[0]):null,completed:records.find(r=>r.status==='completed')?summary(records.find(r=>r.status==='completed')):null,history:records.map(summary)};}));
 router.get('/schedule-analysis/:id',ctx.permission('read'),handle(req=>{const v=source(req,JSON.parse(String(req.query.identity||'null'))),r=store.load(req.params.id);if(r.identity.fingerprint!==v.identity.fingerprint)invalid('分析与冻结运行不一致',409);const offset=integer(Number(req.query.offset||0)),limit=50;return {...summary(r),instructions:r.notes,rows:r.rows.slice(offset,offset+limit),offset,nextOffset:offset+limit<r.rows.length?offset+limit:null};}));
 router.post('/schedule-analysis',ctx.permission('calculate'),handle(req=>{const v=source(req,req.body.identity);return {analysis:store.create(v,{...req.body,actor:ctx.actorKey(req)})};}));
 router.post('/schedule-analysis/source',ctx.permission('read'),handle(req=>{const v=source(req,req.body.identity),r=store.load(req.body.id);if(r.identity.fingerprint!==v.identity.fingerprint)invalid('分析与冻结运行不一致',409);return {identity:v.identity,analysis:summary(r),...(['manifest','batch'].includes(req.body.source)?{instructions:r.notes,savedDemandIds:r.rows.map(row=>row.demandId),remainingDemandIds:r.demandIds.filter(id=>!r.rows.some(row=>row.demandId===id))}:{}),data:readAnalysisSource(v,req.body)};}));
 router.post('/schedule-analysis/result',ctx.permission('calculate'),handle(req=>{const v=source(req,req.body.identity);return {analysis:store.update(v,req.body)};}));
 return store;
}
