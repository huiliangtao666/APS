import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
export const collaborationRoles=['APS-PM','APS-Dev','APS-Test','APS-Test2','APS-QA'];
const uuid=/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const terminal=new Set(['completed','failed','interrupted','cancelled']);
export function collaborationError(code,message,status=422){return Object.assign(Error(message),{code,status});}
const need=(ok,code,message,status)=>{if(!ok)throw collaborationError(code,message,status);};
export function createCollaborationState(dataDir){
 const dir=path.join(dataDir,'collaboration');fs.mkdirSync(dir,{recursive:true,mode:0o700});
 const filename=(kind,id)=>{need(uuid.test(id),'INVALID_ID','记录编号无效。');return path.join(dir,kind+'-'+id+'.json');};
 function read(kind,id){try{return JSON.parse(fs.readFileSync(filename(kind,id),'utf8'));}catch(e){if(e.code==='ENOENT')return;throw e;}}
 function save(kind,id,value){const target=filename(kind,id),tmp=target+'.'+randomUUID()+'.tmp';try{fs.writeFileSync(tmp,JSON.stringify(value),{flag:'wx',mode:0o600});fs.renameSync(tmp,target);}finally{fs.rmSync(tmp,{force:true});}return value;}
 function task(id,actor){const t=read('task',id);need(t&&t.actor===actor,'TASK_NOT_FOUND','未找到此协作任务。',404);return t;}
 return {
  task,
  tasks(actor){return fs.readdirSync(dir).filter(f=>/^task-.*[.]json$/.test(f)).map(f=>JSON.parse(fs.readFileSync(path.join(dir,f),'utf8'))).filter(t=>t.actor===actor).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));},
  createTask(body,actor){
   need(typeof body.text==='string'&&body.text.trim().length>0&&body.text.length<=4000,'TASK_TEXT','请填写不超过4000字的 APS 协作任务。');
   need(body.scope==='APS'&&Array.isArray(body.roles)&&body.roles.includes('APS-PM')&&body.roles.length>=2&&new Set(body.roles).size===body.roles.length&&body.roles.every(r=>collaborationRoles.includes(r)),'TASK_SCOPE','请选择 APS-PM 和至少一个已列出的 APS 角色。');
   const prior=read('task',body.id);
   if(prior){need(prior.actor===actor&&prior.text===body.text.trim()&&JSON.stringify(prior.roles)===JSON.stringify(body.roles),'TASK_CONFLICT','此请求编号已用于另一项任务。',409);return prior;}
   return save('task',body.id,{id:body.id,actor,scope:'APS',roles:body.roles,text:body.text.trim(),status:'awaiting_dispatch',createdAt:new Date().toISOString(),deliveries:[]});
  },
  handoff(id,actor){
   const t=task(id,actor);if(t.handoffRequestedAt||t.deliveries.length)return {task:t,sendAllowed:false};
   t.handoffRequestedAt=new Date().toISOString();return {task:save('task',id,t),sendAllowed:true};
  },
  recordDelivery(id,actor,delivery,verifiedBy='platform_read'){
   const t=task(id,actor);
   need(delivery&&typeof delivery.id==='string'&&/^dlv_[\da-f-]{36}$/i.test(delivery.id)&&t.roles.includes(delivery.targetWorkspaceId)&&['waiting','queued','executing','completed','failed','cancelled','interrupted'].includes(delivery.status),'DELIVERY_INVALID','平台任务编号、角色或状态无法核实。');
   need(typeof delivery.sourceWorkspaceId==='string'&&collaborationRoles.includes(delivery.sourceWorkspaceId),'DELIVERY_INVALID','任务来源不属于 APS 协作范围。');
   const prior=t.deliveries.find(d=>d.id===delivery.id);
   if(prior){need(prior.targetWorkspaceId===delivery.targetWorkspaceId&&prior.sourceWorkspaceId===delivery.sourceWorkspaceId,'DELIVERY_CONFLICT','平台任务身份发生变化。',409);if(terminal.has(prior.status)&&!terminal.has(delivery.status))return t;}
   const record={id:delivery.id,sourceWorkspaceId:delivery.sourceWorkspaceId,targetWorkspaceId:delivery.targetWorkspaceId,status:delivery.status,
    result:typeof delivery.result==='string'?delivery.result.slice(0,65536):null,updatedAt:delivery.updatedAt||new Date().toISOString(),verifiedBy};
   t.deliveries=[...t.deliveries.filter(d=>d.id!==record.id),record];
   const represented=new Set(t.deliveries.map(d=>d.targetWorkspaceId)),allRoles=t.roles.every(r=>represented.has(r));
   t.status=allRoles&&t.deliveries.every(d=>d.status==='completed')?'completed':t.deliveries.some(d=>['failed','cancelled','interrupted'].includes(d.status))?'needs_attention':'in_progress';
   t.updatedAt=new Date().toISOString();return save('task',id,t);
  },
  link(id){return read('link',id);},
  saveLink(id,value){return save('link',id,value);},
 };
}
