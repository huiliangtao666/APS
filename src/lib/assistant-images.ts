export const assistantImageExtensions={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'} as const;
export type AssistantImageType=keyof typeof assistantImageExtensions;
export type AssistantImage={type:AssistantImageType;data:string};
export const assistantImageLimit=3;
export const assistantImageTotalBytes=8*1024*1024;

export function isAssistantImageType(type:string):type is AssistantImageType{
 return Object.prototype.hasOwnProperty.call(assistantImageExtensions,type);
}
