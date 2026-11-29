import fs from 'node:fs';
import path from 'node:path';
import {Tokenizer,TokenParser} from '@streamparser/json';
import {copyReportSource} from './query-reports/source-copy.mjs';
import {workbookReadMetadata,workbookRunSummary} from './workbook-read-metadata.mjs';

const indexedKeys=new Set(['datasets','runs','optimizations','urgentPlans','scenarioGroups']);
const insertionKeys=new Set(['runs','records']);
const stamp=s=>[s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].join(':');
const stat=path=>stamp(fs.statSync(path,{bigint:true}));
const size=range=>range.end-range.start;

function readRange(fd,range){
 const data=Buffer.allocUnsafe(size(range));
 let read=0;
 while(read<data.length){
  const count=fs.readSync(fd,data,read,data.length-read,range.start+read);
  if(!count)throw Error('Workbook state changed during read');
  read+=count;
 }
 return JSON.parse(data.toString('utf8'));
}

// Store byte ranges for entries, validating the whole JSON without retaining
// decoded import previews or any unrelated run result.
function locateEntries(fd){
 const tokenizer=new Tokenizer({stringBufferSize:64*1024}),syntax=new TokenParser({paths:[],keepStack:false});
 const ranges=new Map(),arrays=new Map();
 let depth=0,key,start=0,keyExpected=false,section,array,rootEnd,stringStart=-1,escaped=-1,position=0;
 tokenizer.onToken=entry=>syntax.write(entry);
 tokenizer.onEnd=()=>{if(!syntax.isEnded)syntax.end();};
 const chunk=Buffer.allocUnsafe(256*1024);
 // The tokenizer decodes Unicode escapes. Track raw byte positions separately
 // because escaped surrogate pairs need to keep their original byte widths.
 const symbols=/["\\{}\[\],]/g;
 for(let count;(count=fs.readSync(fd,chunk,0,chunk.length,null))>0;position+=count){
  const data=chunk.subarray(0,count);tokenizer.write(data);
  const ascii=data.toString('latin1');symbols.lastIndex=0;
  for(let match;(match=symbols.exec(ascii));){
   const symbol=match[0],offset=position+match.index;
   if(stringStart!==-1){
    if(offset===escaped)continue;
    if(symbol==='\\'){escaped=offset+1;continue;}
    if(symbol!=='"')continue;
    if(depth===1&&keyExpected){key=readRange(fd,{start:stringStart,end:offset+1});keyExpected=false;}
    stringStart=-1;
    continue;
   }
   if(symbol==='"'){stringStart=offset;continue;}
   if(symbol==='{'||symbol==='['){
    if(depth===1){
     section=symbol==='['&&indexedKeys.has(key)?[]:undefined;
     if(section)ranges.set(key,section);
     else ranges.delete(key);
     array=symbol==='['&&insertionKeys.has(key)?{start:offset+1,count:0}:undefined;
    }
    if(depth===2&&section)start=offset;
    if(++depth===1)keyExpected=true;
   }else if(symbol==='}'||symbol===']'){
    if(--depth===2){
     if(section)section.push({start,end:offset+1});
     if(array)array.count++;
    }
    if(depth===1&&array){arrays.set(key,{...array,end:offset});array=undefined;}
    if(depth===0)rootEnd=offset;
   }else if(depth===1&&symbol===',')keyExpected=true;
  }
 }
 if(!tokenizer.isEnded)tokenizer.end();
 if(!ranges.has('datasets')||!ranges.has('runs'))throw Error('Workbook state index is incomplete');
 return {ranges,arrays,rootEnd,size:position};
}

function describe(key,value){
 if(key==='runs')return {...workbookRunSummary(value),inputRef:value.inputRef,fileHash:value.provenance?.fileHash};
 if(key==='optimizations')return {id:value.id,owner:value.owner,status:value.status,datasetId:value.run?.datasetId};
 if(key==='scenarioGroups')return {id:value.id,datasetId:value.datasetId,purpose:value.purpose,baseRunId:value.baseRunId};
 return {id:value.id};
}

export function createWorkbookStateIndex(file){
 let index;
 const lookup=()=>{
  let identity;
  try{identity=stat(file);}catch(e){if(e.code==='ENOENT'){index=undefined;return;}throw e;}
  if(index?.identity===identity)return index;
  const fd=fs.openSync(file,'r');
  try{
   const {ranges,...layout}=locateEntries(fd),records=new Map(),datasets=[];
   for(const [key,entries] of ranges){
    records.set(key,entries.map(range=>{
     const value=readRange(fd,range);
     if(key==='datasets')datasets.push(value);
     return {...range,...describe(key,value)};
    }));
   }
   if(stat(file)!==identity)throw Error('Workbook state changed during indexing');
   index={identity,records,datasets,...layout,cache:new Map(),bytes:0};
   return index;
  }finally{fs.closeSync(fd);}
 };
 const files=(key,predicate)=>{
  const current=lookup(),entries=current?.records.get(key)?.filter(predicate)||[];
  if(!entries.length)return [];
  const fd=fs.openSync(file,'r');
  try{
   if(stamp(fs.fstatSync(fd,{bigint:true}))!==current.identity)throw Error('Workbook state changed during read');
   const values=entries.map(entry=>{
    const hit=current.cache.get(entry.start);
    if(hit){current.cache.delete(entry.start);current.cache.set(entry.start,hit);return copyReportSource(hit.value);}
    const value=readRange(fd,entry),bytes=size(entry);
    if(bytes>12*1024*1024)return value;
    while(current.cache.size&&(current.bytes+bytes>12*1024*1024||current.cache.size>=8)){
     const first=current.cache.keys().next().value;current.bytes-=current.cache.get(first).bytes;current.cache.delete(first);
    }
    current.cache.set(entry.start,{value,bytes});current.bytes+=bytes;
    return copyReportSource(value);
   });
   if(stamp(fs.fstatSync(fd,{bigint:true}))!==current.identity)throw Error('Workbook state changed during read');
   return values;
  }finally{fs.closeSync(fd);}
 };
 return {
  metadata(){
   const current=lookup(),runs=(current?.records.get('runs')||[]).map(({start,end,inputRef,fileHash,...run})=>({...run,...(fileHash?{provenance:{fileHash}}:{})}));
   return copyReportSource({...workbookReadMetadata({datasets:current?.datasets||[],runs:[]}),runs});
  },
  entries(key){
   return (lookup()?.records.get(key)||[]).map(({start,end,...entry})=>copyReportSource(entry));
  },
  records(key,predicate=()=>true){return files(key,predicate);},
  record(key,id){return files(key,r=>r.id===id)[0];},
  revision(){return lookup()?.identity;},
  runInputRef(id){return lookup()?.records.get('runs')?.find(r=>r.id===id&&!r.deletedAt)?.inputRef;},
  install(next){index={identity:stat(file),...next,cache:new Map(),bytes:0};},
  appendRun(tmp,run,audit){
   const current=lookup(),runs=current.arrays.get('runs'),audits=current.arrays.get('records');
   const runJson=JSON.stringify(run),auditJson=JSON.stringify(audit);
   const runPart=Buffer.from(runJson+(runs.count?',':''));
   const auditPrefix=audits?(audits.count?',':''):',"records":[';
   const auditPart=Buffer.from(auditPrefix+auditJson+(audits?'':']'));
   const pieces=[{at:runs.start,bytes:runPart},{at:audits?.end??current.rootEnd,bytes:auditPart}].sort((a,b)=>a.at-b.at);
   const shifted=(position,inclusive=false)=>position+pieces.reduce((shift,piece)=>shift+
    (piece.at<position||inclusive&&piece.at===position?piece.bytes.length:0),0);
   const start=shifted(runs.start),entry={start,end:start+Buffer.byteLength(runJson),...describe('runs',run)};
   const records=new Map([...current.records].map(([key,entries])=>[key,entries.map(old=>({...old,
    start:shifted(old.start,true),end:shifted(old.end)}))]));
   records.get('runs').unshift(entry);
   const arrays=new Map([...current.arrays].map(([key,array])=>[key,{start:shifted(array.start),end:shifted(array.end,true),count:array.count+1}]));
   if(!audits){
    const auditStart=shifted(current.rootEnd)+Buffer.byteLength(auditPrefix);
    arrays.set('records',{start:auditStart,end:auditStart+Buffer.byteLength(auditJson),count:1});
   }
   const input=fs.openSync(file,'r');
   try{
    if(stamp(fs.fstatSync(input,{bigint:true}))!==current.identity)throw Error('Workbook state changed before saving assistant run');
    const output=fs.openSync(tmp,'wx',0o600),chunk=Buffer.allocUnsafe(256*1024);
    try{
     let at=0;
     const copyTo=end=>{while(at<end){const count=fs.readSync(input,chunk,0,Math.min(chunk.length,end-at),at);
      if(!count)throw Error('Workbook state changed during assistant save');
      fs.writeFileSync(output,chunk.subarray(0,count));at+=count;}};
     for(const piece of pieces){copyTo(piece.at);fs.writeFileSync(output,piece.bytes);}
     copyTo(current.size);
     fs.fsyncSync(output);
    }finally{fs.closeSync(output);}
    if(stat(file)!==current.identity)throw Error('Workbook state changed during assistant save');
    fs.renameSync(tmp,file);
    const parent=fs.openSync(path.dirname(file),'r');
    try{fs.fsyncSync(parent);}finally{fs.closeSync(parent);}
   }finally{fs.closeSync(input);}
   index={identity:stat(file),datasets:current.datasets,records,arrays,rootEnd:shifted(current.rootEnd,true),size:shifted(current.size),cache:new Map(),bytes:0};
  },
 };
}

// Keep the existing atomic JSON state format. Record positions are known at
// write time, so normal scheduling progress never needs another cold scan.
export function writeWorkbookState(tmp,state){
 const fd=fs.openSync(tmp,'wx',0o600),records=new Map(),arrays=new Map();
 let at=0,bytes=0,chunks=[],rootEnd;
 function flush(){if(!chunks.length)return;fs.writeFileSync(fd,Buffer.concat(chunks,bytes));bytes=0;chunks=[];}
 function append(value){
  const part=Buffer.from(value);
  if(bytes+part.length>=256*1024)flush();
  if(part.length>=256*1024)fs.writeFileSync(fd,part);
  else{chunks.push(part);bytes+=part.length;}
  at+=part.length;
 }
 try{
  append('{');let first=true;
  for(const [key,value] of Object.entries(state)){
   if(value===undefined)continue;
   if(!first)append(',');first=false;
   append(JSON.stringify(key)+':');
   if(!Array.isArray(value)){append(JSON.stringify(value));continue;}
   const entries=[];append('[');const arrayStart=at;
   for(const [i,entry] of value.entries()){
    if(i)append(',');
    const start=at;append(JSON.stringify(entry)??'null');
    if(indexedKeys.has(key)&&entry&&typeof entry==='object')entries.push({start,end:at,...describe(key,entry)});
   }
   if(insertionKeys.has(key))arrays.set(key,{start:arrayStart,end:at,count:value.length});
   append(']');if(indexedKeys.has(key))records.set(key,entries);
  }
  rootEnd=at;append('}');flush();fs.fsyncSync(fd);
 }finally{fs.closeSync(fd);}
 return {datasets:copyReportSource(state.datasets),records,arrays,rootEnd,size:at};
}
