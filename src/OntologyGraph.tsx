import {useEffect,useState} from 'react';
import {appPath} from './app-path';

const documentPath='/knowledge/aps-ontology-v7.html.txt';
const policy=`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; base-uri 'none'; form-action 'none'">`;

export function OntologyGraph(){
 const [html,setHtml]=useState<string>(),[error,setError]=useState(''),[attempt,retry]=useState(0);
 const [expanded,setExpanded]=useState(false);
 useEffect(()=>{
  const controller=new AbortController();
  fetch(appPath(documentPath),{signal:controller.signal}).then(response=>{
   if(!response.ok||!response.headers.get('content-type')?.startsWith('text/plain'))throw Error('知识图谱文件暂时无法读取。');
   return response.text();
  }).then(document=>{
   if(controller.signal.aborted)return;
   if(!/<head>/i.test(document))throw Error('知识图谱文件内容不完整。');
   setHtml(document.replace(/<head>/i,head=>head+policy));
  }).catch(reason=>{if(!controller.signal.aborted)setError(reason.message||'知识图谱文件暂时无法读取。');});
  return()=>controller.abort();
 },[attempt]);
 useEffect(()=>{
  if(!expanded)return;
  const close=(event:KeyboardEvent)=>{if(event.key==='Escape')setExpanded(false);};
  window.addEventListener('keydown',close);
  return()=>window.removeEventListener('keydown',close);
 },[expanded]);
 if(error)return <p role="alert">{error} <button type="button" onClick={()=>{setError('');retry(value=>value+1);}}>重试</button></p>;
 if(!html)return <p role="status">正在加载知识图谱…</p>;
 return <div className={`ai-ontology-frame${expanded?' is-expanded':''}`} role={expanded?'dialog':undefined} aria-label="生产排程知识图谱">
  <div className="ai-ontology-controls">
   <p>点击流程步骤聚焦业务对象，选择字段或连线追溯来源。</p>
   <button type="button" onClick={()=>setExpanded(value=>!value)}>{expanded?'退出全屏':'全屏查看'}</button>
  </div>
  <iframe title="APS 生产排程知识图谱 v7" srcDoc={html} sandbox="allow-scripts allow-downloads"/>
 </div>;
}
