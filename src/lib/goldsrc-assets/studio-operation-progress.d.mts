export type OperationProgress={phase?:string;bytes?:number;total?:number;members?:number;detail?:string};
export type ProgressReceipt={label:string;value?:number};
export function createOperationProgress(now?:()=>number):(event:OperationProgress,label?:string)=>ProgressReceipt;
export function meteredFetch(report:(event:OperationProgress)=>void,fetcher?:typeof fetch):typeof fetch;
