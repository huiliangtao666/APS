// A path gets one owner even when a feature touches several business areas.
// Shared modules and future files use the runtime group when no feature owns them.
const featurePrefixes=[
 ['collaboration',['ai-collaboration','ontology','collaboration','issue']],
 ['ai',['assistant','workbook-assistant','schedule-ai','schedule-assistant']],
 ['daily',['daily','simulation-events','simulator','execution-panel','workbook-simulation','mock-ledger']],
 ['trials',['urgent','scenario','trial','workbook-drafts','b15-protection','execution-facts','execution-resource-ledger']],
 ['results',[
  'query-report','data-query','mps','report-panel','delivery-panel','delivery-assessment','downtime-shift-reason',
  'equipment-chart','equipment-layer','equipment-load','equipment-node','equipment-schedule','load-panel','material-risk',
  'result','timeline','workbook-analysis','workbook-delivery','workbook-equipment','workbook-node','workbook-query',
  'workbook-risk','workbook-task','workbook-report','workbook-run-view','workbook-result','workbook-view',
  'demand-task','inventory-view','personnel-tool-heat-map','scoped-report','run-result','capacity','schedule-capacity',
 ]],
 ['inputs',[
  'parameter','workbook-schema','workbook-library','workbook-runtime','workbook-bom','workbook-conversion','workbook-import',
  'workbook-preview','workbook-parse','workbook-read','workbook-state','workbook-snapshot','workbook-relation',
  'workbook-workbench','workbook-change','workbook-data','factory-calendar','factory-lines','csv','single-csv','input',
  'batch-panel','data-editor','bom','r21','material-parameter','minute-parameter','master-data','maintenance-dialog',
  'exchange','resource-workbench','original','stage-bindings','p1-topics','configuration-preview','data-defs',
  'orders','workbook-dates','tool-mapping-draft',
 ]],
 ['planning',[
  'planner','plan','workbook-plan','workbook-candidate','workbook-minute','workbook-model','workbook-optimization','workbook-run-deletion',
  'workbook-run-status','workbook-selection','workbook-supply','workbook-router','workbook-finding',
  'calculation','confirmation','independent-verification','verification','verify','solver','rule','run','staffing',
  'resource','personnel','policy','process','material-panel','task-linkage','business','r7','schedule',
  'b08-personnel','b12-changeover','b16-application','b16-sharing','batch-policy','changeover-application',
  'delivery-policy','expected-supply','inventory','joint','known-partial','line-scope','material-allocation',
  'minute-validity','pack-batch','physical-pools','problem-records','production-batches','scheduling-scope','timetable',
  'tool-validation','workbook-explanations','working-windows','workflow-task',
 ]],
];

const normalize=value=>value.replaceAll('-','').toLowerCase();
const features=featurePrefixes.map(([group,prefixes])=>[group,prefixes.map(normalize)]);
const supportingPaths=/^(?:docs|prototypes|qa|sample-data|tools)\/|^public\/(?:fr\d|knowledge\/)|(?:\.test\.|\.spec\.)/;

function codeGroup(path){
 if(supportingPaths.test(path))return 'support';
 const module=path.match(/^(?:src|server)\/(?:lib\/)?([^/]+)/)?.[1];
 if(module){
  const name=normalize(module);
  return features.find(([,prefixes])=>prefixes.some(prefix=>name.startsWith(prefix)))?.[0]||'platform';
 }
 return 'platform';
}

export function countCodeFiles(entries){
 const counts=new Map();
 for(const entry of entries){
  if(entry.type!=='blob'&&entry.type!=='commit')continue;
  const id=codeGroup(entry.path);
  counts.set(id,(counts.get(id)||0)+1);
 }
 return counts;
}
