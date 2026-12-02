import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {KnowledgeMarkdown,resolveKnowledgeLink} from '../src/KnowledgeReader';
const base='https://github.com/huiliangtao666/APS/blob/'+'a'.repeat(40)+'/docs/requirements/baselines/V2/design.md';
test('document rendering preserves business structure while links stay in the detail pane',()=>{
 const html=renderToStaticMarkup(<KnowledgeMarkdown base={base} onOpen={()=>{}} text={'# APS 需求设计说明 V2\n\n[业务规则](#业务规则)\n\n## 业务规则\n\n> 由业务确认。\n\n| 规则 | 说明 |\n| --- | --- |\n| 交期 | 按需求交期安排。 |\n\n1. 核对需求。\n2. 确认试排。\n\n[设计依据](../README.md)\n\n<script>alert(1)</script>\n\n[危险](javascript:alert(1))\n\n![图](https://evil.test/track.png)'}/>);
 assert.match(html,/<table>/);assert.match(html,/<blockquote>/);assert.match(html,/<ol>/);assert.match(html,/knowledge-heading-业务规则/);assert.match(html,/<button[^>]*>设计依据<\/button>/);
 assert.doesNotMatch(html,/<script|<iframe|<img|target="_blank"|href="javascript:|src="https:\/\/evil/);
 assert.equal(resolveKnowledgeLink('../README.md',base),'https://github.com/huiliangtao666/APS/blob/'+'a'.repeat(40)+'/docs/requirements/baselines/README.md');
 assert.equal(resolveKnowledgeLink('javascript:alert(1)',base),undefined);
});
test('the actual V2 chapter-anchor format survives HTML exclusion and keeps its chapter heading',()=>{
 const html=renderToStaticMarkup(<KnowledgeMarkdown base={base} onOpen={()=>{}} text={'## 目录\n\n[业务目标](#chapter-2)\n\n<a id="chapter-2"></a>\n## 2 业务目标、范围与系统边界\n\n业务正文。'}/>);
 assert.match(html,/<h2 id="knowledge-heading-chapter-2">2 业务目标、范围与系统边界<\/h2>/);assert.match(html,/业务正文/);assert.doesNotMatch(html,/<a /);
});
