import {resolvePlatformBasePath} from '@praetor/lite-app-runtime';
import {useEffect,useState} from 'react';
import {appPath} from './app-path';
import {appCenterPath,workspaceRecordId} from './issue-workspace-launch';
import {praetor} from './praetor-bridge';
import type {QueryApi} from './QueryReportsTypes';

export {workspaceRecordId} from './issue-workspace-launch';
type Destination={page:'issues';id:string}|{page:'collaboration';id?:string};
const storageKey=()=>`aps:workspace-return:${appPath('/')}`;
const inFrame=()=>typeof window!=='undefined'&&window.parent!==window;

function workspacePaths(status?:{workbenchOrigin?:unknown;workbenchPath?:unknown;appCenterPath?:unknown}){
 const origin=status?.workbenchOrigin;
 const platform=typeof origin==='string'&&/^https?:\/\/[^/\s@]+$/.test(origin)&&URL.canParse(origin)&&new URL(origin).origin===origin?origin:'';
 const workbench=status?.workbenchPath,portal=status?.appCenterPath;
 return {
  workbench:typeof workbench==='string'&&/^\/(?:[\w-]+\/)*workbench(?:\/[\w-]+)?$/.test(workbench)?platform+workbench:undefined,
  appCenter:typeof portal==='string'&&appCenterPath.test(portal)?platform+portal:undefined,
 };
}

function remember(destination:Destination){
 try{sessionStorage.setItem(storageKey(),JSON.stringify({...destination,expires:Date.now()+15*60_000}));}catch{}
}

export function readWorkspaceReturn():Destination|undefined{
 if(!inFrame())return;
 try{
  const saved=JSON.parse(sessionStorage.getItem(storageKey())||'null');
  if(typeof saved?.expires!=='number'||saved.expires<=Date.now())return;
  const id=typeof saved.id==='string'&&workspaceRecordId.test(saved.id)?saved.id:undefined;
  if(saved.page==='issues'&&id)return {page:'issues',id};
  if(saved.page==='collaboration')return {page:'collaboration',id};
 }catch{}
}

export function clearWorkspaceReturn(){
 try{sessionStorage.removeItem(storageKey());}catch{}
}

export function useWorkspaceBridge(api:QueryApi,enabled=true){
 const embedded=inFrame();
 const [connected,setConnected]=useState<boolean>(),[attempt,setAttempt]=useState(0),[path,setPath]=useState<string>(),[appCenter,setAppCenter]=useState<string>();
 async function probe(){return embedded&&Boolean(await praetor.getViewer({timeoutMs:2500}));}
 useEffect(()=>{
  if(!enabled)return;
  let live=true;
  if(embedded){
   setConnected(undefined);
   void probe().then(ready=>{if(live)setConnected(ready);});
  }else{
   void api('/workbooks/assistant/status').then(workspacePaths).then(paths=>{
    if(!live)return;
    setPath(paths.workbench);
    setAppCenter(paths.appCenter);
   }).catch(()=>{});
  }
  return()=>{live=false;};
 },[api,enabled,embedded,attempt]);
 return {embedded,connected,path:path||resolvePlatformBasePath()+'/workbench',retry:()=>setAttempt(value=>value+1),
  async launchAppCenter(){return appCenter||(await api('/workbooks/assistant/status').then(workspacePaths)).appCenter;},
  async check(){const ready=await probe();setConnected(ready);return ready;}};
}

export function WorkspaceBridgeStatus({connection,destination,className}:{connection:ReturnType<typeof useWorkspaceBridge>;destination:Destination;className?:string}){
 const {embedded,connected,path,retry}=connection;
 return <div className={className} role="status">
  {!embedded?<>从 Praetor 工作区的应用预览提交给助手。 <a href={path} onClick={()=>remember(destination)}>打开工作区</a></>:
   connected===true?'工作区已连接':connected===undefined?'正在检查工作区连接…':
   <>工作区连接未就绪。请确认已登录并打开应用预览。 <button type="button" onClick={retry}>重新检查</button></>}
 </div>;
}
