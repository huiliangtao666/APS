import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import App from './App';
import {AiCollaboration} from './AiCollaboration';
import {CollaborationBuilder} from './CollaborationWorkflows';
import {IssueAssistant} from './IssueAssistant';

test('the app retains current navigation and removes the retired comparison and simulator entries',()=>{
 const html=renderToStaticMarkup(<App/>);
 for(const label of ['数据导入','排程流程','插单','业务数据查询与维护','配置参数查询与维护','生产主计划','排程结果','问题跟踪','AI 协作工作台'])assert.ok(html.includes('>'+label+'</button>'),label);
 for(const label of ['多方案试算比较','每日数据模拟器'])assert.ok(!html.includes('>'+label+'</button>'),label);
});
test('the collaboration entry renders independent sections and does not submit work during rendering',()=>{
 let calls=0;const html=renderToStaticMarkup(<AiCollaboration api={async()=>{calls++;throw Error('render must not submit');}} run={undefined} runs={[]} onOpenAssistant={()=>assert.fail('not clicked')} onOpenRun={()=>assert.fail('not clicked')}/>);
 for(const label of ['项目知识库','AI 排程助手','AI 问题处理','多 Agent 构建'])assert.ok(html.includes('>'+label+'</button>'),label);
 assert.equal(calls,0);assert.ok(html.includes('读取工作台'));
});
test('the standalone issue assistant can start handoff and the task builder shows its workspace link',()=>{
 const api=async()=>{throw Error('render must not call the app or the chat');};
 const issue={id:'816a06de-d406-40a3-9cca-a3e0b29d87d6',number:'APS-TEST',description:'连接测试',reporter:'测试人',verification:'',
  createdAt:'2026-11-29T00:00:00Z',updatedAt:'2026-11-29T00:00:00Z',status:'open' as const,context:{page:'排程结果'},
  revision:1,canEdit:true,canExecute:true,images:[],history:[],assistant:[]};
 const html=renderToStaticMarkup(<><IssueAssistant api={api} issue={issue} unsaved={false} onRefresh={()=>{}}/><CollaborationBuilder api={api}/></>);
 assert.equal((html.match(/打开工作区/g)||[]).length,1);
 assert.match(html,/提交后将打开 APS 的工作区助手/);
 assert.match(html,/<button type="submit" class="issue-primary">提交AI分析/);
 assert.match(html,/<button disabled="">提交给工作区助手/);
});
