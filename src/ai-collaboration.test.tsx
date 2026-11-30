import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import App from './App';
import {AiCollaboration} from './AiCollaboration';

test('the app retains current navigation and removes the retired comparison and simulator entries',()=>{
 const html=renderToStaticMarkup(<App/>);
 for(const label of ['数据导入','排程流程','插单','业务数据查询与维护','配置参数查询与维护','生产主计划','排程结果','问题跟踪','AI 协作工作台'])assert.ok(html.includes('>'+label+'</button>'),label);
 for(const label of ['多方案试算比较','每日数据模拟器'])assert.ok(!html.includes('>'+label+'</button>'),label);
});
test('the collaboration entry renders independent sections and does not submit work during rendering',()=>{
 let calls=0;const html=renderToStaticMarkup(<AiCollaboration api={async()=>{calls++;throw Error('render must not submit');}} run={undefined} runs={[]} onOpenAssistant={()=>assert.fail('not clicked')} onOpenRun={()=>assert.fail('not clicked')}/>);
 for(const label of ['知识库','AI 排程助手','AI 问题处理','多 Agent 构建'])assert.ok(html.includes('>'+label+'</button>'),label);
 assert.equal(calls,0);assert.ok(html.includes('读取工作台'));
});
