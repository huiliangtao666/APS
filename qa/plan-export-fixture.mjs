import {dayBaseline,daySelection} from './urgent-day-fixture.mjs';
import {hash} from '../server/workbook-model.mjs';
import {workbookQueryContext} from '../server/workbook-query-report-context.mjs';
export function planExportFixture(){
 const {d,result}=dayBaseline();
 const run={id:'SYN-PLAN-EXPORT',datasetId:d.id,version:d.version,selection:daySelection,status:result.status,result,inputRef:'SYN-INPUT',inputHash:hash(d),resultHash:hash(result),provenance:{...result.source,dayZero:result.dayZero}};
 const state={datasets:[],runs:[run]},ctx={read:()=>state,dataset:()=>d,snapshot:()=>d,actorKey:()=> 'SYN',permission:()=> (_req,_res,next)=>next()};
 return {d,run,state,ctx,value:workbookQueryContext(ctx,{datasetId:d.id,version:d.version,runId:run.id},'SYN')};
}
