import {businessContent,developmentSummaries,workspaceRoles} from './collaboration-business-content.mjs';
import {extraValidationEntries} from './collaboration-validation-content.mjs';
import {countCodeFiles} from './collaboration-code-inventory.mjs';

const repo='huiliangtao666/APS';
const projectUrl='https://github.com/users/huiliangtao666/projects/2';
const roleNames=workspaceRoles.map(role=>role.id);
const states={Done:'已完成','In progress':'进行中','In review':'待复核',Todo:'待处理',Backlog:'待安排'};
const issuePrefix=/^\s*(?:\[Issue Log\]|\[今日问题\s|\[用户优化\]|\[UAT[_ -]ISSUE\])/i;
const developmentPrefix=/^\s*(?:\[(?:CR|功能增量|需求开发|开发任务)\]|(?:\[[^\]\n]+\]\s*)*(?:FR-\d{3}|BR-\d{2}|CR-[A-Z0-9-]+)\b)/i;
const title=value=>String(value||'').replace(/^(?:\s*\[[^\]\n]+\])+\s*/,'').replace(/^CR-[A-Z0-9-]+\s+/,'').trim();
const latestFirst=(a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||''));
const fail=(message,status=422)=>{throw Object.assign(Error(message),{status});};
const readme=(label,path)=>({label,url:`https://github.com/${repo}/blob/main/${path}`});
const isLog=(row,archive)=>archive.has(row.number)||issuePrefix.test(row.title);
const isDevelopment=(row,archive)=>row?.title&&!isLog(row,archive)&&developmentPrefix.test(row.title);
const projectQuery=`query($cursor:String) {
 user(login:"huiliangtao666") { projectV2(number:2) { id items(first:50,after:$cursor) {
  pageInfo { hasNextPage endCursor }
  nodes { id createdAt updatedAt fieldValues(first:20) { nodes {
   ... on ProjectV2ItemFieldSingleSelectValue { name field { ... on ProjectV2SingleSelectField { name } } }
   ... on ProjectV2ItemFieldTextValue { text field { ... on ProjectV2Field { name } } }
  } } content { ... on Issue { number title url body createdAt } ... on DraftIssue { title body createdAt } } }
 } } }
}`;

function issueCard(row){
 const currentHeading=(row.body||'').split('\n').find(line=>/^##\s*当前(?:核收|状态|执行)/.test(line));
 const stateText=(row.body||'').match(/\*\*状态[：:]\s*OPEN\s*\/\s*(部分完成)/i)?.[1];
 const status=row.state==='closed'?(row.state_reason==='completed'?'已完成':'已关闭'):stateText||(currentHeading&&/In progress|进行中/i.test(currentHeading)?'进行中':'待处理');
 return {id:String(row.number),number:row.number,title:title(row.title),url:row.html_url,
  status,createdAt:row.created_at,updatedAt:row.updated_at};
}
function assignedRoles(row){
 const names=row.assignees?.map(person=>person.login.toLowerCase())||[];
 return roleNames.filter(role=>names.includes(role.toLowerCase())||new RegExp(
  `(?:负责人|实施主责|[Oo]wner)\\s*[:：]\\s*${role}\\b|(?:唯一|由|交 )${role}\\s*(?:负责|构建)|${role}\\s*是[^\\n。]{0,24}(?:[Oo]wner|负责人)`,
 ).test(row.body||''));
}

export function createBusinessRecords({request,content,source,projectAccess}){
 async function jsonFile(path,sha){return JSON.parse(Buffer.from((await content(path,sha)).content,'base64').toString('utf8'));}
 async function issueRows(){
  const all=[];
  for(let page=1;page<=4;page++){
   const rows=await request(`/repos/${repo}/issues?state=all&per_page=100&sort=created&direction=desc&page=${page}`);
   all.push(...rows.filter(row=>!row.pull_request));
   if(rows.length<100)return {all,limited:false};
  }
  return {all,limited:true};
 }
 async function logArchive(){
  const {sha}=await source();
  const entries=await content('docs/issue-log',sha);
  const snapshots=await Promise.all(entries.filter(row=>row.type==='dir'&&/^\d{4}-\d\d-\d\d$/.test(row.name))
   .map(row=>jsonFile(row.path+'/issues.json',sha).catch(error=>{if(error.code==='GITHUB_404')return [];throw error;})));
  return new Map(snapshots.flat().filter(row=>Number.isInteger(row.number)).map(row=>[row.number,row]));
 }
 async function listIssues(){
  const [{all,limited},archive]=await Promise.all([issueRows(),logArchive()]);
  return {items:all.filter(row=>isLog(row,archive)).sort((a,b)=>b.number-a.number).map(issueCard),limited,
   links:[{label:'Issue Log 归档',url:`https://github.com/${repo}/tree/main/docs/issue-log`}]};
 }
 async function businessIssue(number){
  if(typeof number!=='string'||!/^\d{1,8}$/.test(number)||Number(number)<1)fail('请选择问题编号。');
  const [row,archive]=await Promise.all([request(`/repos/${repo}/issues/${number}`),logArchive()]);
  if(row.pull_request||!isLog(row,archive))fail('此记录不属于 Issue Log。',404);
  const entry=archive.get(Number(number));
  const comments=row.comments?await request(`/repos/${repo}/issues/${number}/comments?per_page=12&page=${Math.ceil(row.comments/12)}`):[];
  return {...issueCard(row),description:(entry?.content&&entry.content!=='继续'?entry.content:row.body||'').slice(0,16000),
   resolution:(entry?.solution||entry?.completion_scope||'').slice(0,12000),
   comments:comments.filter(comment=>comment.body).slice(-6).reverse().map(comment=>({id:comment.id,at:comment.created_at,text:comment.body.slice(0,5000)}))};
 }
 async function addProjectCards(items,archive,issueByNumber){
  const {sha}=await source();
  const register=await jsonFile('docs/requirements/current-register.json',sha).catch(()=>({requirements:[]}));
  const canonical=new Map(register.requirements.filter(record=>record.canonical?.item_id).map(record=>[record.canonical.item_id,record]));
  let cursor=null;
  let limited=false;
  for(let page=0;page<4;page++){
   const result=await request('/graphql',{query:projectQuery,variables:{cursor}});
   const project=result.data?.user?.projectV2;
   if(project?.id!=='PVT_kwHOFM9WU84BpE1c')fail('开发任务来源暂不可用。',503);
   for(const card of project.items.nodes){
    const entry=card.content;
     const registered=canonical.get(card.id);
     if(!entry?.title||isLog(entry,archive)||!registered&&!isDevelopment(entry,archive)||entry.number&&!entry.url?.startsWith(`https://github.com/${repo}/issues/`))continue;
    const fields=card.fieldValues.nodes;
    const rawStatus=fields.find(field=>field.field?.name==='Status')?.name;
    const owners=fields.filter(field=>/^(Owner|Agent|负责人|实施负责人)$/i.test(field.field?.name||'')).map(field=>field.text||field.name||'').join(' ');
    const id=entry.number?'issue-'+entry.number:card.id;
    const previous=items.get(id);
    const roles=new Set([...owners.split(/[\s、,，;；]+/),...assignedRoles(issueByNumber.get(entry.number)||entry)]);
     items.set(id,{id,number:entry.number,title:registered?.title||title(entry.title),meta:registered?.id,...developmentSummaries[entry.number],status:states[rawStatus]||rawStatus||'待核实',
     description:(entry.body||previous?.description||registered?.text||'').slice(0,20000),updatedAt:card.updatedAt,createdAt:previous?.createdAt||entry.createdAt||card.createdAt,
     roles:roleNames.filter(role=>roles.has(role)),source:'Project 2',url:`${projectUrl}?pane=issue&itemId=${encodeURIComponent(card.id)}`});
   }
   limited=project.items.pageInfo.hasNextPage;
   if(!limited)break;
   cursor=project.items.pageInfo.endCursor;
  }
  return limited;
 }
 async function development(){
  const [{all,limited},archive]=await Promise.all([issueRows(),logArchive()]);
  const issues=all.filter(row=>isDevelopment(row,archive)).map(row=>({...issueCard(row),...developmentSummaries[row.number],id:'issue-'+row.number,
   description:(row.body||'').slice(0,20000),roles:assignedRoles(row),source:'GitHub 需求或变更单'}));
  const links=[{label:'打开开发任务原表',url:projectUrl}];
  if(projectAccess){
   try{
    const items=new Map(issues.map(item=>[item.id,item]));
    const projectLimited=await addProjectCards(items,archive,new Map(all.map(row=>[row.number,row])));
    return {items:[...items.values()].sort(latestFirst),limited:limited||projectLimited,links};
   }catch{/* The public development tickets still have their own statuses. */}
  }
  return {items:issues.sort(latestFirst),limited,note:'暂未取得 Project 2 的实时状态。这里展示 GitHub 需求与变更单的状态。',links};
 }
 async function agentTasks(role){
  if(!roleNames.includes(role))fail('请选择项目角色。');
  const [current,{sha}]=await Promise.all([development(),source()]);
  const handoffs=await jsonFile('docs/requirements/operations/handoff-receipts.json',sha);
  const history=[];
  for(const event of handoffs.events||[]){
   if(event.source!==role||event.state!=='PROCESSED'||!event.audit_url?.startsWith(`https://github.com/${repo}/`))continue;
   for(const outcome of (Array.isArray(event.outcomes)?event.outcomes:[event.outcomes])){
    if(!outcome?.requirement)continue;
    history.push({id:event.event_key+'-'+outcome.requirement,title:`${outcome.requirement} · ${event.type==='DEV_DELIVERED'?'开发交付':'结果核对'}`,
     status:'已完成',description:'本次交接已核收。原任务状态：'+(states[outcome.after]||outcome.after||'见原记录')+'。',
     updatedAt:event.processed_at,url:event.audit_url,source:'已核收的历史交接'});
   }
  }
  return {...current,items:[...current.items.filter(item=>item.roles.includes(role)),...history].sort(latestFirst)};
 }
 function numbered(page){
  const oldestFirst=(a,b)=>(Date.parse(a.createdAt||a.updatedAt)||0)-(Date.parse(b.createdAt||b.updatedAt)||0)||
   (a.number||0)-(b.number||0);
  return {...page,items:[...page.items].sort(oldestFirst).map((item,index)=>({...item,sequence:index+1})).reverse()};
 }
 async function codeOverview(items){
  let sha;
  try{
   ({sha}=await source());
   const tree=await request(`/repos/${repo}/git/trees/${sha}?recursive=1`);
   if(tree.truncated||!Array.isArray(tree.tree))throw Error('incomplete tree');
   const counts=countCodeFiles(tree.tree);
   const total=[...counts.values()].reduce((sum,count)=>sum+count,0);
   return {items:items.map(item=>({...item,fileCount:counts.get(item.id)||0})),
    note:`按业务功能归纳 Git main 的全部 ${total} 项文件。各类下方可查相关任务、变更和实现记录。`,
    links:[{label:'Git main 完整目录',url:`https://github.com/${repo}/tree/${sha}`}]};
  }catch{
   return {items,note:'Git 文件数暂未取到，完整范围见 Git main 原目录。',
    links:[{label:'Git main 完整目录',url:`https://github.com/${repo}/tree/${sha||'main'}`}]};
  }
 }
 async function business(section,role){
  if(Object.hasOwn(businessContent,section)){
   const content=section==='scenarios'?[...businessContent[section].map(item=>({...item,validationKind:'scenario'})),...extraValidationEntries]:businessContent[section];
   const items=content.map(item=>({...item,links:item.links.map(link=>link.path?readme(link.label,link.path):link)}));
   return numbered(section==='code'?await codeOverview(items):{items});
  }
  if(section==='issues')return numbered(await listIssues());
  if(section==='development')return numbered(await development());
  if(section==='agents')return agentTasks(role);
  fail('请选择项目知识分类。');
 }
 return {business,businessIssue};
}
