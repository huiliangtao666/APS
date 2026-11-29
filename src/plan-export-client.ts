import html2canvas from 'html2canvas';
import {strToU8,zipSync} from 'fflate';
import type {QueryApi} from './QueryReportsTypes';

type Window={fromDate:string;toDateInclusive:string;offset:number};
type View={id:string;label:string;windows:any[];unavailable?:string};
type Renderer=(view:View,window:Window,packet:any,capture:(host:HTMLElement)=>Promise<void>)=>Promise<void>;
const escape=(value:unknown)=>String(value??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const bytes=(base64:string)=>Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
function styles(){return Array.from(document.styleSheets).map(sheet=>{try{return Array.from(sheet.cssRules).map(rule=>rule.cssText).join('\n');}catch{return '';}}).join('\n');}
function frozenMarkup(host:HTMLElement){
 const clone=host.cloneNode(true) as HTMLElement;
 const source=host.querySelectorAll('input,select,textarea'),target=clone.querySelectorAll('input,select,textarea');
 source.forEach((node,i)=>{const copy=target[i];if(node instanceof HTMLInputElement){copy.setAttribute('value',node.value);if(node.checked)copy.setAttribute('checked','');else copy.removeAttribute('checked');}if(node instanceof HTMLSelectElement)Array.from((copy as HTMLSelectElement).options).forEach((option,n)=>{option.selected=node.options[n].selected;if(option.selected)option.setAttribute('selected','');else option.removeAttribute('selected');});if(node instanceof HTMLTextAreaElement)copy.textContent=node.value;copy.setAttribute('disabled','');});
 clone.querySelectorAll('script,iframe').forEach(node=>node.remove());
 clone.querySelectorAll('a').forEach(node=>{node.removeAttribute('href');node.removeAttribute('target');});
 clone.querySelectorAll('button').forEach(node=>node.setAttribute('disabled',''));
 clone.removeAttribute('style');return clone.outerHTML;
}
export async function exportPlan(run:any,api:QueryApi,progress:(message:string)=>void,render:Renderer){
 const params=new URLSearchParams({inputHash:run.inputHash,resultHash:run.resultHash});
 const packet=await api('/workbooks/runs/'+encodeURIComponent(run.id)+'/plan-export?'+params);
 if(packet.contract!=='aps-plan-export:v1'||packet.identity.runId!==run.id||packet.identity.inputHash!==run.inputHash||packet.identity.resultHash!==run.resultHash||packet.views.length!==7)throw Error('导出来源与当前排程不一致');
 const {workbookBase64,...data}=packet,files:Record<string,Uint8Array>={'排程计划.xlsx':bytes(workbookBase64),'排程数据.json':strToU8(JSON.stringify(data,null,2))};
 const pages:{id:string;label:string;html:string;images:string[];window:Window}[]=[],captures:any[]=[];
 for(const view of packet.views as View[]){
  const windows=view.windows.length?view.windows:[{query:packet.range,total:0}];
  for(let block=0;block<windows.length;block++){
   const source=windows[block],count=['E3','E4','E7'].includes(view.id)?1:Math.max(1,Math.ceil(source.total/500));
   for(let page=0;page<count;page++){
    const window={fromDate:source.query.fromDate,toDateInclusive:source.query.toDateInclusive,offset:page*500};
    progress('正在生成 '+view.label+' · '+(block+1)+'/'+windows.length+' 段 · '+(page+1)+'/'+count+' 页…');
    await render(view,window,packet,async host=>{
     // Capture every scroll region after all view-owned reads settle. Tile both
     // axes to stay below browser canvas limits instead of truncating long plans.
     host.style.width=Math.max(1920,host.scrollWidth)+'px';
     await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
     const width=Math.ceil(host.scrollWidth),height=Math.ceil(host.scrollHeight),images:string[]=[];
     for(let y=0;y<height;y+=4096)for(let x=0;x<width;x+=4096){
      const canvas=await html2canvas(host,{backgroundColor:'#ffffff',scale:1,logging:false,width:Math.min(4096,width-x),height:Math.min(4096,height-y),x,y,scrollX:0,scrollY:0,windowWidth:width,windowHeight:1000,onclone:doc=>{const clone=doc.querySelector<HTMLElement>('.plan-export-stage');if(clone){clone.style.position='absolute';clone.style.left='0';clone.style.top='0';clone.style.zIndex='0';clone.querySelectorAll('select').forEach(select=>{const text=doc.createElement('span');text.textContent=Array.from(select.selectedOptions).map(option=>option.text).join('、');text.style.cssText='display:inline-flex;align-items:center;padding:3px 7px;min-height:28px;border:1px solid #cbd8e2;border-radius:4px;background:white;color:#243e52;font-size:12px;';select.replaceWith(text);});}}});
      const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(v=>v?resolve(v):reject(Error('截图生成失败')),'image/png'));
      const name='七视图截图/'+String(packet.views.indexOf(view)+1).padStart(2,'0')+'-'+view.label+'-段'+(block+1)+'-页'+(page+1)+'-幅'+(images.length+1)+'.png';
      files[name]=new Uint8Array(await blob.arrayBuffer());images.push(name);captures.push({view:view.id,...window,x,y,width:canvas.width,height:canvas.height,file:name});canvas.width=canvas.height=1;
     }
     pages.push({id:view.id,label:view.label,html:frozenMarkup(host),images,window});
    });
   }
  }
 }
 progress('正在打包排程数据与七视图…');
 const css=styles().replace(/<\/style/gi,'<\\/style');
 const navigation=packet.views.map((v:View)=>'<button type="button" data-view="'+v.id+'">'+escape(v.label)+'</button>').join('');
 const content=pages.map(p=>'<section class="export-page" data-view="'+p.id+'"><h2>'+escape(p.label)+' · '+escape(p.window.fromDate)+' 至 '+escape(p.window.toDateInclusive)+'</h2>'+p.html+'<details><summary>本页PNG截图（'+p.images.length+'幅）</summary>'+p.images.map(name=>'<a href="'+escape(name)+'"><img loading="lazy" alt="'+escape(p.label)+'" src="'+escape(name)+'"></a>').join('')+'</details></section>').join('');
 const html='<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escape(packet.planLabel)+' 排程计划</title><style>'+css+'\nbody{margin:0;padding:20px;background:#f5f7fa;font-family:Arial,"Microsoft YaHei",sans-serif}.export-nav{display:flex;gap:8px;flex-wrap:wrap;position:sticky;top:0;background:white;padding:12px;z-index:100}.export-page{overflow:auto;margin:16px 0}.export-page .plan-export-stage{position:static!important;left:auto!important;top:auto!important;z-index:auto!important;width:max-content;min-width:1920px}.export-page img{max-width:100%;display:block}.export-page button:disabled{opacity:1}.export-page .qr-fixed-heading nav{display:none}</style></head><body><h1>'+escape(packet.planLabel)+' · 排程计划</h1><p>'+escape(packet.range.fromDate)+' 至 '+escape(packet.range.toDateInclusive)+' · 冻结运行 '+escape(run.id)+'</p><p>解压后打开本页查看七视图；Excel及JSON保存完整数据。长日期窗口分段、长图分幅，窗口间占用记录可能重复，不能相加。</p><nav class="export-nav">'+navigation+'</nav>'+content+'<script>function choose(id){document.querySelectorAll(".export-page").forEach(function(e){e.hidden=e.dataset.view!==id});document.querySelectorAll(".export-nav button").forEach(function(b){b.setAttribute("aria-pressed",String(b.dataset.view===id))})}document.querySelectorAll(".export-nav button").forEach(function(b){b.onclick=function(){choose(b.dataset.view)}});choose("E2");</script></body></html>';
 files['打开排程计划.html']=strToU8(html);files['导出清单.json']=strToU8(JSON.stringify({contract:packet.contract,identity:packet.identity,range:packet.range,captures},null,2));
 const zipped=zipSync(files,{level:1}),blob=new Blob([zipped as BlobPart],{type:'application/zip'}),url=URL.createObjectURL(blob),anchor=document.createElement('a');
 anchor.href=url;anchor.download='排程计划-'+String(packet.planLabel).replace(/[^\p{L}\p{N}_.-]/gu,'_')+'-'+run.id+'.zip';document.body.appendChild(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
 return {files:Object.keys(files),captures};
}
