// Read-only navigation for the knowledge detail pane. Never fetch a supplied URL.
const repo='huiliangtao666/APS',origin='https://github.com',root=origin+'/'+repo;
const fail=(message,status=422)=>{throw Object.assign(Error(message),{code:'KNOWLEDGE_LINK',status});};
export function readerTarget(value){
 if(typeof value!=='string'||value.length>2000)fail('资料地址无效。');
 let url;try{url=new URL(value);}catch{fail('资料地址无效。');}
 if(url.origin!==origin||url.username||url.password)fail('此资料暂不支持内嵌阅读。');
 if(url.pathname==='/users/huiliangtao666/projects/2')return {kind:'project',item:url.searchParams.get('itemId')||undefined};
 let path;try{path=decodeURIComponent(url.pathname);}catch{fail('资料地址无效。');}
 if(!path.startsWith('/'+repo+'/'))fail('此资料不属于 APS 项目知识库。');
 const parts=path.slice(repo.length+2).split('/');
 const [kind,id,...rest]=parts;
 if(['issues','pull'].includes(kind)&&/^\d{1,8}$/.test(id)&&Number(id)>0&&rest.length===0)return {kind,number:id};
 if(kind==='issues'&&!id)return {kind:'issues'};
 if(kind==='commit'&&/^[a-f0-9]{40}$/.test(id)&&rest.length===0)return {kind,ref:id};
 if(['blob','tree'].includes(kind)&&(id==='main'||/^[a-f0-9]{40}$/.test(id))&&rest.every(p=>p&&p!=='.'&&p!=='..'&&!/[\\\x00-\x1f]/.test(p)))return {kind,ref:id==='main'?undefined:id,path:rest.join('/')};
 fail('此资料类型暂不支持内嵌阅读。');
}
export function createKnowledgeReader({request,source,content,preview,business,list,safePath}){
 return async function read(url){
  const target=readerTarget(url);
  if(target.kind==='project'){
   const result=await business('development');
   const selected=target.item&&result.items.find(row=>new URL(row.url).searchParams.get('itemId')===target.item);
   if(target.item&&!selected)fail('当前开发任务暂不可读取，请返回任务说明。',404);
   if(selected?.number)return read(root+'/issues/'+selected.number);
   if(selected)return {kind:'issue',title:selected.title,url,text:selected.description||selected.summary||'此任务暂无说明。',state:selected.status};
   return {kind:'directory',title:'开发任务',url,items:result.items.map(row=>({title:row.title,url:row.url,state:row.status})),note:result.note};
  }
  if(target.kind==='issues'&&!target.number){
   const result=await list('issues');
   return {kind:'directory',title:'项目问题',url,items:result.items.map(row=>({title:row.name,url:row.url,state:row.state})),note:result.limited?'当前显示最近 50 项问题。':undefined};
  }
  if(target.number){
   const row=await request(`/repos/${repo}/issues/${target.number}`);
   // Bound the response to the latest page and disclose that limit in the reader.
   const page=Math.max(1,Math.ceil((row.comments||0)/50));
   const comments=row.comments?await request(`/repos/${repo}/issues/${target.number}/comments?per_page=50&page=${page}`):[];
   return {kind:'issue',title:row.title,url:root+'/'+target.kind+'/'+target.number,text:row.body||'此记录暂无正文。',state:row.state==='closed'?'已关闭':'进行中',
    comments:[...comments].reverse().map(c=>({id:c.id,at:c.created_at,text:c.body||''})),note:page>1?'此处显示最新一页处理记录。':undefined};
  }
  if(target.kind==='commit'){
   const row=await request(`/repos/${repo}/commits/${target.ref}`);
   return {kind:'commit',title:row.commit?.message?.split('\n')[0]||'代码变更',url,text:row.commit?.message||'',items:(row.files||[]).filter(f=>/^(docs|src|server|qa|sample-data)\//.test(f.filename)).map(f=>({title:f.filename,url:root+'/blob/'+target.ref+'/'+f.filename,state:f.status}))};
  }
  if(target.path)safePath(target.path);
  const version=await source(target.ref);
  const canonical=root+'/'+target.kind+'/'+version.sha+(target.path?'/'+target.path:'');
  if(target.kind==='blob'){
   const result=await preview(target.path,version.sha);
   return {kind:'document',title:result.name,url:canonical,path:target.path,ref:version.sha,text:result.preview,format:/\.md$/i.test(target.path)?'markdown':/\.svg$/i.test(target.path)?'image-svg':'text',note:result.note};
  }
  const rows=target.path?await content(target.path,version.sha):await request(`/repos/${repo}/contents?ref=${version.sha}`);
  if(!Array.isArray(rows))fail('此位置不是资料目录。');
  return {kind:'directory',title:target.path?.split('/').at(-1)||'APS 项目资料',url:canonical,ref:version.sha,items:rows.filter(r=>['file','dir'].includes(r.type)).filter(r=>{try{safePath(r.path);return true;}catch{return false;}}).sort((a,b)=>(a.type==='dir'?0:1)-(b.type==='dir'?0:1)||a.name.localeCompare(b.name,'zh-CN')).map(r=>({title:r.name+(r.type==='dir'?'/':''),url:root+'/'+(r.type==='dir'?'tree':'blob')+'/'+version.sha+'/'+r.path}))};
 };
}
