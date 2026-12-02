import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import express from 'express';
import {createDataAssetCatalog} from '../server/collaboration-data-assets.mjs';
import {createCollaborationRouter} from '../server/collaboration-routes.mjs';
const graphText=fs.readFileSync(new URL('../public/knowledge/aps-ontology-v7.html.txt',import.meta.url),'utf8');
const schemaText=fs.readFileSync(new URL('../server/workbook-schema.json',import.meta.url),'utf8');
const catalog=createDataAssetCatalog({graphText,schemaText});
test('the complete graph stays byte-identical and every declared type has a separately queryable asset',()=>{
 const page=catalog.list({category:''});
 assert.equal(page.source.graph.sha256,'201ed2e9a501efbab5b6bee602b2b5dc8e914eaf9316e92fb077fe2cc3522dc5');
 assert.deepEqual(page.totals,{assets:6266,currentTables:40,currentFields:514,graphTables:65,graphFields:764,entities:19,properties:574,sourceMappings:565});
 const counts=Object.fromEntries(page.categories.map(c=>[c.id,c.count]));
 assert.equal(counts.table,105);assert.equal(counts.field,1278);assert.equal(counts.entity,19);assert.equal(counts.property,574);
 assert.equal(counts.definition,48);assert.equal(counts.relation,52);assert.equal(counts.variant,60);assert.equal(counts.dependency,228);assert.equal(counts.mapping,565);assert.equal(counts.path,16);assert.equal(counts.action,66);assert.equal(counts.constraint,444);assert.equal(counts.reference,2793);
});
test('current tables, graph source structures and conceptual suggestions keep separate identities and declarations',()=>{
 assert.equal(catalog.list({category:'table',scope:'current'}).total,40);
 assert.equal(catalog.list({category:'table',scope:'v7',kind:'概念建议'}).total,9);
 const table=catalog.list({category:'table',scope:'current',q:'物料主数据'}).items.find(row=>row.title==='物料主数据');assert.ok(table);
 const detail=catalog.detail(table.id);assert.ok(detail.children.length>10);assert.equal(detail.scope,'current');
 const field=detail.children.find(c=>c.label==='物料编号');assert.ok(field);
 const dictionary=catalog.detail(field.id);assert.equal(dictionary.facts.字段名称,'物料编号');assert.match(dictionary.summary,/输入字段/);assert.ok(dictionary.links.some(l=>l.id===table.id));assert.match(field.note,/输入字段/);
 const counterpart=dictionary.links.find(l=>l.group==='版本对照');assert.ok(counterpart);assert.equal(catalog.detail(counterpart.id).scope,'v7');
 assert.notEqual(counterpart.id,dictionary.id,'matching names do not collapse versions');
});
test('explicit field bindings and relations can be traversed in both directions without inferring new bindings',()=>{
 const bindings=catalog.list({category:'mapping',limit:100});assert.equal(bindings.total,565);
 const binding=catalog.detail(bindings.items[0].id);assert.equal(binding.links.length,2);
 for(const link of binding.links){const endpoint=catalog.detail(link.id);assert.ok(endpoint.incoming.some(ref=>ref.id===binding.id));}
 const relation=catalog.detail(catalog.list({category:'relation',limit:1}).items[0].id);
 assert.ok(relation.links.some(link=>link.category==='definition'));assert.ok(relation.links.some(link=>link.category==='variant'));
 assert.ok(catalog.list({category:'metric'}).items.every(item=>catalog.detail(item.id).metric));
});
test('search, scope and pagination operate before slicing; malformed queries are rejected without file access',()=>{
 const all=catalog.list({category:'field',q:'客户等级',limit:100});assert.ok(all.total>=2);assert.ok(all.items.some(i=>i.scope==='current'));assert.ok(all.items.some(i=>i.scope==='v7'));
 const first=catalog.list({category:'field',limit:2,page:1}),second=catalog.list({category:'field',limit:2,page:2});assert.equal(first.total,1278);assert.ok(!first.items.some(a=>second.items.some(b=>a.id===b.id)));
 for(const query of [{q:['x']},{category:'unknown'},{scope:'../.env'},{page:0},{limit:101},{q:'a'.repeat(201)}])assert.throws(()=>catalog.list(query),{status:422});
 for(const id of ['../.env','__proto__','https://evil.test', 'DA-'+'0'.repeat(20)])assert.throws(()=>catalog.detail(id),{status:404});
});
test('the default directory covers every asset and facets remain usable after selecting a kind or status',()=>{
 const all=catalog.list();assert.equal(all.total,6266);assert.equal(all.items.length,40);
 const sources=catalog.list({category:'table',scope:'v7'}),kind=sources.kinds[0];
 const narrowed=catalog.list({category:'table',scope:'v7',kind});
 assert.deepEqual(narrowed.kinds,sources.kinds,'selecting a kind must not hide alternative kinds');
 assert.ok(narrowed.items.every(item=>item.kind===kind));
 const status=narrowed.statuses[0],filtered=catalog.list({category:'table',scope:'v7',kind,status});
 assert.deepEqual(filtered.statuses,narrowed.statuses);
 assert.ok(filtered.items.every(item=>item.kind===kind&&item.status===status));
 const empty=catalog.list({q:'没有这样的资产XYZ',page:999});assert.equal(empty.total,0);assert.equal(empty.page,1);assert.equal(empty.pages,1);
 const last=catalog.list({category:'field',limit:100,page:999});assert.equal(last.page,13);assert.equal(last.items.length,78);
 assert.throws(()=>catalog.list({status:['x']}),{status:422});
});
test('asset-specific facets filter actual field definitions, relation participants and source mappings',()=>{
 const fields=catalog.list({category:'field'});
 assert.deepEqual(fields.filters.map(item=>item.label),['所属表','数据类型']);
 const fieldQuery={category:'field',facets:JSON.stringify({table:'物料主数据',datatype:'文字'}),limit:100};
 const filtered=catalog.list(fieldQuery);assert.ok(filtered.total>0);
 for(const row of filtered.items){const detail=catalog.detail(row.id);assert.equal(detail.table,'物料主数据');assert.equal(detail.facts.数据类型,'文字');}
 const tableChoices=catalog.list({category:'field',facets:JSON.stringify({table:'物料主数据'})});
 assert.deepEqual(tableChoices.filters.find(item=>item.key==='table').options,fields.filters.find(item=>item.key==='table').options,'retain other table choices after selecting a table');
 const model=JSON.parse(graphText.match(/<script id="model" type="application\/json">([\s\S]*?)<\/script>/)[1]);
 const entities=new Map(model.nodes.map(item=>[item.id,item.title])),tables=new Map(model.sourceTables.map(item=>[item.id,item.title]));
 const firstMapping=catalog.detail(catalog.list({category:'mapping',limit:1}).items[0].id),raw=firstMapping.raw;
 const mapped=catalog.list({category:'mapping',facets:JSON.stringify({table:tables.get(raw.table),owner:entities.get(raw.owner)}),limit:100});assert.ok(mapped.total>0);
 for(const item of mapped.items){const definition=catalog.detail(item.id).raw;assert.equal(tables.get(definition.table),tables.get(raw.table));assert.equal(entities.get(definition.owner),entities.get(raw.owner));}
 const firstRelation=model.relations[0],involved=entities.get(firstRelation.a);
 const relations=catalog.list({category:'definition',facets:JSON.stringify({entity:involved}),limit:100});assert.ok(relations.total>0);
 for(const item of relations.items)assert.ok(catalog.detail(item.id).raw.applications.some(id=>{const relation=model.relations.find(item=>item.id===id);return [relation.a,relation.b].some(id=>entities.get(id)===involved);}));
 assert.deepEqual(catalog.list({category:'property'}).filters.map(item=>item.label),['所属本体','属性角色']);
 assert.deepEqual(catalog.list({category:'storage'}).filters,[],'six storage entries need no redundant constant dropdown');
 for(const facets of ['[]','null','{bad',JSON.stringify({unknown:'x'}),JSON.stringify({table:['x']})])assert.throws(()=>catalog.list({category:'field',facets}),{status:422});
 assert.throws(()=>catalog.list({category:'field',facets:{table:'x'}}),{status:422});
});
test('actual metadata routes expose read-only catalog and details without GitHub or business data calls',async t=>{
 const app=express();app.use('/collaboration',createCollaborationRouter({dataAssets:()=>catalog,knowledge:{},rules:{}}));
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 const base='http://127.0.0.1:'+server.address().port+'/collaboration/data-assets';
 const listing=await fetch(base+'?category=entity');assert.equal(listing.status,200);assert.match(listing.headers.get('cache-control'),/no-store/);
 const body=await listing.json();assert.equal(body.total,19);
 const response=await fetch(base+'/'+body.items[0].id);assert.equal(response.status,200);assert.ok((await response.json()).children.length);
 assert.equal((await fetch(base+'?q[]=x')).status,422);assert.equal((await fetch(base+'/'+body.items[0].id,{method:'POST'})).status,404);
});
