import {appPath} from './app-path';
export type ValidationAsset={id:string;kind:string;title?:string;name:string;html?:string;bytes:number;sha256:string;private?:boolean;source:{path?:string;archive?:string;member?:string;workspace?:string;manifest?:string};files?:{name:string;bytes:number;sha256:string}[];fullInputFiles?:number;stageInputFiles?:number};
export function isolatedPrototype(html:string){
 const policy="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
 const guard=`<script>document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href]');if(a&&!(a.getAttribute('href').startsWith('#')||(a.hasAttribute('download')&&a.href.startsWith('blob:'))))e.preventDefault();},true);document.addEventListener('submit',function(e){e.preventDefault();},true);</script>`;
 return '<!doctype html><meta http-equiv="Content-Security-Policy" content="'+policy+'">'+guard+html.replace(/<!doctype[^>]*>/gi,'').replace(/<base\b[^>]*>/gi,'').replace(/<meta\b[^>]*http-equiv\s*=\s*["']?(?:refresh|content-security-policy)[^>]*>/gi,'');
}
export function KnowledgeAssetsView({asset}:{asset:ValidationAsset}){
 const download=appPath('/api/collaboration/assets/'+encodeURIComponent(asset.id)+'/download');
 return <section className="ai-validation-asset" aria-label="验证原件">
  <p className="ai-notice">{asset.kind==='prototype'?'这是保留原始数据的交互原型。所有操作仅发生在原型中，不会调整当前计划、规则或业务数据。':'这是验证用的原始资料。下载或查看资料不表示已在当前产品执行并通过验收。'}</p>
  {asset.fullInputFiles&&<p>本包包含 {asset.fullInputFiles} 类完整输入和 {asset.stageInputFiles} 类阶段输入，以及操作说明、预期断言、参考与候选结果、附图。两组输入应择一使用。</p>}
  <p><a className="ai-asset-download" href={download} download={asset.name}>{asset.kind==='prototype'?'下载原始原型文件':'下载完整原件'} ↓</a></p>
  {asset.kind==='prototype'&&asset.html&&<iframe title={asset.name} className="ai-prototype-frame" sandbox="allow-scripts allow-downloads" referrerPolicy="no-referrer" srcDoc={isolatedPrototype(asset.html)}/>}
  {!!asset.files?.length&&<details open={asset.kind==='dataset'}><summary>文件清单（{asset.files.length} 项）</summary><ul className="ai-asset-files">{asset.files.map(file=><li key={file.name}><span>{file.name}</span><small>{file.bytes.toLocaleString()} 字节</small></li>)}</ul></details>}
  <details className="ai-asset-provenance"><summary>来源、版本与原件校验</summary>
   <p>原文件：{asset.name}（{asset.bytes.toLocaleString()} 字节）。</p>
   <p>来源：{asset.source.archive||asset.source.path||asset.source.manifest}{asset.source.member&&' · 包内文件：'+asset.source.member}{asset.source.workspace&&' · '+asset.source.workspace}。</p>
   <p>原件 SHA-256：<code>{asset.sha256}</code>。读取和下载均核对原件校验值。</p>
  </details>
 </section>;
}
