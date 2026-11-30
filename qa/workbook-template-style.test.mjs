import test from 'node:test';
import assert from 'node:assert/strict';
import {businessWorkbookTemplate,parameterWorkbook,workbookTables} from '../server/parameter-workbook-export.mjs';
import {parseWorkbook} from '../server/workbook-parse.mjs';
import {workbookSchema} from '../server/workbook-model.mjs';
function entries(buffer){const result=new Map();let at=0;while(buffer.readUInt32LE(at)===0x04034b50){const size=buffer.readUInt32LE(at+18),nameSize=buffer.readUInt16LE(at+26),extraSize=buffer.readUInt16LE(at+28),name=buffer.subarray(at+30,at+30+nameSize).toString(),start=at+30+nameSize+extraSize;result.set(name,buffer.subarray(start,start+size).toString());at=start+size;}return result;}
for(const [name,make] of [['business',()=>businessWorkbookTemplate(workbookSchema)],['parameter',()=>parameterWorkbook()]])test(name+' template has real styles, frozen headers, widths and no populated input defaults',()=>{
 const buffer=make(),files=entries(buffer),styles=files.get('xl/styles.xml');assert.ok(styles.includes('FF194E77'));assert.ok(styles.includes('wrapText="1"'));assert.ok(styles.includes('numFmtId="49"'));
 assert.ok(files.get('xl/_rels/workbook.xml.rels').includes('relationships/styles'));assert.ok(files.get('[Content_Types].xml').includes('/xl/styles.xml'));
 for(const [key,value] of files)if(key.startsWith('xl/worksheets/')){assert.ok(value.includes('state="frozen"'));assert.ok(value.includes('topLeftCell="A3"'));assert.ok(value.includes('customWidth="1"'));assert.ok(value.includes('<autoFilter'));assert.ok(value.includes('customHeight="1"'));}
 const parsed=parseWorkbook(buffer,workbookSchema);assert.deepEqual(parsed.issues,[]);
 if(name==='business'){for(const rows of Object.values(parsed.tables))assert.equal(rows.length,0);assert.ok(files.get('xl/worksheets/sheet1.xml').includes('填写说明'));}
 else{assert.ok(parsed.parameterDefinitions.length>0);assert.equal(parsed.tables['配置参数'].length,0);assert.ok(parsed.parameterAnnotations.reference.some(s=>s.sheet==='阅读说明'&&s.rows.some(r=>r['填写说明']?.includes('字面值'))));}
});
test('styled workbook preserves headers, leading zero identifiers and literal values when reimported',()=>{
 const schema={version:'SYN',tables:{记录:{kind:'输入',key:'编号',fields:[{name:'编号'},{name:'值'}]}}};
 const parsed=parseWorkbook(workbookTables([['记录',['编号','值'],[['0001','0'],['0002','含中文 & 符号 < >']]]]),schema);
 assert.deepEqual(parsed.issues,[]);assert.deepEqual(parsed.tables.记录.map(r=>[r.编号,r.值]),[['0001','0'],['0002','含中文 & 符号 < >']]);
});
