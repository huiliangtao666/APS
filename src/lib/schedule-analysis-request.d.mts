export function scheduleAnalysisPrompt(analysis:any,companion?:boolean,resume?:boolean):string;
export const confidenceLabels:Record<string,string>;
export function confirmScheduleAnalysisHost(bridge:{getViewer:(options:{timeoutMs:number})=>Promise<any>}):Promise<any>;
export function scheduleAnalysisProgress(analysis:any,now?:number):string|null;
export function readScheduleAnalysisContinuation(api:(path:string)=>Promise<any>,identity:any,id:string,allowPending?:boolean):Promise<any>;
