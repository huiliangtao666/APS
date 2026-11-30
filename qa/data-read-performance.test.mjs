import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {createWorkbookSnapshotReader} from '../server/workbook-snapshot-reader.mjs';
import {sourceHash,sourceJsonBytes,copyReportSource} from '../server/query-reports/source-copy.mjs';
import {createAnalysisRunReader} from '../server/schedule-ai-analysis.mjs';
import {workbookReadMetadata} from '../server/workbook-read-metadata.mjs';
import {createWorkbookStateIndex,writeWorkbookState} from '../server/workbook-state-index.mjs';
import {createWorkbookQueryReader,workbookQueryBoundContext} from '../server/workbook-query-report-context.mjs';

test('state index reads individual native runs and switches atomically on replacement',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aps-state-index-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'state.json'),next=file+'.next';
 const state={datasets:[{id:'数据',versions:[{version:1,fileHash:'F'}]}],previews:[{value:'😀\\\"\ud800{}'.repeat(60000)}],
  runs:[{id:'运行',datasetId:'数据',version:1,provenance:{fileHash:'F'},result:JSON.parse('{"__proto__":{"value":1},"n":1.234567890123456789}')}],
  optimizations:[{id:'对比',owner:'操作员',status:'completed',run:{datasetId:'数据'},candidates:[]}],records:[]};
 const index=createWorkbookStateIndex(file);
 fs.writeFileSync(file,JSON.stringify(state));
 assert.deepEqual(index.record('runs','运行'),state.runs[0]);
 assert.equal(index.metadata().runs[0].result,undefined);
 assert.equal(index.metadata().runs[0].provenance.fileHash,'F');
 assert.equal(index.entries('optimizations')[0].datasetId,'数据');
 index.record('runs','运行').result.__proto__.value=999;
 assert.equal(index.record('runs','运行').result.__proto__.value,1);
 state.runs[0].deletedAt='删除';
 const written=writeWorkbookState(next,state);fs.renameSync(next,file);index.install(written);
 assert.deepEqual(JSON.parse(fs.readFileSync(file,'utf8')),state);
 assert.equal(index.metadata().runs[0].deletedAt,'删除');
 assert.deepEqual(createWorkbookStateIndex(file).record('optimizations','对比'),state.optimizations[0]);
 fs.writeFileSync(next,'{"datasets":[],"previews":[1,],"runs":[]}');fs.renameSync(next,file);
 assert.throws(()=>index.metadata());
});

test('assistant result and audit are inserted atomically without reserializing unrelated state',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aps-append-run-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const records of [undefined,[],[{action:'existing'}]]){
  const file=path.join(dir,'state.json'),tmp=file+'.next';
  const initial={records,datasets:[{id:'D',versions:[]}],previews:[{marker:'保留😀'}],runs:[{id:'source',datasetId:'D'}],
   urgentPlans:[{id:'ledger'}],optimizations:[{id:'unrelated',run:{datasetId:'D'}}]};
  fs.writeFileSync(file,JSON.stringify(initial,null,2));
  const index=createWorkbookStateIndex(file);
  const a={id:'A',datasetId:'D',result:{value:'甲'}},b={id:'B',datasetId:'D',result:{value:'乙'}};
  index.appendRun(tmp,a,{action:'saved-a'});
  index.appendRun(tmp,b,{action:'saved-b'});
  assert.deepEqual(index.metadata().runs.map(r=>r.id),['B','A','source']);
  assert.deepEqual(index.record('runs','A'),a);
  assert.deepEqual(index.record('runs','B'),b);
  assert.deepEqual(index.record('urgentPlans','ledger'),{id:'ledger'});
  assert.deepEqual(index.record('optimizations','unrelated'),initial.optimizations[0]);
  assert.deepEqual(JSON.parse(fs.readFileSync(file)),{...initial,runs:[b,a,...initial.runs],records:[...(records??[]),{action:'saved-a'},{action:'saved-b'}]});
  assert.match(fs.readFileSync(file,'utf8'),/"marker": "保留😀"/);
 }
});

test('frozen report context is reused only while the source revision and actor match',()=>{
 const input={id:'D',version:1,dayZero:'2026-10-31',tables:{},mapping:{}};
 let revision='before',reads=0;
 const ctx={read:()=>({}),dataset:()=>{reads++;return input;},sourceRevision:()=>revision};
 const ref={datasetId:'D',version:1},reader=createWorkbookQueryReader(ctx);
 const first=reader(ref,'actor');
 assert.equal(reader(ref,'actor'),first);
 assert.equal(workbookQueryBoundContext(ctx,first.identity,'actor',reader),first);
 assert.equal(reads,1);
 assert.throws(()=>{first.input.version=9;},TypeError);
 assert.notEqual(reader(ref,'other'),first);
 input.mapping.changed=true;revision='after';
 assert.throws(()=>workbookQueryBoundContext(ctx,first.identity,'actor',reader),/CONTEXT_MISMATCH/);
 assert.equal(reads,3);
});

test('bounded JSON streaming is byte-identical across chunks, Unicode and provenance',()=>{
  const row=JSON.parse('{"__proto__":{"来源":"保留"},"2":2,"1":1}');
  const value={tables:{rows:Array.from({length:1200},(_,i)=>({...row,id:i,text:'来源😀\ud800\n"\\'.repeat(30),nested:[undefined,null,-0,NaN,Infinity]}))},sparse:new Array(700)};
  const text=JSON.stringify(value);
  assert.equal(sourceHash(value),createHash('sha256').update(text).digest('hex'));
  assert.equal(sourceJsonBytes(value),Buffer.byteLength(text));
  const copied=copyReportSource(value);assert.deepEqual(copied,value);
  assert.equal(Object.getPrototypeOf(copied.tables.rows[0]),Object.prototype);
  copied.tables.rows[0].__proto__.来源='changed';assert.equal(row.__proto__.来源,'保留');
});

test('snapshot reads isolate mutable callers, plans, P revisions and old frozen runs',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aps147-cache-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const put=(ref,v)=>fs.writeFileSync(path.join(dir,ref),gzipSync(JSON.stringify(v)));
  const read=createWorkbookSnapshotReader(dir),old={id:'plan-A',version:1,tables:{配置参数:[{value:'P1',source:'P'}]},mapping:{id:'mapping-A'}};
  put('frozen.gz',old);put('current.gz',old);put('other.gz',{...old,id:'plan-B'});
  assert.deepEqual(read('current.gz'),old);
  const dirty=read('current.gz');dirty.tables.配置参数[0].value='EDIT';dirty.mapping.id='other';
  assert.deepEqual(read('current.gz'),old);
  assert.equal(read('other.gz').id,'plan-B');
  // Same ref and byte length, replaced inode: metadata identity must invalidate.
  put('next.gz',{...old,tables:{配置参数:[{value:'P2',source:'P'}]}});
  fs.renameSync(path.join(dir,'next.gz'),path.join(dir,'current.gz'));
  assert.equal(read('current.gz').tables.配置参数[0].value,'P2');
  assert.deepEqual(read('frozen.gz'),old);
  put('version2.gz',{...old,version:2});assert.equal(read('version2.gz').version,2);
  fs.unlinkSync(path.join(dir,'current.gz'));assert.throws(()=>read('current.gz'),{code:'ENOENT'});
  fs.writeFileSync(path.join(dir,'current.gz'),'corrupt');assert.throws(()=>read('current.gz'));
  put('current.gz',old);assert.deepEqual(read('current.gz'),old);
  read.clear();assert.equal(read.stats().entries,0);assert.equal(read.stats().bytes,0);
});

test('snapshot cache is bounded under sustained reads and skips oversized sources',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aps147-bound-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const read=createWorkbookSnapshotReader(dir,{maxBytes:1024,maxEntries:2});
  for(let i=0;i<30;i++){
    const value={id:i,text:'x'.repeat(300)};fs.writeFileSync(path.join(dir,i+'.gz'),gzipSync(JSON.stringify(value)));
    assert.deepEqual(read(i+'.gz'),value);assert.deepEqual(read(i+'.gz'),value);
    assert.ok(read.stats().entries<=2);assert.ok(read.stats().bytes<=1024);
  }
  const big={id:'oversized',text:'x'.repeat(2000)};fs.writeFileSync(path.join(dir,'big.gz'),gzipSync(JSON.stringify(big)));
  const before=read.stats();assert.deepEqual(read('big.gz'),big);assert.equal(read.stats().entries,before.entries);assert.equal(read.stats().bytes,before.bytes);
});

test('atomic state saves, reopen and external writes invalidate plain JSON cache',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aps147-state-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'state.json'),read=createWorkbookSnapshotReader(dir,{compressed:false,maxEntries:1});
  assert.throws(()=>read('state.json'),{code:'ENOENT'});
  fs.writeFileSync(file,JSON.stringify({datasets:[{id:'A',version:1,ref:'P1'}],runs:[{id:'old',inputRef:'frozen'}]}));
  const next=read('state.json');next.datasets[0].ref='P2';next.datasets[0].version=2;
  assert.equal(read('state.json').datasets[0].version,1);
  fs.writeFileSync(file+'.tmp',JSON.stringify(next));fs.renameSync(file+'.tmp',file);
  assert.equal(read('state.json').datasets[0].ref,'P2');
  const reopened=createWorkbookSnapshotReader(dir,{compressed:false,maxEntries:1});
  assert.deepEqual(reopened('state.json'),next);assert.equal(read('state.json').runs[0].inputRef,'frozen');
  fs.writeFileSync(file,'{bad');assert.throws(()=>read('state.json'),SyntaxError);
});

test('metadata projection retains small detached navigation data from an oversized state and invalidates on replace',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aps-initial-meta-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const source={datasets:[{id:'D',versions:[{version:1,ref:'frozen.gz',readiness:{ready:true},parameterBindings:{rows:'x'.repeat(8000)}}]}],runs:[{id:'R',datasetId:'D',inputHash:'original',status:'completed',solver:{actual:'basic',stdout:'x'.repeat(1000)},result:{tasks:'x'.repeat(10000)}}],previews:[{payload:'x'.repeat(30000)}],records:[]};
 const file=path.join(dir,'state.json');fs.writeFileSync(file,JSON.stringify(source));let projections=0;
 const read=createWorkbookSnapshotReader(dir,{compressed:false,maxEntries:1,maxBytes:1024,project:s=>{projections++;return workbookReadMetadata(s);}});
 const first=read('state.json');assert.equal(first.datasets[0].versions[0].parameterBindings,undefined);assert.equal(first.runs[0].result,undefined);assert.equal(first.runs[0].solver.stdout,undefined);assert.equal(first.runs[0].inputHash,'original');
 first.runs[0].inputHash='dirty';first.datasets[0].versions[0].readiness.ready=false;
 assert.equal(read('state.json').runs[0].inputHash,'original');assert.equal(read('state.json').datasets[0].versions[0].readiness.ready,true);assert.equal(projections,1);assert.ok(read.stats().bytes<1024);
 source.runs[0].status='failed';fs.writeFileSync(file+'.tmp',JSON.stringify(source));fs.renameSync(file+'.tmp',file);assert.equal(read('state.json').runs[0].status,'failed');assert.equal(projections,2);
 fs.writeFileSync(file,'corrupt');assert.throws(()=>read('state.json'));fs.unlinkSync(file);assert.throws(()=>read('state.json'),{code:'ENOENT'});
});


test('analysis authority projection excludes oversized previews, retains exact runs and invalidates on deletion',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aps-analysis-runs-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'state.json'),source={previews:[{payload:'x'.repeat(40000)}],runs:[{id:'R',inputRef:'frozen.gz',inputHash:'I',resultHash:'H',status:'partial',result:{tasks:[{id:'T',start:1,end:2}],findings:[]},actor:'A'}]};
 fs.writeFileSync(file,JSON.stringify(source));
 const reader=createAnalysisRunReader(dir);
 const first=reader('state.json');assert.deepEqual(first.runs,source.runs);assert.equal(first.previews,undefined);
 first.runs[0].result.tasks[0].start=999;assert.equal(reader('state.json').runs[0].result.tasks[0].start,1);assert.equal(reader.stats().misses,1);assert.equal(reader.stats().hits,1);
 source.runs[0].deletedAt='now';fs.writeFileSync(file+'.next',JSON.stringify(source));fs.renameSync(file+'.next',file);
 assert.equal(reader('state.json').runs[0].deletedAt,'now');assert.equal(reader.stats().misses,2);assert.ok(reader.stats().bytes<1024);
});


test('streamed analysis index preserves native JSON values and rejects corrupt skipped previews',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aps-analysis-json-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'state.json');
 const read=createAnalysisRunReader(dir);
 const put=text=>{fs.writeFileSync(file+'.next',text);fs.renameSync(file+'.next',file);};

 // Build the escaped source with JSON.stringify, then keep explicit numeric lexemes.
 const source={previews:[{text:'😀文字\\汉字'.repeat(20000)}],runs:[JSON.parse('{"id":"原始","__proto__":{"来源":"保留"},"constructor":2,"number":1.234567890123456789,"nested":[null,true,false,{},[],1e400]}')],other:{runs:[1]}};
 put(JSON.stringify(source));assert.deepEqual(read('state.json'),{runs:JSON.parse(fs.readFileSync(file)).runs});assert.ok(Object.hasOwn(read('state.json').runs[0],'__proto__'));
 put('{"runs":[{"n":1.234567890123456789,"huge":1e400}],"previews":[1]}');assert.deepEqual(read('state.json').runs,JSON.parse(fs.readFileSync(file)).runs);
 put('{"runs":[1],"runs":[2],"other":true}');assert.deepEqual(read('state.json').runs,[2]);
 for(const broken of ['{"runs":[],"previews":[1,]}','{"runs":[],"previews":{"a":}}','{"runs":[]}false','{"runs":[]','{"other":[]}','{"runs":{},"other":[]}']){put(broken);assert.throws(()=>read('state.json'),undefined,broken);}
});
