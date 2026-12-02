import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import ts from 'typescript';
import {parameterCatalog,atomicFields} from '../server/parameter-contract.mjs';
import {ruleCatalog} from '../src/lib/business-rules.mjs';
import {algorithms} from '../server/workbook-optimization.mjs';
import {cpImpacts,fieldGuides} from '../server/parameter-help-content.mjs';

const root=process.cwd(),manifest=process.argv[2]?JSON.parse(fs.readFileSync(process.argv[2])):null;
const sha=manifest?.sha||execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const tracked=manifest?.files||execFileSync('git',['ls-files'],{encoding:'utf8'}).trim().split('\n');
const hash=value=>createHash('sha256').update(value).digest('hex');
const texts=new Map(),entries=[];
const text=file=>{if(!texts.has(file))texts.set(file,fs.readFileSync(path.join(root,file),'utf8'));return texts.get(file);};
const groups=[['strategy','排程策略与优化'],['solver','求解器与精确计算'],['material','物料、库存与采购'],['process','工艺、批次与清洗'],['resource','设备、人员、工装与产能'],['calendar','时间、日历与交付'],['execution','插单、执行与日结'],['parameter','参数与配置'],['data','数据结构与导入校验'],['assistant','AI 调整与操作约束']];
function group(file){
 if(/assistant/.test(file))return 'assistant';if(/solver-choice|quantity-math|exact|integer/.test(file))return 'solver';
 if(/optimiz|strategy|workbook-rule-multi/.test(file))return 'strategy';if(/daily|urgent|execution|progress|b16|b15/.test(file))return 'execution';
 if(/parameter|factory-calendar-help/.test(file))return 'parameter';if(/material|supply|inventory|bom|loss|procurement|storage-lot/.test(file))return 'material';
 if(/calendar|delivery|expiry|time|working-window/.test(file))return 'calendar';if(/batch|process|clean|changeover|route|pack-/.test(file))return 'process';
 if(/crew|staff|person|resource|capacity|equipment|tool|line-scope/.test(file))return 'resource';return 'data';
}
function source(file,needle,symbol){
 const raw=text(file),at=typeof needle==='number'?needle:raw.indexOf(needle);
 if(at<0)throw Error('Missing inventory source: '+file+' '+needle);
 const line=raw.slice(0,at).split('\n').length,lines=raw.split('\n');
 const excerpt=lines[line-1]?.length>1400?raw.slice(Math.max(0,at-180),at+1000):lines.slice(Math.max(0,line-2),line+3).join('\n').slice(0,1400);
 return {path:file,line,offset:at,symbol:symbol||'',sha256:hash(raw),url:`https://github.com/huiliangtao666/APS/blob/${sha}/${file}#L${line}`,excerpt};
}
function add(kind,category,title,summary,details,sources,extra={}){
 const id='R-'+hash(kind+'|'+sources[0].path+'|'+sources[0].offset+'|'+title).slice(0,14);
 if(entries.some(item=>item.id===id))return;
 entries.push({id,kind,category,title,summary,details:details.filter(Boolean),sources,...extra});
}
const labels={catalog:'规则目录',algorithm:'算法策略',logic:'实现逻辑',configuration:'代码内策略定义',parameter:'参数定义',boundary:'参数边界',schema:'输入字段定义',validation:'业务校验'};
const fieldLabels={scope:'适用范围',range:'取值与边界',method:'处理方法',focus:'关注目标',formula:'计算公式',policy:'策略声明',constraint:'约束说明',note:'说明备注'};
function businessValue(value){
 if(typeof value==='boolean')return value?'是':'否';
 if(Array.isArray(value))return value.length?value.map(businessValue).join('、'):'空列表';
 if(value&&typeof value==='object')return Object.keys(value).length?Object.entries(value).map(([key,item])=>(fieldLabels[key]||key)+'：'+businessValue(item)).join('；'):'此处未声明附加配置项';
 if(typeof value==='string'&&(value.startsWith('{')||value.startsWith('['))){try{return businessValue(JSON.parse(value));}catch{}}
 return String(value??'未填写');
}

for(const [key,a] of Object.entries(algorithms))add('algorithm','strategy',a.name,a.method,[a.focus,'代码中的策略标识：'+key],[source('server/workbook-optimization.mjs',key+':','algorithms')]);
add('algorithm','solver','CP-SAT 约束求解','把所声明的分钟排程约束编译为约束模型，交由代码指定版本的 OR-Tools 求解。',
 ['工作簿模型与内部分钟模型分支在代码中分别保留。','真实求解状态与候选结果分别核对；进程失败或结果中断不会被当作已找到可行计划。'],
 [source('server/solver-choice/cp_sat.py','def solve'),source('server/solver-choice/workbook_cp_sat.py','def ')]);
const catalogGroups={PRECEDENCE:'process',CALENDAR:'calendar',INVENTORY:'material',SORT:'strategy',BOM:'material',PROGRAM:'process',MAX_LAG:'process',CLEANING:'process',DELIVERY:'calendar',PROGRESS:'execution',CONFIRM:'execution',ROUNDING:'calendar',MATERIAL:'material'};
for(const rule of ruleCatalog)add('catalog',catalogGroups[rule.id]||'resource',rule.name,rule.scope,
 ['适用范围：'+rule.scope,'配置内容：'+businessValue(rule.parameters),'单位与口径：'+rule.unit,'取值或使用说明：'+rule.range,
  '代码中的目录标记：'+(rule.required?'必选':'非必选')+'；'+(rule.supported?'标注支持':'未标注支持')+'。此处同时收录各类标记，不据此删除条目。'],
 [source('src/lib/business-rules.mjs',rule.id,'ruleCatalog')],{tags:[rule.id,rule.category]});
for(const p of parameterCatalog){
 const code=p['参数编号'],file=Number(code.slice(2))>=169?'src/lib/minute-parameter-catalog.mjs':'src/lib/parameter-catalog.mjs';
 add('parameter','parameter',code+' · '+p['中文配置项'],p['规则与边界']||p['中文配置项'],
  ['业务领域：'+p['业务领域'],'配置对象：'+p['配置对象'],'类型与单位：'+p['类型与单位'],'规则与边界：'+p['规则与边界'],
   cpImpacts[code]&&'影响：'+cpImpacts[code],'代码内记载的默认或样例：'+p['明确默认或样例'],
   '最小值：'+(p['最小值']||'未在此目录填写')+'；最大值：'+(p['最大值']||'未在此目录填写'),
   '是否必填：'+p['是否必填'],'缺失时处理：'+p['缺失时行为'],'维护入口：'+p['维护入口'],
   '呈现与编辑说明：'+p['呈现与编辑模式'],'来源性质原文：'+p['依据性质'],p['权威来源及校验备注']],
  [source(file,code,'parameterCatalog'),...(cpImpacts[code]?[source('server/parameter-help-content.mjs',code,'cpImpacts')]:[])],{tags:[code,p['业务领域'],p['配置对象']],inputOrigin:p['依据链接']||null});
}
for(const spec of atomicFields){
 const constraints=[];
 if(spec.type==='number')constraints.push('值必须是有限数值');
 if(spec.integer)constraints.push('必须为整数');
 if(spec.min!==null&&spec.min!==undefined)constraints.push('必须'+(spec.inclusive?'不小于':'大于')+spec.min);
 if(spec.max!==null&&spec.max!==undefined)constraints.push('必须不大于'+spec.max);
 if(spec.values)constraints.push('可选值为：'+spec.values.join('、'));
 if(spec.unit)constraints.push('单位为'+spec.unit);
 let file=['server/minute-parameter-fields.mjs','server/material-parameter-fields.mjs','server/factory-calendar.mjs','server/parameter-contract.mjs'].find(f=>text(f).includes(spec.name));
 file??='server/parameter-contract.mjs';
 const guide=fieldGuides[spec.name];
 add('boundary','parameter',(spec.table?spec.table+' · ':'全局 · ')+spec.name,constraints.join('；')||'该字段在代码中有独立配置定义。',
  ['作用对象：'+(spec.table||'全局设置')+'；关联目录：'+spec.cp,...constraints,
   '字段类型：'+({number:'数值',text:'说明文字',enum:'枚举选项'}[spec.type]||spec.type),'代码中候选标记：'+(spec.candidate?'候选定义':'无候选标记'),
   spec.value!==undefined&&'此字段在代码中的初始值：'+spec.value,
   ...(Array.isArray(guide)?guide.filter(v=>typeof v==='string'):[]),
   '同名字段、目录定义和其他模块的条件分别记录，不合并为统一结论。'],
  [source(file,text(file).includes(spec.name)?spec.name:spec.cp,'atomicFields'),...(Array.isArray(guide)&&text('server/parameter-help-content.mjs').includes(spec.name)?[source('server/parameter-help-content.mjs',spec.name,'fieldGuides')]:[])],{tags:[spec.cp,spec.name,spec.table||'全局']});
}
const schemaFile='server/workbook-schema.json',schemaRaw=text(schemaFile),schema=JSON.parse(schemaRaw);
for(const [table,spec] of Object.entries(schema.tables)){
 let cursor=schemaRaw.indexOf(JSON.stringify(table));
 for(const field of spec.fields||[]){
  const at=schemaRaw.indexOf(JSON.stringify(field.name),cursor);if(at>=0)cursor=at+JSON.stringify(field.name).length;
  add('schema','data',table+' · '+field.name,
   '该表中的“'+field.name+'”按'+field.type+(field.unit?'、单位为'+field.unit:'')+'定义。',
   ['所属工作表：'+table+'；资料类型：'+spec.kind,'字段含义：'+(field.meaning||'此结构未另填含义'),
    '类型：'+field.type+'；单位：'+(field.unit||'此结构未另填单位'),
    '字段定义标记：'+(field.optional?'可选字段':'未标记可选字段'),'表内记录标识：'+spec.key,
    '这是一项工作簿结构定义，具体解析及业务校验另按相应实现条目记录。'],
   [source(schemaFile,at>=0?at:cursor,table)],{tags:[table,field.name,spec.kind]});
 }
}

const sourceFiles=tracked.filter(file=>(file.startsWith('server/')||file.startsWith('src/lib/')||['src/InputData.tsx','src/SolverChoice.tsx','src/WorkbookOptimization.tsx'].includes(file))&&/\.(mjs|ts|tsx|py)$/.test(file)&&
 !/\.test\.|\.d\.(mts|ts)$|\/praetor\/|\/auth\/|\/companion\/|collaboration|user-permissions|rule-reviews|rules-business|rules-knowledge|rules-library|rules-maturity|workbook-assistant-context|workbook-assistant-contract|app-context|companion|issues\.mjs|record-store|generated/.test(file));
const byFile=[];
const chinese=value=>/[\u3400-\u9fff]/.test(value);
const restrictive=/须|不得|不能|不支持|不可|必须|缺少|要求|至少|最多|超过|不足|无效|冲突|限定|失败|拒绝|仅|不允许|不一致|未配置|上限|下限|不满足|不完整|未声明|应为|不能为空|不为|小于|大于|不能为/;
function humanString(node){
 if(ts.isStringLiteralLike(node))return node.text;
 if(ts.isTemplateExpression(node))return node.head.text+node.templateSpans.map(part=>'（对应值）'+part.literal.text).join('');
 if(ts.isBinaryExpression(node)&&node.operatorToken.kind===ts.SyntaxKind.PlusToken){
  const left=humanString(node.left),right=humanString(node.right);
  return left||right?(left||'（对应对象）')+(right||'（对应值）'):'';
 }
 return '';
}
for(const file of sourceFiles){
 const raw=text(file),startCount=entries.length;
 if(!file.endsWith('.py')){
  const tree=ts.createSourceFile(file,raw,ts.ScriptTarget.Latest,true),seen=new Set();
  function visit(node){
   let candidates=[];
   if(ts.isPropertyAssignment(node)&&!/parameter-catalog/.test(file)){
    const name=node.name.getText(tree).replace(/^['"]|['"]$/g,'');
    if(/^(scope|range|method|focus|formula|policy|constraint|note)$/.test(name)||chinese(name)&&/规则|策略|口径|条件|排序|模式|方式|优先|精度|默认|允许|采用/.test(name)){
     let value=humanString(node.initializer);
     if(ts.isNumericLiteral(node.initializer)||[ts.SyntaxKind.TrueKeyword,ts.SyntaxKind.FalseKeyword].includes(node.initializer.kind))value=node.initializer.getText(tree);
     if(ts.isArrayLiteralExpression(node.initializer)&&node.initializer.elements.every(item=>ts.isStringLiteralLike(item)||ts.isNumericLiteral(item)))value=node.initializer.elements.map(item=>ts.isStringLiteralLike(item)?item.text:item.getText(tree)).join('、');
     const label=fieldLabels[name]||name;
     if(value&&value.length<800&&(chinese(value)||chinese(name)))add('configuration',group(file),'配置定义 · '+label+'：'+businessValue(value).slice(0,75),
      '代码在此处声明“'+label+'”为：'+businessValue(value),['配置项：'+label,'代码内定义：'+businessValue(value),'此项保留该位置的声明，包括示例、初始值、分支或之后可能被覆盖的定义；不据此判断当前运行是否采用。'],[source(file,node.getStart(tree),name)]);
    }
   }
   if(ts.isCallExpression(node)||ts.isNewExpression(node)){
    const name=node.expression.getText(tree);
    if(/(?:Error|Problem|fail|issue|problem|add|warn|invalid|block|conflict|diagnostic|check|require|assert)$/i.test(name))candidates=[...(node.arguments||[])];
   }
   if(ts.isPropertyAssignment(node)&&/^(?:message|reason|constraint)$/.test(node.name.getText(tree).replace(/['"]/g,'')))candidates=[node.initializer];
   for(const value of candidates){
    const message=humanString(value).replace(/\s+/g,' ').trim();
    if(!chinese(message)||!restrictive.test(message)||message.length<5||message.length>600)continue;
    const position=value.getStart(tree),key=position+'|'+message;if(seen.has(key))continue;seen.add(key);
    let parent=node,symbol='模块顶层';
    while(parent){if((ts.isFunctionDeclaration(parent)||ts.isMethodDeclaration(parent))&&parent.name){symbol=parent.name.getText(tree);break;}
     if(ts.isVariableDeclaration(parent)&&parent.initializer&&(ts.isArrowFunction(parent.initializer)||ts.isFunctionExpression(parent.initializer))){symbol=parent.name.getText(tree);break;}parent=parent.parent;}
    add('validation',group(file),message.length>90?message.slice(0,89)+'…':message,message,
     ['该实现位置表达的要求或处理条件：'+message,'对应功能位置：'+symbol,
      '按此模块的适用范围记录，保留原有表述；不把其他版本、其他模块的条件合并或替换此条。'],
     [source(file,position,symbol)]);
   }
   ts.forEachChild(node,visit);
  }visit(tree);
 }
 byFile.push({path:file,sha256:hash(raw),lineCount:raw.split('\n').length,extractedChecks:entries.length-startCount});
}

const logic=[
 ['strategy','未明确选策略时使用基础排程','求解器请求未填写 solver 时，代码选择 basic；另有 cp-sat 分支，二者分别保留实现口径。','server/solver-choice/contract.mjs','export function solverRequest'],
 ['strategy','默认跨班次补排开关','没有明确把 allowShiftBackfill 设为 false 时，代码视为开启跨班次补排。','server/workbook-scheduling-policy.mjs','shiftBackfillEnabled'],
 ['strategy','合批开关与适用场景','需求合批只在显式开启时采用，相关开关校验限定为常规分钟版工作簿，不用于该入口的插单。','server/workbook-demand-merge.mjs','validateDemandMerge'],
 ['process','合批候选按产品和最晚到货日归组','该合批键由成品编号和最晚到货日组成；合批后的交付和效期仍另行检查。','server/workbook-demand-merge.mjs','mergeKey'],
 ['calendar','最大允许逾期天数可以留空','填写时须是非负安全整数；留空在此入口表示不设这一逾期天数上限。','server/workbook-delivery-limit.mjs','validateMaxLateDays'],
 ['strategy','候选排序先考虑最低排入数量缺口','使用目标模式时，先比较距最低排入笔数还差多少，再比较目标得分；非目标模式还有未排重量、未排笔数和逐项优先比较的逻辑。','server/workbook-optimization.mjs','export function compareOptimization'],
 ['strategy','单目标与加权目标口径','代码分别定义准时、覆盖、迟交天数和清洗时间等损失指标；加权模式用声明的权重计算评分，清洗目标按分钟场景开放。','server/workbook-optimization.mjs','const objectiveLosses'],
 ['strategy','搜索最多评价十二个候选','该搜索模块把候选评价上限写为十二次；临近预算结束会停止，并为结果交付与独立复核留出时间。','server/workbook-optimization-search.mjs','const maxEvaluations'],
 ['strategy','禁忌搜索保留四轮交换限制','该实现用四轮禁忌期限限制重复交换；在搜索代码中保留相应破禁与比较逻辑。','server/workbook-optimization-search.mjs','const tabuTenure'],
 ['strategy','退火温度逐轮下降','模拟退火实现按 0.25 × 0.72 的轮次幂计算温度，并以概率接受较差邻居方案。','server/workbook-optimization-search.mjs','const temperature'],
 ['strategy','只评价独立检查通过的搜索候选','搜索产生的方案未通过独立检查时，不作为有效候选参与本轮比较。','server/workbook-optimization-search.mjs',"plan.verification?.status !== 'pass'"],
 ['strategy','迟交改善保留原覆盖范围和原交付','迟交改善模块要求需求集合、数量、是否已排一致；原来已排的需求不能比原到货日更晚。','server/workbook-delivery-optimization.mjs','export function preservesDeliveryCoverage'],
 ['solver','求解时限扣除交付和检查预留','有效总预算必须有来源和版本；求解时间不能超过扣掉交付与独立检查预留后的余额。','server/solver-choice/contract.mjs','export function solverBudget'],
 ['solver','十进制数量按声明精度无损整数化','求解模型把十进制数按声明的量纲和精度转为整数；该工程换算不授权改变业务精度或任意四舍五入。','server/solver-choice/contract.mjs','export function scaleDecimals'],
 ['solver','可行、最优、未知和不可行分别保留','求解状态解释区分找到可行解、对声明目标证明最优、尚未找到解和声明模型不可行；并检查候选、覆盖范围和独立复核。','server/solver-choice/contract.mjs','export function interpretSolver'],
 ['solver','机器区间与累计资源约束','分钟 CP-SAT 模型对工序及清洗设置区间，分别建立独占资源和累计容量约束；这些属于该求解模型的约束实现。','server/solver-choice/workbook_cp_sat.py','def '],
 ['solver','精确模型保留先到期先使用料规则','该模型在实际投料时刻检查批次余额，要求有合格的更早到期批次余额时先使用该批次；相同到期日再按批次编号稳定排序。','server/solver-choice/workbook_cp_sat.py','# FEFO'],
 ['solver','精确模型不凭空制造额外产出','模型内记录不额外生产、强填整批或虚增未被需求认领的产出的约束，产出与需求及物料流相连。','server/solver-choice/workbook_cp_sat.py','# No arbitrary extra manufacture'],
 ['solver','大数量拆成分段整数保留精度','精确适配器用按千进位的位置数字表示宽整数，发出原生求解变量和系数前检查整数边界，避免以超大原生整数或精度丢失代替业务数量。','server/solver-choice/limb_cp_sat.py','BASE = 1000'],
 ['solver','清洗前序事件排序不等于生产串行','紧凑清洗模块只对设备上的开始和结束事件建立前序查找顺序；相同事件使用原成员次序打破并列，不据此把全部生产区间强制串行。','server/solver-choice/compact_cleaning.py','def predecessor_indices'],
 ['material','合格且到期条件满足的批次先到期先分配','工作簿分配器过滤物料、质量、可用日、到期日和客户余保要求，再按到期日和批次编号排序。','server/workbook-plan.mjs','function qualifiedLots'],
 ['material','缺料时按采购优先级选择供货关系','非制造物料出现缺口时，该分支先按采购优先级排序供货关系，用排在前面的关系生成采购参考建议。','server/workbook-plan.mjs',"sort((a,b)=>Number(a['采购优先级'])"],
 ['material','按父项基准产出比例计算子项需求','workbookNeed 用目标产出乘子项基准用量，再除父项基准产出；数量单位为“个”时向上取整。','server/workbook-plan.mjs','function workbookNeed'],
 ['material','逐物料生产损耗汇总后反算目标投入','新损耗模型按各物料的生产损耗计算保留产出，再以目标合格产出反算配方投入；原料和运输损耗配置不在这一生产损耗公式中重复扣除。','src/lib/bom-loss-policy.mjs','export function calculateBomLoss'],
 ['material','旧投入配方与新损耗配方并存','旧分配分支要求完整的每 1000 kg 投入配方定额；有新损耗配置时改用其目标投入结果，另保留包材损坏与最小包装取整分支。','src/lib/material-allocation.mjs',"export function createMaterialAllocator"],
 ['material','预计供给保留独立可用时间','预计供给解析和延期修订单独形成生效可用时间；任务最早投料时间还会结合显式预计供给引用。','src/lib/expected-supply.mjs','export function resolveExpectedSupply'],
 ['material','物料预分配先试算再提交','物料分配器维护私有试分配余额；存在缺料或事务版本已过期时拒绝提交，避免失败候选耗用正式余额。','src/lib/material-allocation.mjs','begin(){'],
 ['resource','人员占用按参与区段检查','分钟资源逻辑把人员参与区段与班次、既有占用叠加；设备工序历时与人员实际参与窗口分别计算。','server/workbook-minute.mjs','export function laborSegments'],
 ['resource','分钟资源候选结合班次与占用窗口','分钟候选资源在允许班次和现有占用边界上尝试，同时检查设备、工装及班组条件。','server/workbook-minute.mjs','export function minuteResourceCandidate'],
 ['process','工艺按顺序逐道制造','工作簿制造逻辑按路线工序顺序推进，并保留既有批次、前序关系、用料与资源约束检查。','server/workbook-plan.mjs','function manufacture'],
 ['process','最大等待缺口单独检查','制造路线中配置最大等待时，代码会比较工序衔接等待是否超过限制，不能仅凭前序已经完成就视为通过。','server/workbook-plan.mjs','function maximumWaitExceeded'],
 ['process','换型清洗按相邻顺序与方向政策处理','清洗采用已保存的方向政策、实际相邻任务或资源批、已完成清洗记录与未来占用，候选排序仍需复核。','src/lib/changeover-application.mjs','export function assessApplicationChangeovers'],
 ['resource','组批资源容量与设备装载量一致性','组批装载资源要求引用有效设备，并核对资源容量与设备最大装载量；冲突时此分支不给二者猜测优先级。','src/lib/batch-policy.mjs','export function validateBatchResources'],
 ['resource','工装和空间保留联合占用口径','联合资源政策区分工装套数、空间重量或位置，以及逐批或明确分钟窗口等占用方式。','src/lib/joint-policy.mjs','export function validateJointResources'],
 ['calendar','工厂开工日允许显式覆盖内置日历','日历解析保留明确导入的日期和在线例外，内置中国 2026 年日历是另一来源；来源与覆盖按函数自身逻辑记录。','server/factory-calendar.mjs','export function resolveFactoryCalendar'],
 ['calendar','代码内置默认班次配置','该模块内置工作日 2 班、周六 1 班、周日 1 班、法定节假日 0 班的默认配置项；它们与其他班次数来源分别记录。','server/factory-calendar.mjs',"工作日默认班次数"],
 ['parameter','手工维护、参数文件与业务文件分层','参数层带有 EDIT、P、B 等来源角色及作用范围、对象、量纲和版本信息，生效值按各层及有效期解析。','server/parameter-contract.mjs','export const sourceRole'],
 ['parameter','配置值严格区分空白和零','有限数值解析只接受明确数字字面值，空白不会自动成为零。','server/parameter-contract.mjs','export function finiteNumber'],
 ['parameter','同一目录存在参数别名映射','该实现把 CP063 映射到 CP074；别名、目录条目和实际字段定义均保留各自来源。','server/parameter-contract.mjs','export const canonicalCp'],
 ['parameter','候选和暂停状态保留但不自动采用','待补、暂停采用、未配置、pending、disabled、missing 等状态在此处被识别为阻止采用的参数。','server/parameter-contract.mjs','export const blockedParameter'],
 ['execution','插单先冻结来源再校验结果','插单引擎具有冻结输入、需求顺序和独立验证入口，校验基于已冻结的插单范围。','server/urgent-order-engine.mjs','export function freezeUrgent'],
 ['execution','日结计算余额并执行对账','日排程模型分别维护余额、对账和关日逻辑；关日使用该模型的事实及完成条件。','server/daily-model.mjs','export function closeDay'],
 ['assistant','AI 讨论先读取当前冻结运行','助手通过文件引用定位冻结运行和输入，只在给出具体调整方案后进入原确认和试排流程；分析正文不自动重抄需求清单。','server/workbook-assistant-contract.mjs','export function assistantInstruction'],
 ['assistant','AI 调整保护未授权移动的已排任务','未允许移动其他已排任务时，助手对受保护任务和交付结果作签名比较；候选不满足保护时保留原计划。','server/workbook-assistant-plan.mjs',"if(!job.allowMove"],
 ['assistant','AI 调整需要独立复核及版本一致','助手候选需覆盖检查和独立复核；保存前还检查原运行及当前结果没有变化。','server/workbook-assistant-plan.mjs','export async function executeAssistantPlan'],
 ['strategy','多轮补空档保留保护对象','补空档规则以已有排程、保护需求和本轮预算试排，并记录新增、掉出、延后和移动等影响。','server/workbook-rule-multiround.mjs','export async function runWorkbookGapFillRule'],
 ['strategy','最低排入缺口先于目标评分比较','目标模式先比较最低排入笔数还差多少，缺口相同时才比较目标得分。最低笔数不是普通加权项。','server/workbook-optimization.mjs','const aShortfall ='],
 ['strategy','优先级模式先比较未排重量再比较未排笔数','未选择单目标或加权目标时，依次比较未排重量、未排笔数，再按所选交期、清洗、稳定性次序比较；较早指标不同就不再用后面指标抵消。','server/workbook-optimization.mjs',"for (const field of ['unplannedKg', 'unplanned',"],
 ['strategy','准时目标同时计入未排和迟交需求','准时损失等于总需求笔数减去准时排入笔数，因此未排和已经排入但迟交的需求都计入损失。','server/workbook-optimization.mjs','onTime: (m, count) =>'],
 ['strategy','加权评分按明确单位及需求总笔数折算','权重为0至100的整数且合计100；损失包含笔数、迟交天数以及由清洗分钟换算的小时数，最后按需求总笔数折算，不是把各指标自动转成同一百分比。','server/workbook-optimization.mjs','export function optimizationScore'],
 ['strategy','计划变动按业务任务与实际安排识别','变动比较使用订单、产品、路线工序及需求归属，核对时间、设备、班组、数量和工装；不以生成的任务编号是否变化判断稳定性，拆批数量差异也计入。','server/workbook-optimization.mjs','function taskChanges'],
 ['strategy','搜索初始方案必须先通过检查','搜索先试算冻结输入的初始顺序，初始方案未通过检查时返回初始方案无效，不继续邻域搜索；不足两笔需求时保留初始方案并注明没有可交换邻域。','server/workbook-optimization-search.mjs','let current=evaluate(initialOrder);'],
 ['strategy','搜索最终返回已评价候选中的最好方案','搜索把当前探索位置与已发现的最好方案分开维护；退火暂时接受较差候选不覆盖最好记录，结束时交回最好记录，未宣称未搜索空间中的全局最优。','server/workbook-optimization-search.mjs','const checkpoint = candidate =>'],
 ['strategy','算法不能更改冻结需求来改善指标','独立核对需求身份、产品、数量、状态、到货及迟交口径和汇总；漏单、重复、改量或修改交期形成的假改善会被拒绝。','server/workbook-optimization.mjs','export function optimizationCoverageIssues'],
];
for(const [category,title,description,file,anchor] of logic)add('logic',category,title,description,[description,'此项归纳指定实现的位置，不替代其他版本或模块的不同口径。'],[source(file,anchor)],{tags:description.includes('先到期')||anchor.includes('FEFO')?['FEFO','先到期先用']:[]});

const kindCounts=Object.fromEntries(Object.keys(labels).map(id=>[id,entries.filter(e=>e.kind===id).length]));
const represented=new Set(entries.flatMap(entry=>entry.sources.map(s=>s.path)));
const inventory={schemaVersion:1,title:'规则与约束',snapshot:{sha,repository:'huiliangtao666/APS',sourceFileCount:sourceFiles.length,representedFileCount:represented.size,
 ruleCount:entries.length,kindCounts,method:'按当前源码整理：算法及实现逻辑、运行导出目录、参数与边界、工作簿字段、静态业务校验。保留不同版本、候选和示例口径，不判断正确性、优先级或相互一致性。',
 excluded:'测试断言、依赖包、构建产物、运行中的用户数据和账号凭据不作为业务规则来源。'},
 groups:groups.map(([id,title])=>({id,title,count:entries.filter(e=>e.category===id).length})),kinds:Object.entries(labels).map(([id,title])=>({id,title,count:kindCounts[id]})),
 coverage:byFile,entries:entries.map((entry,index)=>({...entry,number:index+1}))};
fs.writeFileSync(path.join(root,'server/rules-inventory.generated.mjs'),'// Generated from source snapshot '+sha+'. Refresh with scripts/generate-rules-inventory.mjs.\nexport const ruleInventory='+JSON.stringify(inventory)+';\n');
console.log(JSON.stringify({sha,rules:entries.length,kindCounts,scannedFiles:sourceFiles.length,representedFiles:represented.size}));

// OUTPUT
