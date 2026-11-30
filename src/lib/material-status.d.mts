export const materialHelp:Record<string,string>;
export function materialQualityLabel(value:unknown):string;
export function materialNumber(value:unknown):number|null;
export function stockQuality(row:Record<string,unknown>):{qualified:boolean;pending:boolean;inspecting:boolean;frozen:boolean;passed:boolean;known:boolean;label:string;reason:string};
export function purchaseConfirmation(status:unknown):{confirmed:boolean;reason:string};
export function purchaseBalance(row:Record<string,unknown>):{confirmed:boolean;proposed:boolean;unconfirmedOrder:boolean;quantity:number|null;received:number|null;inTransit:number|null;ordered:number|null;cancelled:number|null;invalid:boolean;eligible:boolean;reason:string;balanceBasis:string};
