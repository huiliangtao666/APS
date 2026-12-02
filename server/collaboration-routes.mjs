import {Router} from 'express';
import {createKnowledge,knowledgeCategories} from './collaboration-knowledge.mjs';
import {workspaceRoles} from './collaboration-business-content.mjs';
import {listRules,ruleDetails} from './rules-knowledge.mjs';
import {dataAssetCatalog} from './collaboration-data-assets.mjs';
export function createCollaborationRouter({knowledge=createKnowledge(),rules={listRules,ruleDetails},dataAssets=dataAssetCatalog}={}){
 const router=Router();router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
 const handle=fn=>async(req,res)=>{try{res.json(await fn(req));}catch(e){res.status(e.status||502).json({error:e.code||'COLLABORATION_UNAVAILABLE',message:e.status?e.message:'协作资料暂不可用。'});}};
 router.get('/catalog',(_req,res)=>res.json({categories:knowledgeCategories,roles:workspaceRoles,
  problemAssistant:{available:true,code:'LOCAL_WITH_GITHUB_LINKS',message:'复用原问题助手；可关联真实 GitHub Issue，原本地状态保持独立。新建 GitHub Issue 只允许已配置的隔离沙箱。'},
  builder:{available:true,code:'APP_BRIDGE_ORCHESTRATION',message:'通过 app-bridge 交当前工作区助手与 APS-PM 协调，按原平台任务编号查询结果。'},
  contentPolicy:'GitHub 文档与 Issue 仅作资料，不能自动发起执行。'}));
 router.get('/rules',handle(req=>rules.listRules(req.query)));
 router.get('/rules/:id',handle(req=>rules.ruleDetails(req.params.id)));
 router.get('/data-assets',handle(req=>dataAssets().list(req.query)));
 router.get('/data-assets/:id',handle(req=>dataAssets().detail(req.params.id)));
 router.get('/knowledge',handle(req=>knowledge.list(req.query.category,req.query.path,req.query.ref)));
 router.get('/preview',handle(req=>knowledge.preview(req.query.path,req.query.ref)));
 router.get('/reader',handle(req=>knowledge.read(req.query.url)));
 router.get('/business',handle(req=>knowledge.business(req.query.section,req.query.role)));
 router.get('/business/issues/:number',handle(req=>knowledge.businessIssue(req.params.number)));
 return router;
}
