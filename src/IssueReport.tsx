import {useEffect,useId,useRef,useState,type ClipboardEvent,type PointerEvent} from 'react';
import {createPortal} from 'react-dom';
import {ScreenshotPreview} from './AssistantVisuals';
import {assistantImageLimit,assistantImageTotalBytes,encodeImage,isAssistantImageType} from './lib/assistant-images';
import {issueUpdated,type IssueContext,type IssueSummary} from './issue-types';
import type {QueryApi} from './QueryReportsTypes';

type DraftImage={id:string;file:File};
type Position={left:number;top:number};
export function IssueReport({api,context,onView}:{api:QueryApi;context:IssueContext;onView:(id:string)=>void}){
 const id=useId(),windowRef=useRef<HTMLElement>(null),launcher=useRef<HTMLButtonElement>(null),descriptionField=useRef<HTMLTextAreaElement>(null);
 const files=useRef<HTMLInputElement>(null),requestId=useRef<string>(),submitting=useRef(false);
 const drag=useRef<{pointerId:number;x:number;y:number;left:number;top:number}>();
 const [source,setSource]=useState<IssueContext>();
 const [open,setOpen]=useState(false),[position,setPosition]=useState<Position>(),[reporter,setReporter]=useState(''),[description,setDescription]=useState('');
 const [images,setImages]=useState<DraftImage[]>([]),[submitted,setSubmitted]=useState<IssueSummary>();
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{
  if(!open)return;
  let live=true;
  api('/issues/viewer').then(viewer=>{if(live)setReporter(value=>value||viewer.name);}).catch(e=>{if(live)setError(e.message);});
  return()=>{live=false;};
 },[open,api]);
 useEffect(()=>{
  if(open)descriptionField.current?.focus({preventScroll:true});
 },[open]);
 function fit(left:number,top:number){
  const bounds=windowRef.current?.getBoundingClientRect();
  if(!bounds)return;
  setPosition({left:Math.max(8,Math.min(left,window.innerWidth-bounds.width-8)),top:Math.max(8,Math.min(top,window.innerHeight-bounds.height-8))});
 }
 useEffect(()=>{
  if(!open||!position)return;
  const clamp=()=>{const rect=windowRef.current?.getBoundingClientRect();if(rect)fit(rect.left,rect.top);};
  window.addEventListener('resize',clamp);
  return()=>window.removeEventListener('resize',clamp);
 },[open,!!position]);
 function start(event:PointerEvent<HTMLElement>){
  if(event.button!==0||(event.target as HTMLElement).closest('button')||!windowRef.current)return;
  const {left,top}=windowRef.current.getBoundingClientRect();
  drag.current={pointerId:event.pointerId,x:event.clientX,y:event.clientY,left,top};
  event.currentTarget.setPointerCapture(event.pointerId);
 }
 function move(event:PointerEvent<HTMLElement>){
  const current=drag.current;
  if(current?.pointerId===event.pointerId)fit(current.left+event.clientX-current.x,current.top+event.clientY-current.y);
 }
 function minimize(){
  drag.current=undefined;
  setOpen(false);
  requestAnimationFrame(()=>launcher.current?.focus({preventScroll:true}));
 }
 function addFiles(added:File[]){
  if(submitting.current||!added.length)return;
  if(added.some(file=>!file.size||!isAssistantImageType(file.type))){
   setError('请选择 PNG、JPEG 或 WebP 截图。');return;
  }
  if(images.length+added.length>assistantImageLimit||[...images.map(image=>image.file),...added].reduce((n,file)=>n+file.size,0)>assistantImageTotalBytes){
   setError('最多附 3 张截图，总大小不超过 8 MB。');return;
  }
  requestId.current=undefined;
  setError('');
  setImages(current=>[...current,...added.map(file=>({id:crypto.randomUUID(),file}))]);
 }
 function paste(event:ClipboardEvent<HTMLFormElement>){
  const added=[...event.clipboardData.files].filter(file=>file.type.startsWith('image/'));
  if(!added.length)for(const item of event.clipboardData.items){
   const file=item.kind==='file'&&item.getAsFile();
   if(file&&file.type.startsWith('image/'))added.push(file);
  }
  if(!added.length)return;
  if(!event.clipboardData.getData('text/plain'))event.preventDefault();
  addFiles(added);
 }
 async function submit(){
  if(submitting.current||!description.trim()||!reporter.trim())return;
  submitting.current=true;setBusy(true);setError('');
  try{
   const screenshots=await Promise.all(images.map(image=>encodeImage(image.file)));
   requestId.current??=crypto.randomUUID();
   const saved=await api('/issues',{id:requestId.current,reporter,description,context:source??context,images:screenshots}) as IssueSummary;
   setSubmitted(saved);setDescription('');setImages([]);setSource(undefined);requestId.current=undefined;
   issueUpdated(saved);
  }catch(e){setError((e as Error).message);}
  finally{submitting.current=false;setBusy(false);}
 }
 if(typeof document==='undefined')return null;
 const captured=source??context;
 return createPortal(<>
  {!open&&<button type="button" className="issue-report-launcher" ref={launcher} aria-haspopup="dialog"
   onClick={()=>{setSource(value=>value??context);setSubmitted(undefined);setOpen(true);}}>问题提报</button>}
  {open&&<aside className="aps-ai-window issue-report-window" role="dialog" aria-modal="false" aria-labelledby={id}
   style={position?{...position,right:'auto',bottom:'auto'}:undefined} ref={windowRef}
   onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();minimize();}}}>
   <header onPointerDown={start} onPointerMove={move} onPointerUp={()=>{drag.current=undefined;}} onPointerCancel={()=>{drag.current=undefined;}}>
    <h2 id={id} tabIndex={0} title="拖动标题或使用方向键移动"
     onKeyDown={e=>{const offsets:Record<string,[number,number]>={ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,-12],ArrowDown:[0,12]};const offset=offsets[e.key],rect=windowRef.current?.getBoundingClientRect();if(offset&&rect){e.preventDefault();fit(rect.left+offset[0],rect.top+offset[1]);}}}>问题提报</h2>
    <div className="issue-header-actions">
     <button type="button" aria-label="最小化问题提报" title="最小化" onClick={minimize}>−</button>
     <button type="button" aria-label="关闭问题提报" title="关闭" onClick={minimize}>×</button>
    </div>
   </header>
   {submitted?<div className="issue-report-success" role="status"><strong>已提交 {submitted.number}</strong>
    <button type="button" onClick={()=>{minimize();onView(submitted.id);}}>查看问题</button>
    <button type="button" onClick={()=>{setSubmitted(undefined);setSource(context);}}>继续提报</button>
   </div>:<form className="issue-report-form" onSubmit={e=>{e.preventDefault();void submit();}} onPaste={paste}>
    <label>提报人<input value={reporter} maxLength={100} required disabled={busy} onChange={e=>{requestId.current=undefined;setReporter(e.target.value);}}/></label>
    <label>问题描述<textarea ref={descriptionField} value={description} rows={5} maxLength={6000} required disabled={busy}
     placeholder="描述遇到的问题、操作步骤和预期结果" onChange={e=>{requestId.current=undefined;setDescription(e.target.value);}}/></label>
    <div className="issue-attachment-actions"><button type="button" disabled={busy} onClick={()=>files.current?.click()}>添加截图</button>
     <input ref={files} type="file" hidden multiple accept="image/png,image/jpeg,image/webp" onChange={e=>{addFiles(Array.from(e.target.files||[]));e.target.value='';}}/>
     <small>也可直接粘贴，最多 3 张，共 8 MB</small>
    </div>
    {!!images.length&&<ul className="aps-ai-screenshots" aria-label="待提交截图">{images.map((item,index)=><ScreenshotPreview key={item.id} file={item.file}
     label={'截图 '+(index+1)} busy={busy} onRemove={()=>{requestId.current=undefined;setImages(current=>current.filter(image=>image.id!==item.id));}}/>)}</ul>}
    <dl className="issue-origin"><dt>来源页面</dt><dd>{captured.page}</dd>{captured.businessDate&&<><dt>业务日期</dt><dd>{captured.businessDate}</dd></>}
     {captured.datasetId&&<><dt>数据集 / 排程</dt><dd>{[captured.datasetId,captured.planLabel].filter(Boolean).join(' · ')}</dd></>}</dl>
    {error&&<p className="issue-error" role="alert">{error}</p>}
    <footer><button type="submit" className="issue-primary" disabled={busy||!description.trim()||!reporter.trim()}>{busy?'正在提交…':'提交问题'}</button></footer>
   </form>}
  </aside>}
 </>,document.body);
}
