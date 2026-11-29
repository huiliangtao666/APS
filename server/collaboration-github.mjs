import {collaborationError} from './collaboration-state.mjs';
export const productionRepository='huiliangtao666/APS';
const repoPattern=/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
export function createCollaborationGitHub({env=process.env,fetcher=fetch}={}){
 const sandbox=repoPattern.test(env.APS_COLLABORATION_GITHUB_SANDBOX||'')&&env.APS_COLLABORATION_GITHUB_SANDBOX.toLowerCase()!==productionRepository.toLowerCase()?env.APS_COLLABORATION_GITHUB_SANDBOX:null;
 async function request(repository,suffix,body){
  if(!repoPattern.test(repository)||body&&repository!==sandbox)throw collaborationError('GITHUB_WRITE_SCOPE','仅允许在已配置的隔离 GitHub 沙箱提报。',503);
  let response;
  try{response=await fetcher('https://api.github.com/repos/'+repository+suffix,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(12000),headers:{Accept:'application/vnd.github+json','User-Agent':'APS-collaboration','X-GitHub-Api-Version':'2022-11-28',...(env.GITHUB_TOKEN?{Authorization:'Bearer '+env.GITHUB_TOKEN}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});}
  catch{throw collaborationError(body?'GITHUB_SUBMISSION_UNCERTAIN':'GITHUB_UNAVAILABLE',body?'提报回执暂未收到，请核对原请求，勿重复创建。':'GitHub 暂不可用。',502);}
  if(!response.ok)throw collaborationError('GITHUB_'+response.status,'GitHub 未接受本次操作，请核对原入口。',502);
  return response.json();
 }
 function identity(issue,repository){
  if(!issue||issue.pull_request||!Number.isInteger(issue.number)||!Number.isInteger(issue.id)||!['open','closed'].includes(issue.state)||issue.html_url!==`https://github.com/${repository}/issues/${issue.number}`)throw collaborationError('GITHUB_IDENTITY','GitHub Issue 身份无法核实。',502);
  return {repository,id:issue.id,nodeId:issue.node_id,number:issue.number,url:issue.html_url,title:issue.title,state:issue.state,updatedAt:issue.updated_at,checkedAt:new Date().toISOString()};
 }
 return {
  capabilities(){return {sandbox,canCreate:Boolean(sandbox&&env.GITHUB_TOKEN),productionReadOnly:true};},
  async get(number,repository=productionRepository){
   if(repository!==productionRepository&&repository!==sandbox||!Number.isInteger(number)||number<1)throw collaborationError('GITHUB_REFERENCE','GitHub Issue 编号或资料库无效。');
   return identity(await request(repository,'/issues/'+number),repository);
  },
  async create({title,body,localId}){
   if(!sandbox||!env.GITHUB_TOKEN)throw collaborationError('GITHUB_SANDBOX_REQUIRED','尚未配置可写 GitHub 沙箱；生产问题库保持只读。',503);
   return identity(await request(sandbox,'/issues',{title,body:body+'\n\n<!-- aps-local-issue:'+localId+' -->'}),sandbox);
  },
  async recover(number,localId){
   if(!sandbox||!Number.isInteger(number)||number<1)throw collaborationError('GITHUB_REFERENCE','请提供原沙箱 Issue 编号。');
   const issue=await request(sandbox,'/issues/'+number);
   if(!String(issue.body||'').includes('<!-- aps-local-issue:'+localId+' -->'))throw collaborationError('GITHUB_CORRELATION','此 Issue 未包含原提报身份，关联未覆盖。',409);
   return identity(issue,sandbox);
  },
 };
}
