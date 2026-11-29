import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {WorkbookResult} from './InputData';
import {SolverResultContext} from './SolverResultContext';
import {buildResultSummary} from './WorkbookResultSummaryModel';
import {WorkbookResultSummary,ResultAnalysisDialog} from './WorkbookResultSummary';
import {SolverRunSource} from './SolverChoice';

test('historical partial basic result has accurate source labels without comparison or raw JSON sections',()=>{
 const run={id:'SYN',datasetId:'SYN',version:10,status:'partial',solver:{requested:'basic',actual:'basic',version:'workbook-day-v1',stopReason:'partial',independentCheck:{status:'pass'}}};
 const html=renderToStaticMarkup(<WorkbookResult run={run} canWrite={false} canExport={false}/>);
 assert.ok(html.includes('部分未排'));
 for(const value of ['实际求解器','workbook-day-v1','复制为新试算','导出本次求解来源'])assert.ok(!html.includes(value),value);
 for(const value of ['比较两个冻结方案','逐需求交付、任务占用与分配来源','等待实际执行','<pre>'])assert.ok(!html.includes(value),value);
});
test('CP-SAT source retains recorded raw status, meaning and stop reason',()=>{
 const html=renderToStaticMarkup(<SolverRunSource status="no_solution" solver={{requested:'cp-sat',actual:'cp-sat',version:'SYN',rawStatus:'UNKNOWN',label:'规定条件内未找到解，未证明不可行',stopReason:'time_limit'}}/>);
 for(const value of ['CP-SAT','UNKNOWN','规定条件内未找到解，未证明不可行','time_limit','未检查'])assert.ok(html.includes(value),value);
 assert.ok(!html.includes('不适用'));
});
test('unexecuted and missing historical sources do not claim an engine or a passed check',()=>{
 const html=renderToStaticMarkup(<SolverRunSource status="queued" solver={{requested:'basic',actual:null}}/>);
 for(const value of ['实际求解器：未执行','等待计算','未检查'])assert.ok(html.includes(value),value);
 assert.ok(!html.includes('不适用'));
 assert.match(renderToStaticMarkup(<SolverRunSource/>),/历史原流程，未记录求解器版本/);
});

test('solver prerequisites are saved context in result issues, including a zero-issue run',()=>{
 const run={id:'SYN',datasetId:'SYN',version:10,status:'completed',solver:{requested:'basic',actual:'basic',version:'workbook-day-v1',independentCheck:{status:'pass'}},solverConditions:{request:{requested:'basic',maxSeconds:5},objective:{kind:'feasibility'},budget:{solveSeconds:5,totalSeconds:10,deliverySeconds:2,checkSeconds:3,source:'SYN-budget',version:'v1'},conditionsHash:'SYN-frozen'},workspaceSnapshot:{workspace:{strategy:'gap',scope:'local',freezeDay:0,priorityDirection:'数值大优先'}},result:{tasks:[],demandResults:[],findings:[],shortages:[]}};
 const model=buildResultSummary(run),before=JSON.stringify(run);
 const html=renderToStaticMarkup(<ResultAnalysisDialog run={run} model={model} initialScope="all" onClose={()=>{}} onLocate={()=>{}}/>);
 for(const text of ['求解前提与策略','实际求解器：基础求解器','workbook-day-v1','SYN-budget','求解 5 秒','可行性求解','空隙插入','实际依赖范围','数值大优先','冻结截止日偏移','SYN-frozen','data-record-total="0"'])assert.ok(html.includes(text),text);
 assert.equal(model.errorCount,0);assert.equal(model.warningCount,0);assert.equal(JSON.stringify(run),before);
 const summary=renderToStaticMarkup(<WorkbookResultSummary run={run} onLocate={()=>{}}/>);
 assert.match(summary,/aria-label="结果问题，查看问题及求解前提与策略"/);
 assert.ok(!summary.includes('SYN-frozen'));assert.ok(!html.includes('复制为新试算'));assert.ok(!html.includes('导出本次求解来源'));
});
test('historical context does not fill missing solver conditions from current settings',()=>{
 const html=renderToStaticMarkup(<SolverResultContext run={{result:{}}}/>);
 for(const text of ['历史原流程，未记录求解器版本','求解目标','求解时长预算','插单策略','未记录'])assert.ok(html.includes(text),text);
 assert.ok(!html.includes('可行性求解'));
});
