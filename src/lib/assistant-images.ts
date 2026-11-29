export const assistantImageExtensions={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'} as const;
export type AssistantImageType=keyof typeof assistantImageExtensions;
export type AssistantImage={type:AssistantImageType;data:string};
export const assistantImageLimit=3;
export const assistantImageTotalBytes=8*1024*1024;

export function isAssistantImageType(type:string):type is AssistantImageType{
 return Object.prototype.hasOwnProperty.call(assistantImageExtensions,type);
}

export function encodeImage(file:File):Promise<AssistantImage>{
 const type=file.type;
 return new Promise((resolve,reject)=>{
  const unreadable=()=>reject(Error('图片无法读取，请重新粘贴。'));
  if(!isAssistantImageType(type)){unreadable();return;}
  const reader=new FileReader();
  reader.onload=()=>{
   const data=typeof reader.result==='string'?reader.result.split(',')[1]:undefined;
   if(data)resolve({type,data});else unreadable();
  };
  reader.onerror=reader.onabort=unreadable;
  reader.readAsDataURL(file);
 });
}
