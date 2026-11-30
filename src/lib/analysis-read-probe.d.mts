export function withAnalysisReadDeadline<T>(produce:(signal:AbortSignal)=>Promise<T>,timeoutMs?:number):Promise<T>;
export function probeAnalysisReads(api:(path:string,body:object)=>Promise<any>,analysis:any,report:(event:any)=>void,checkCurrent?:()=>boolean):Promise<void>;
