import {appPath} from './app-path';

export const workspaceRecordId=/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
export const appCenterPath=/^(?:\/[\w-]+)*\/app\/[\w-]+\/?$/;
const appMount=/^((?:\/[\w-]+)*\/praetor-app\/\d+)\/(?:dev\/)?$/;
const issueHash='#aps-issue=';

export type IssueWorkspaceLaunch={id:string;requestId:string;recover:boolean};

export async function issueWorkspaceUrl(portal:string,{id,requestId,recover}:IssueWorkspaceLaunch){
 const url=new URL(portal,location.origin);
 const source=appPath('/');
 const mount=appMount.exec(source);
 if(!appCenterPath.test(url.pathname)||!mount)throw Error('APS 应用的工作区入口不可用。');
 if(source.endsWith('/dev/')){
  // App Center first mounts the published build, which restores the preview
  // in that frame. Check its support before saving a pending issue request.
  const status=new URL(mount[1]+'/api/workbooks/assistant/status',url.origin);
  let response;
  try{
   response=await fetch(status,{credentials:'include',cache:'no-store',signal:AbortSignal.timeout(5000)});
  }catch{throw Error('暂时无法核对应用中心的 APS 入口，请重试。');}
  if(response.status===401||response.status===403)throw Error('请登录有 APS 应用权限的 Praetor 账号后提交。');
  if(!response.ok)throw Error('暂时无法核对应用中心的 APS 入口，请重试。');
  const entry=await response.json().catch(()=>undefined);
  if(entry?.appCenterPath!==url.pathname)throw Error('应用中心的 APS 入口需更新后才能接收预览请求。');
 }
 const params=new URLSearchParams({'aps-issue':id,request:requestId,source});
 if(recover)params.set('recover','1');
 url.hash=params.toString();
 return url.href;
}

function launchFromHost(){
 if(typeof window==='undefined'||window.parent===window)return;
 try{
  const host=window.parent.location;
  if(!appCenterPath.test(host.pathname)||!host.hash.startsWith(issueHash))return;
  const params=new URLSearchParams(host.hash.slice(1));
  const id=params.get('aps-issue'),requestId=params.get('request'),source=params.get('source');
  if(!id||!requestId||!source||!workspaceRecordId.test(id)||!workspaceRecordId.test(requestId))return;
  const target=appMount.exec(source),current=appMount.exec(appPath('/'));
  if(!target||target[1]!==current?.[1])return;
  return {id,requestId,source,recover:params.get('recover')==='1'};
 }catch{
  // Cross-origin embeds have no access to the App Center handoff.
 }
}

export function restoreIssueWorkspaceRuntime(){
 const launch=launchFromHost();
 if(!launch||launch.source===appPath('/'))return false;
 const target=new URL(location.href);
 target.pathname=launch.source;
 location.replace(target);
 return true;
}

export function readIssueWorkspaceLaunch():IssueWorkspaceLaunch|undefined{
 const launch=launchFromHost();
 return launch?.source===appPath('/')?launch:undefined;
}

export function clearIssueWorkspaceLaunch(requestId:string){
 if(readIssueWorkspaceLaunch()?.requestId!==requestId)return;
 const {location,history}=window.parent;
 history.replaceState(history.state,'',location.pathname+location.search);
}
