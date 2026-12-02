import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import express from 'express';
import {createRulesLibrary} from '../server/rules-library.mjs';
import {createCollaborationRouter} from '../server/collaboration-routes.mjs';
import {assistantReply,assistantInstruction} from '../server/workbook-assistant-contract.mjs';

function fixture(t){
 const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'aps-rules-library-'));t.after(()=>fs.rmSync(dataDir,{recursive:true,force:true}));
 return {dataDir,library:createRulesLibrary({dataDir}),file:path.join(dataDir,'rules-knowledge','confirmed-changes.json')};
}
const change=(extra={})=>({action:'create',title:'仅在指定测试班次内优先安排同品需求。',description:['在指定班次内先尝试同品连续生产，但仍满足物料、资源、交付与冻结保护。'],
 examples:['若两笔同品需求均在本班次适用，可先尝试相邻处理，仍分别检查资源和交付。'],scope:'仅适用于已确认的指定测试班次，不覆盖其他场景。',rationale:'用户希望减少本场景中的无谓换型。',impact:'同品顺序可能变化，现有生产计划不自动改变。',acceptance:['相同数据比较清洗占用，并核对未排和交付不恶化。'],conflictsWith:[],...extra});
const approval=()=>({id:randomUUID(),proposalId:randomUUID(),actor:'issuer#planner',name:'planner',role:'admin',confirmedAt:new Date().toISOString(),workspaceId:'APS-Test'});
function proposal(library,changes){const snapshot=library.snapshot();return {rulesRevision:snapshot.revision,ruleChanges:library.normalizeChanges(changes,snapshot.revision)};}

test('analysis does not write; explicit confirmation revises, creates and keeps scenario variants with history',t=>{
 const {library,file}=fixture(t),original=library.snapshot().rules[0];
 const p=proposal(library,[change({action:'revise',ruleId:original.id,title:'本场景的参与需求必须明确并逐笔保留来源。'}),
  change({action:'variant',ruleId:original.id,title:'另一场景允许单独评估额外需求但不混入原计划。',conflictResolution:'原规则继续用于正式运行；本条仅用于隔离演练，两个场景分别使用。'}),change()]);
 assert.equal(fs.existsSync(file),false);assert.equal(library.ruleDetails(original.id).title,original.title);
 const receipt=library.applyChanges(p,approval());assert.equal(receipt.affectedRules.length,3);
 assert.equal(library.listRules().total,84);assert.deepEqual(library.listRules({order:'desc',limit:2}).items.map(rule=>rule.number),[86,85]);
 const revised=library.ruleDetails(original.id);assert.equal(revised.title,p.ruleChanges[0].title);assert.equal(revised.revisions[0].title,original.title);assert.deepEqual(revised.examples,p.ruleChanges[0].examples);
 assert.equal(revised.maturity.level,'L1');assert.equal(revised.maturity.provisional,false);assert.equal(revised.maturity.scenarios.length,0);
 const variant=library.ruleDetails(receipt.affectedRules[1].id);assert.equal(variant.approval.relatedRuleId,original.id);assert.match(variant.conflictResolution,/两个场景/);
 assert.equal(variant.conflictRules[0].title,original.title);
 const reopened=createRulesLibrary({dataDir:path.dirname(path.dirname(file))});assert.equal(reopened.listRules().total,84);
 assert.equal(reopened.ruleDetails(original.id).approval.proposalId,receipt.proposalId);
});

test('stale proposals, missing conflict scopes and unapproved writes fail without changing saved rules',t=>{
 const {library,file}=fixture(t),old=proposal(library,[change()]),first=library.snapshot().rules[0];
 assert.throws(()=>library.normalizeChanges([change({action:'variant',ruleId:first.id})],old.rulesRevision),/冲突处理/);
 assert.throws(()=>library.normalizeChanges([change({action:'revise',ruleId:'B-00000000000000'})],old.rulesRevision),/不存在/);
 assert.throws(()=>library.normalizeChanges(undefined,old.rulesRevision),/变更明细/);
 assert.throws(()=>library.applyChanges(old,{...approval(),role:'member'}),/明确确认/);assert.equal(fs.existsSync(file),false);
 assert.throws(()=>library.normalizeChanges([change({examples:[]})],old.rulesRevision),/业务例子/);
 assert.throws(()=>library.normalizeChanges([change({examples:['例子甲。','例子乙。','例子丙。']})],old.rulesRevision),/1至2/);
 library.applyChanges(proposal(library,[change({title:'先确认的另一条测试规则。'})]),approval());const bytes=fs.readFileSync(file);
 assert.throws(()=>library.applyChanges(old,approval()),/已有更新/);assert.deepEqual(fs.readFileSync(file),bytes);
});

test('a confirmation is idempotent and its proposal cannot be replayed under a new confirmation',t=>{
 const {library,file}=fixture(t),p=proposal(library,[change()]),a=approval(),receipt=library.applyChanges(p,a),bytes=fs.readFileSync(file);
 assert.deepEqual(library.applyChanges(p,a),receipt);assert.deepEqual(fs.readFileSync(file),bytes);
 assert.throws(()=>library.applyChanges(p,{...a,id:randomUUID()}),/已经更新/);
 assert.throws(()=>library.applyChanges({...p,ruleChanges:[change({title:'换掉已确认的文字。'})]},a),/不一致/);
});

test('confirmed edits are visible through the actual knowledge API and contract retains reviewable changes',async t=>{
 const {library}=fixture(t),p=proposal(library,[change()]),receipt=library.applyChanges(p,approval());
 const app=express();app.use('/rules-api',createCollaborationRouter({rules:library,knowledge:{}}));
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
 t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
 const response=await fetch('http://127.0.0.1:'+server.address().port+'/rules-api/rules/'+receipt.affectedRules[0].id);
 assert.equal(response.status,200);assert.equal((await response.json()).title,change().title);
 const reply=assistantReply(JSON.stringify({state:'proposal',summary:'调整本场景。',ruleChanges:[change()]}),['proposal','answer','blocked']);
 assert.equal(reply.ruleChanges[0].scope,change().scope);
 const instruction=assistantInstruction({mode:'rule',text:'减少换型',contextRef:{kind:'attachment',fileName:'context.json'}});
 assert.match(instruction,/context.ruleKnowledge/);assert.match(instruction,/variant/);assert.match(instruction,/等待运营用户审核确认/);assert.match(instruction,/普通用户可以提出需求并获得建议，不能确认修改规则或代码/);
 const apply=assistantInstruction({mode:'apply',text:'确认',contextRef:{}});assert.match(apply,/不得自行修改任何文件/);
});
