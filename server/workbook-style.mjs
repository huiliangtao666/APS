const xml=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const col=i=>{let s='';do{s=String.fromCharCode(65+i%26)+s;i=Math.floor(i/26)-1;}while(i>=0);return s;};
export const workbookStyles='<?xml version="1.0" encoding="UTF-8"?>'+
 '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+
 '<fonts count="4"><font><sz val="11"/><color rgb="FF243E52"/><name val="等线"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="等线"/></font><font><b/><sz val="14"/><color rgb="FF194E77"/><name val="等线"/></font><font><b/><sz val="11"/><color rgb="FF194E77"/><name val="等线"/></font></fonts>'+
 '<fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF194E77"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF0F6FB"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDCEBF6"/><bgColor indexed="64"/></patternFill></fill></fills>'+
 '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFD5E1EB"/></left><right style="thin"><color rgb="FFD5E1EB"/></right><top style="thin"><color rgb="FFD5E1EB"/></top><bottom style="thin"><color rgb="FFD5E1EB"/></bottom><diagonal/></border></borders>'+
 '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6">'+
 '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'+
 '<xf numFmtId="49" fontId="1" fillId="2" borderId="1" xfId="0" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>'+
 '<xf numFmtId="49" fontId="2" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'+
 '<xf numFmtId="49" fontId="0" fillId="0" borderId="1" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>'+
 '<xf numFmtId="49" fontId="0" fillId="3" borderId="1" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>'+
 '<xf numFmtId="49" fontId="3" fillId="4" borderId="1" xfId="0" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>'+
 '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
const visualLength=value=>[...String(value??'')].reduce((sum,c)=>sum+(c.charCodeAt(0)>255?2:1),0);
function columnWidth(header,rows,index){
 if(/说明|规则|备注|依据|内容|意义/.test(header))return 58;
 if(/hash|链接/.test(header))return 35;
 const longest=Math.max(visualLength(header),...rows.slice(0,100).map(row=>visualLength(row[index])));
 return Math.max(14,Math.min(36,longest+3));
}
export function styledWorksheet(name,headers,rows,summary,{template=false,optionalFields=[]}={}){
 const widths=headers.map((h,i)=>columnWidth(h,rows,i)),last=col(headers.length-1),blankRows=template&&rows.length===0?Array.from({length:10},()=>headers.map(()=>'')):[],body=rows.length?rows:blankRows;
 const cell=(value,column,row,style)=>'<c r="'+col(column)+row+'" s="'+style+'" t="inlineStr"><is><t xml:space="preserve">'+xml(typeof value==='object'?JSON.stringify(value):value)+'</t></is></c>';
 const title=summary||name+(template?'｜深蓝表头为必填、浅蓝为可选；第3行起填写，保留第2行字段名称。':'');
 const lines='<row r="1" ht="42" customHeight="1">'+cell(title,0,1,2)+'</row><row r="2" ht="32" customHeight="1">'+headers.map((h,c)=>cell(h,c,2,optionalFields.includes(h)?5:1)).join('')+'</row>'+body.map((values,i)=>{
  const height=Math.min(135,Math.max(24,...values.map((v,c)=>Math.ceil(visualLength(v)/Math.max(1,widths[c]-2))*15+8)));
  return '<row r="'+(i+3)+'" ht="'+height+'" customHeight="1">'+headers.map((_,c)=>cell(values[c]??'',c,i+3,i%2?4:3)).join('')+'</row>';
 }).join('');
 return '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><tabColor rgb="FF194E77"/><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:'+last+Math.max(2,body.length+2)+'"/><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="2" topLeftCell="A3" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A3" sqref="A3"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="24"/><cols>'+headers.map((h,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+widths[i]+'" customWidth="1"/>').join('')+'</cols><sheetData>'+lines+'</sheetData><autoFilter ref="A2:'+last+Math.max(2,body.length+2)+'"/>'+(headers.length>1?'<mergeCells count="1"><mergeCell ref="A1:'+last+'1"/></mergeCells>':'')+'<pageMargins left="0.3" right="0.3" top="0.5" bottom="0.5" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>';
}
