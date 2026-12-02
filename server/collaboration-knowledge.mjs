// Fixed repository, read-only GitHub adapter. Repository text never becomes instructions.
import {createHash} from 'node:crypto';
import {createBusinessRecords} from './collaboration-records.mjs';
import {createKnowledgeReader} from './collaboration-reader.mjs';
const repo='huiliangtao666/APS', api='https://api.github.com';
export const knowledgeCategories=[
 {id:'requirements',label:'需求设计',path:'docs/requirements',entry:'docs/requirements/active-baseline.json'},
 {id:'code',label:'代码',path:'src'},
 {id:'data',label:'数据',path:'sample-data'},
 {id:'scenarios',label:'验证场景',path:'qa'},
 {id:'issues',label:'问题',url:`https://github.com/${repo}/issues`},
 {id:'tracking',label:'跟踪',url:'https://github.com/users/huiliangtao666/projects/2'},
];
function fail(code,message,status=502){throw Object.assign(Error(message),{code,status});}
export function safeKnowledgePath(value){
 if(typeof value!=='string'||value.length>600||value.includes('\\')||value.split('/').some(x=>!x||x==='.'||x==='..')||
  !/^(?:(src|server|sample-data|qa|docs)(\/|$)|public\/prototypes(\/|$)|[^/]+\.md$)/i.test(value)||/[\x00-\x1f]/.test(value))fail('KNOWLEDGE_PATH','请选择仓库目录中的资料。',422);
 return value;
}
export function createKnowledge({fetcher=fetch,token=process.env.GITHUB_TOKEN}={}){
 const cache=new Map(),pending=new Map();
 async function request(route,body){
  const key=route+JSON.stringify(body||'');
  const saved=cache.get(key);if(saved&&saved.until>Date.now())return saved.data;
  if(pending.has(key))return pending.get(key);
  const task=(async()=>{
   let response;
   try{response=await fetcher(api+route,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(12000),
    headers:{Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'APS-knowledge',...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});}
   catch{fail('GITHUB_UNAVAILABLE','GitHub 暂时不可用，请稍后刷新。');}
   if(!response.ok)fail('GITHUB_'+response.status,response.status===404?'GitHub 资料不存在或当前不可读取。':response.status===403||response.status===429?'GitHub 资料暂不可读取，可能达到接口额度或未获读取许可。':'GitHub 资料读取失败。');
   const data=await response.json();
   if(data.errors?.length)fail('PROJECT_UNAVAILABLE','Project 2 当前不可读取，请使用 GitHub 原入口。');
   if(cache.size>=200)cache.delete(cache.keys().next().value);
   cache.set(key,{data,until:Date.now()+(route.includes('/commits/')?30000:60000)});return data;
  })();pending.set(key,task);try{return await task;}finally{pending.delete(key);}
 }
 async function source(ref){
  if(ref!==undefined&&!/^[a-f0-9]{40}$/.test(ref))fail('KNOWLEDGE_VERSION','资料版本须为完整 Git SHA。',422);
  const commit=await request(`/repos/${repo}/commits/${ref||'main'}`);
  return {repo,sha:commit.sha,at:commit.commit?.committer?.date,url:`https://github.com/${repo}/commit/${commit.sha}`,observedAt:new Date().toISOString()};
 }
 async function content(path,sha){
  safeKnowledgePath(path);return request(`/repos/${repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${sha}`);
 }
 function record(row,sha){return {id:row.path,name:row.name,path:row.path,kind:row.type==='dir'?'directory':'file',size:row.size,blobSha:row.sha,
  url:`https://github.com/${repo}/${row.type==='dir'?'tree':'blob'}/${sha}/${row.path.split('/').map(encodeURIComponent).join('/')}`};}
 async function list(category,path,ref){
  const selected=knowledgeCategories.find(x=>x.id===category);if(!selected)fail('KNOWLEDGE_CATEGORY','资料分类不存在。',422);
  const version=await source(ref);
  if(category==='issues'){
   if(path)fail('KNOWLEDGE_PATH','问题目录不接受文件路径。',422);
   const rows=await request(`/repos/${repo}/issues?state=all&per_page=50&sort=updated&direction=desc`);
   return {source:{...version,live:true},items:rows.filter(x=>!x.pull_request).map(x=>({id:String(x.number),name:`#${x.number} ${x.title}`,kind:'issue',state:x.state,url:x.html_url,updatedAt:x.updated_at,preview:x.body?.slice(0,65536)||'',previewTruncated:(x.body?.length||0)>65536})),limited:rows.length===50};
  }
  if(category==='tracking'){
   if(path)fail('KNOWLEDGE_PATH','Project 2 不接受文件路径。',422);
   if(!token)fail('PROJECT_TOKEN_MISSING','Project 2 实时内容需要服务端 GitHub 读取连接，请使用原入口。',503);
   const data=await request('/graphql',{query:'query { user(login:"huiliangtao666") { projectV2(number:2) { id title url items(first:50) { nodes { id fieldValues(first:20) { nodes { ... on ProjectV2ItemFieldSingleSelectValue { name field { ... on ProjectV2SingleSelectField { name } } } } } content { ... on Issue { number title url state } ... on DraftIssue { title } } } pageInfo { hasNextPage } } } } }'});
   const project=data.data?.user?.projectV2;
   if(!project||project.id!=='PVT_kwHOFM9WU84BpE1c')fail('PROJECT_UNAVAILABLE','Project 2 身份无法核实，请使用原入口。');
   return {source:{...version,live:true,projectId:project.id,url:project.url},items:project.items.nodes.map(x=>({id:x.id,name:x.content?`${x.content.number?'#'+x.content.number+' ':''}${x.content.title}`:'未提供条目内容',kind:'tracking',state:x.fieldValues.nodes.find(f=>f.field?.name==='Status')?.name||'状态未提供',url:x.content?.url||project.url,preview:JSON.stringify(x.fieldValues.nodes.filter(f=>f.name).map(f=>({field:f.field.name,value:f.name})),null,2)})),limited:project.items.pageInfo.hasNextPage};
  }
  const target=path||selected.path;
  if(target!==selected.path&&!target.startsWith(selected.path+'/'))fail('KNOWLEDGE_PATH','文件不属于当前资料分类。',422);
  const rows=await content(target,version.sha);
  if(!Array.isArray(rows))fail('KNOWLEDGE_DIRECTORY','请选择目录。',422);
  let baseline;
  if(category==='requirements'&&!path){
   const file=await content(selected.entry,version.sha);
   try{const pointer=JSON.parse(Buffer.from(file.content,'base64').toString('utf8'));baseline={id:pointer.baseline_id,version:pointer.version,path:pointer.baseline_path,readmePath:pointer.readme_path};}
   catch{fail('BASELINE_UNAVAILABLE','当前基线指针不可解析，请查看 GitHub 原件。');}
   if(baseline.path)safeKnowledgePath('docs/requirements/'+baseline.path);
  }
  const items=rows.filter(x=>['dir','file'].includes(x.type)).map(x=>record(x,version.sha)).sort((a,b)=>(a.kind==='directory'?0:1)-(b.kind==='directory'?0:1)||a.name.localeCompare(b.name,'zh-CN'));
  return {source:version,path:target,items,baseline,limited:rows.length>=1000};
 }
 async function preview(path,ref){
  if(!ref)fail('KNOWLEDGE_VERSION','请先选择资料版本。',422);
  const version=await source(ref),file=await content(path,version.sha);
  if(file.type!=='file')fail('KNOWLEDGE_FILE','请选择普通文件。',422);
  const meta={source:version,...record(file,version.sha)};
  if(file.size>1048576||!/[.](md|txt|json|csv|mjs|cjs|js|ts|tsx|css|html|py|sh|yml|yaml|svg)$/i.test(path))return {...meta,preview:null,note:'此文件暂不支持内嵌阅读（支持 1 MB 以内的文本文件）。请返回选择其他资料。'};
  if(file.encoding!=='base64'||typeof file.content!=='string')fail('KNOWLEDGE_CONTENT','GitHub 未提供可预览文本。');
  const bytes=Buffer.from(file.content,'base64');return {...meta,preview:bytes.toString('utf8'),sha256:createHash('sha256').update(bytes).digest('hex')};
 }
 const records=createBusinessRecords({request,content,source,projectAccess:Boolean(token)});
 const read=createKnowledgeReader({request,source,content,preview,list,business:records.business,safePath:safeKnowledgePath});
 return {list,preview,source,read,...records};
}
