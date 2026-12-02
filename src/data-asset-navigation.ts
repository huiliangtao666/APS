import type {KnowledgeLink} from './KnowledgeReader';

export type AssetFilters={category:string;scope:string;kind:string;status:string;q:string;page:number;limit:number;facets:Record<string,string>};
export type AssetView={view:'list'}|{view:'detail';id:string}|{view:'graph'}|{view:'source';link:KnowledgeLink};
export type AssetLocation={filters:AssetFilters;target:AssetView;scrollTop:number};
export type AssetHistory={entries:AssetLocation[];index:number};
export const defaultAssetFilters:AssetFilters={category:'',scope:'',kind:'',status:'',q:'',page:1,limit:50,facets:{}};
export const initialAssetHistory:AssetHistory={entries:[{filters:defaultAssetFilters,target:{view:'list'},scrollTop:0}],index:0};
type Action={type:'open';target:AssetView;scrollTop:number}|{type:'back'|'forward'|'list';scrollTop:number}|{type:'filter';patch:Partial<AssetFilters>}|{type:'category';category:string;scrollTop:number}|{type:'reset'};
export function assetNavigation(state:AssetHistory,action:Action):AssetHistory{
 const current=state.entries[state.index];
 const entries=state.entries.map((entry,index)=>index===state.index&&'scrollTop' in action?{...entry,scrollTop:action.scrollTop}:entry);
 const push=(location:AssetLocation)=>({entries:[...entries.slice(0,state.index+1),location],index:state.index+1});
 if(action.type==='back'||action.type==='forward'){
  const index=state.index+(action.type==='back'?-1:1);
  return index<0||index>=entries.length?state:{entries,index};
 }
 if(action.type==='list'){
  for(let index=state.index;index>=0;index--)if(entries[index].target.view==='list')return {entries,index};
  return push({...current,target:{view:'list'},scrollTop:0});
 }
 if(action.type==='open')return push({...current,target:action.target,scrollTop:0});
 if(action.type==='category')return push({filters:{...current.filters,category:action.category,scope:'',kind:'',status:'',facets:{},page:1},target:{view:'list'},scrollTop:0});
 const filters=action.type==='filter'?{...current.filters,...action.patch}:{...defaultAssetFilters};
 return {entries:[...entries.slice(0,state.index),{filters,target:{view:'list'},scrollTop:0}],index:state.index};
}
