import fs from 'node:fs';
import {createHash} from 'node:crypto';
import ts from 'typescript';
import {businessRuleContent} from '../server/rules-business-content.mjs';
import {maturityProfiles} from '../server/rules-maturity-profiles.mjs';

const manifest=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
if(!/^[a-f\d]{40}$/.test(manifest.sha)||!manifest.framework?.sha256)throw Error('A pinned framework and source snapshot are required');
const cache=new Map();
const resolveScene=reference=>{
 if(!/^(qa|src\/lib)\/[a-z\d./-]+\.mjs$/.test(reference.file)||reference.file.includes('..'))throw Error('Invalid evidence path');
 if(!cache.has(reference.file)){
  const raw=fs.readFileSync(reference.file,'utf8'),tree=ts.createSourceFile(reference.file,raw,ts.ScriptTarget.Latest,true),cases=[];
  function visit(node){
   if(ts.isCallExpression(node)&&/^(test|it|check)$/.test(node.expression.getText(tree))&&node.arguments[0]&&ts.isStringLiteralLike(node.arguments[0])){
    const line=tree.getLineAndCharacterOfPosition(node.getStart(tree)).line+1;
    cases.push({title:node.arguments[0].text,line});
   }
   ts.forEachChild(node,visit);
  }visit(tree);
  cache.set(reference.file,{raw,cases,sha256:createHash('sha256').update(raw).digest('hex')});
 }
 const file=cache.get(reference.file),matches=file.cases.filter(item=>item.title.includes(reference.contains));
 if(matches.length!==1)throw Error('Scenario must match exactly one real test: '+reference.file+' / '+reference.contains+' ('+matches.length+')');
 return {...matches[0],path:reference.file,scope:reference.scope,sha256:file.sha256,
  url:`https://github.com/huiliangtao666/APS/blob/${manifest.sha}/${reference.file}#L${matches[0].line}`,
  evidenceType:'scenario-definition',executionStatus:'NOT_EXECUTED_THIS_REVIEW',
 };
};
const assessments={};
for(const profile of maturityProfiles){
 const scenarios=profile.scenarios.map(resolveScene);
 if(!['L1','L2'].includes(profile.level)||(profile.level==='L2'&&!scenarios.length))throw Error('Unsupported maturity claim');
 for(const key of profile.keys){
  if(!businessRuleContent.some(rule=>rule.key===key))continue;
  if(assessments[key])throw Error('Duplicate maturity profile: '+key);
  assessments[key]={level:profile.level,label:profile.level==='L2'?'L2 候选 · 有考题':'L1 候选 · 定义清楚',provisional:true,
   summary:profile.summary,scenarios,
   gaps:[...(profile.gap?[profile.gap]:[]),
    '本轮未关联到这条归并规则的提出人签认、维护责任人与考题批准记录，因此标为候选，未认定正式达标。',
    ...(profile.level==='L1'?['先补齐可手算或可复现的场景、数据和预期，再交有权人员确认。']:['还需将本条声明范围、检查器反例及逐次变更自动回归绑定为可复核的交付证据，才能评为L3。'])],
   nextStep:profile.level==='L2'?'确认本条的适用范围和上述考题，补齐缺口，再建立规则级自动检查与反例验证。':'确认本条的范围、例外与维护责任人，并制作正常、边界和反例考题。',
   confirmation:'待业务确认',businessStatus:'本次标记不改变原有业务生效状态。',
   latestVerification:profile.level==='L2'?'所列证据是已定位的工程考题定义，本轮未重跑这些业务场景，也不把历史通过结论迁移到当前版本。':'本轮未重跑该规则的业务验证；尚未关联到覆盖本条完整范围的考题，不把代码存在当作验证通过。',
  };
 }
}
const keys=businessRuleContent.map(item=>item.key);
if(keys.some(key=>!assessments[key])||Object.keys(assessments).some(key=>!keys.includes(key)))throw Error('Maturity profiles must cover exactly every business rule');
const output={schemaVersion:1,assessedAt:new Date().toISOString(),sourceSha:manifest.sha,framework:manifest.framework,
 basis:'依据PPT第5页进行AI初评。候选级别描述现有准备证据，不代表业务生效、考题批准或本次测试通过。',
 levels:[{id:'L0',title:'一句话',criterion:'已记下来源和情境。'},{id:'L1',title:'定义清楚',criterion:'范围、条件、例外及责任人清楚，并由提出人确认。'},
  {id:'L2',title:'有考题',criterion:'已有场景、数据和预期，并经有权人员确认。'},{id:'L3',title:'可执行',criterion:'声明范围内逐次变更自动检查，检查器用错误结果验过。'}],
 counts:Object.fromEntries(['L0','L1','L2','L3'].map(level=>[level,Object.values(assessments).filter(a=>a.level===level).length])),assessments,
};
fs.writeFileSync('server/rules-maturity.generated.mjs','// Generated preparation assessment, never an approval or test verdict.\nexport const ruleMaturity='+JSON.stringify(output,null,2)+';\n');
console.log(JSON.stringify({rules:keys.length,counts:output.counts,evidenceFiles:cache.size,sourceSha:manifest.sha}));
