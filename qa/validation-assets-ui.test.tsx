import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {KnowledgeAssetsView,isolatedPrototype} from '../src/KnowledgeAssetsView';
test('interactive originals stay in an opaque sandbox, with network and navigation separated from the business app',()=>{
 const source='<!doctype html><html><head><base href="https://example.invalid"><meta http-equiv="refresh" content="0;url=https://example.invalid"></head><body><h1>业务原型</h1><script>document.body.dataset.fixture="yes"</script></body></html>';
 const isolated=isolatedPrototype(source);assert.match(isolated,/connect-src 'none'/);assert.match(isolated,/form-action 'none'/);assert.doesNotMatch(isolated,/<base|http-equiv="refresh"/);assert.match(isolated,/document.body.dataset.fixture/);
 const html=renderToStaticMarkup(<KnowledgeAssetsView asset={{id:'demo',kind:'prototype',name:'交互原型.html',html:source,bytes:source.length,sha256:'a'.repeat(64),source:{archive:'原始设计交付.zip',member:'交互原型.html'}}}/>);
 assert.match(html,/sandbox="allow-scripts allow-downloads"/);assert.doesNotMatch(html,/allow-same-origin|allow-popups|allow-top-navigation|target="_blank"/);assert.match(html,/不会调整当前计划/);assert.match(html,/来源、版本与原件校验/);
});
