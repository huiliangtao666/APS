import {useEffect,useState} from 'react';

export function ScreenshotPreview({file,label,onRemove,busy}:{file:File;label:string;onRemove:()=>void;busy:boolean}){
 const [src,setSrc]=useState<string>();
 useEffect(()=>{
  const url=URL.createObjectURL(file);
  setSrc(url);
  return()=>URL.revokeObjectURL(url);
 },[file]);
 return <li className="aps-ai-screenshot">
  {src&&<img src={src} alt={label}/>}
  <button type="button" disabled={busy} onClick={onRemove} aria-label={'移除'+label}>移除</button>
 </li>;
}
export function AgentIcon(){
 return <svg className="aps-ai-agent" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
  <path d="M16 8V5m-8 9H6v7h2m16-7h2v7h-2" fill="none" stroke="#3a7d93" strokeWidth="2" strokeLinecap="round"/>
  <circle cx="16" cy="4" r="2.2" fill="#e6a14c"/>
  <rect x="8" y="8" width="16" height="18" rx="5" fill="#effbfe" stroke="#3a7d93" strokeWidth="1.6"/>
  <rect x="10.5" y="12" width="11" height="9" rx="3" fill="#214b64"/>
  <circle cx="13.5" cy="16" r="1.15" fill="#a4eef5"/><circle cx="18.5" cy="16" r="1.15" fill="#a4eef5"/>
  <path d="M14.5 18.5q1.5 1.5 3 0" fill="none" stroke="#a4eef5" strokeLinecap="round"/>
  <path d="M27.5 4v5m-2.5-2.5h5" stroke="#d68736" strokeWidth="1.3" strokeLinecap="round"/>
 </svg>;
}
