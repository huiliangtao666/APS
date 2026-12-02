import {useEffect,useRef,useState} from 'react';
import {sendToChat,praetor} from './praetor-bridge';
import type {QueryApi} from './QueryReportsTypes';

type Members={workspaceId:string;source?:string;canManagePermissions:boolean;note?:string;items:{userId:string;name:string;role:'user'|'operator'}[]};
export function UserPermissions({api}:{api:QueryApi}){
 const dialog=useRef<HTMLDialogElement>(null),generation=useRef(0);
 const [data,setData]=useState<Members>(),[error,setError]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 useEffect(()=>praetor.onCommand('aps.permissions.rosterRefreshed',async()=>{if(dialog.current?.open)await load();return {refreshed:true};}),[api]);
 async function sync(){setError('');try{await sendToChat('请按照 APS 应用操作指南同步当前工作区 '+(data?.workspaceId||'APS-Test')+' 的成员名单。仅从平台读取并更新 server/data/auth/workspace-members.json，不改变用户角色、规则或代码。完成后调用 aps.permissions.rosterRefreshed 刷新显示。');setNotice('已请求工作区助手同步名单，完成后可点击“刷新名单”查看。');}catch(error){setError((error as Error).message);}}
 async function load(){const current=++generation.current;setError('');try{const result=await api('/user-permissions/members');if(current===generation.current)setData(result);}catch(error){if(current===generation.current)setError((error as Error).message);}}
 async function change(userId:string,role:string){if(busy||!data?.canManagePermissions)return;setBusy(true);setError('');try{await api('/user-permissions/members/role',{userId,role});await load();window.dispatchEvent(new Event('aps-permissions-updated'));}catch(error){setError((error as Error).message);}finally{setBusy(false);}}
 return <><button type="button" className="user-permissions-button" onClick={()=>{setData(undefined);dialog.current?.showModal();void load();}}>用户权限管理</button>
  <dialog ref={dialog} className="user-permissions-dialog" aria-label="用户权限管理" onClose={()=>{generation.current++;}}>
   <header><h2>用户权限管理</h2><button type="button" onClick={()=>dialog.current?.close()}>关闭</button></header>
   <p>普通用户可以使用 APS 的业务功能并调整计划；修改规则和代码需由运营用户审核处理。</p>
   {notice&&<p role="status">{notice}</p>}
   {error&&<p role="alert">{error} <button type="button" onClick={()=>void load()}>重试</button></p>}
   {!data&&!error&&<p role="status">正在读取当前工作区名单…</p>}
   {data&&<><p>当前工作区：{data.workspaceId} <button type="button" disabled={busy} onClick={()=>void load()}>刷新名单</button> <button type="button" disabled={busy} onClick={()=>void sync()}>通过工作区助手同步名单</button></p>{data.note&&<p role="status">{data.note}</p>}
    {!data.canManagePermissions&&<p>仅运营用户可以分配角色。</p>}
    <table><thead><tr><th>用户 ID</th><th>姓名</th><th>APS 角色</th></tr></thead><tbody>{data.items.map(item=><tr key={item.userId}><td>{item.userId}</td><td>{item.name}</td><td><select aria-label={item.userId+' 的角色'} disabled={busy||!data.canManagePermissions||data.source==='registered'} value={item.role} onChange={event=>void change(item.userId,event.target.value)}><option value="user">普通用户</option><option value="operator">运营用户</option></select></td></tr>)}</tbody></table>
    <p>新加入的工作区用户默认是普通用户。运营角色不会由工作区成员身份自动授予。</p>
   </>}
  </dialog>
 </>;
}
