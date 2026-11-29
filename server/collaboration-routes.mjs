import {Router} from 'express';
import {createKnowledge,knowledgeCategories} from './collaboration-knowledge.mjs';
export function createCollaborationRouter({knowledge=createKnowledge()}={}){
 const router=Router();router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
 const handle=fn=>async(req,res)=>{try{res.json(await fn(req));}catch(e){res.status(e.status||502).json({error:e.code||'COLLABORATION_UNAVAILABLE',message:e.status?e.message:'协作资料暂不可用。'});}};
 router.get('/catalog',(_req,res)=>res.json({categories:knowledgeCategories,
  problemAssistant:{available:true,code:'LOCAL_ISSUES_ONLY',message:'复用 APS-Test2 本地问题跟踪与 AI 问题处理助手。尚无 GitHub Issue 关联与写入接口；本地问题状态不等于 GitHub 状态。'},
  builder:{available:false,code:'APS_DISPATCH_CONTRACT_MISSING',message:'尚未取得此应用允许的 APS 角色及正式任务派发、状态、结果接口。'},
  contentPolicy:'GitHub 文档与 Issue 仅作资料，不能自动发起执行。'}));
 router.get('/knowledge',handle(req=>knowledge.list(req.query.category,req.query.path,req.query.ref)));
 router.get('/preview',handle(req=>knowledge.preview(req.query.path,req.query.ref)));
 return router;
}
