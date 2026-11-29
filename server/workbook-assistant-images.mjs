import {createHash} from 'node:crypto';
import {assistantImageExtensions,assistantImageLimit,assistantImageTotalBytes,isAssistantImageType} from '../src/lib/assistant-images.ts';

const pngSignature=Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]);
const jpegSignature=Buffer.from([0xff,0xd8,0xff]);
const invalid=()=>Object.assign(Error('图片无法读取，请重新粘贴 PNG、JPEG 或 WebP 图片。'),{status:422,code:'ASSISTANT_IMAGE_INVALID'});
const tooLarge=()=>Object.assign(Error('每条消息最多添加 3 张图片，总大小不得超过 8 MB。'),{status:413,code:'ASSISTANT_IMAGES_LIMIT'});

function matchesImage(type,bytes){
 if(type==='image/png')return bytes.length>=33&&bytes.subarray(0,8).equals(pngSignature)&&bytes.toString('ascii',12,16)==='IHDR';
 if(type==='image/jpeg')return bytes.length>3&&bytes.subarray(0,3).equals(jpegSignature);
 return bytes.length>=12&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP';
}

export function readAssistantImages(value){
 if(value===undefined)return [];
 if(!Array.isArray(value))throw invalid();
 if(value.length>assistantImageLimit)throw tooLarge();
 let remaining=assistantImageTotalBytes;
 return value.map((image,index)=>{
  const {type,data}=image||{};
  if(typeof type!=='string'||!isAssistantImageType(type)||typeof data!=='string'||!data)throw invalid();
  if(data.length>4*Math.ceil(remaining/3))throw tooLarge();
  const bytes=Buffer.from(data,'base64');
  remaining-=bytes.length;
  if(remaining<0)throw tooLarge();
  if(bytes.toString('base64')!==data||!matchesImage(type,bytes))throw invalid();
  return {type,bytes,name:'screenshot-'+(index+1)+'.'+assistantImageExtensions[type],digest:createHash('sha256').update(bytes).digest('hex')};
 });
}
