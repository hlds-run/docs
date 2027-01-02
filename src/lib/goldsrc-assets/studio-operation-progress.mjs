// Format measured stage progress without inventing a completion percentage or ETA.
const names={runtime:'Downloading archive decoder',read:'Reading archive',scan:'Inspecting archive',extract:'Extracting archive'};
const mib=n=>n<1024*1024?`${(n/1024).toFixed(0)} KiB`:`${(n/1024/1024).toFixed(1)} MiB`;
export function createOperationProgress(now=()=>performance.now()){
  let key='',started=0,startBytes=0;
  return (event,label=names[event?.phase]||event?.detail||'Preparing files')=>{
    const bytes=Number(event?.bytes),total=Number(event?.total),time=now();
    const nextKey=String(event?.phase??label)+'/'+total;
    if(nextKey!==key||bytes<startBytes){key=nextKey;started=time;startBytes=Number.isFinite(bytes)?bytes:0;}
    const known=Number.isFinite(total)&&total>0&&Number.isFinite(bytes)&&bytes>=0;
    const bounded=known?Math.min(bytes,total):bytes;
    const elapsed=(time-started)/1000,rate=elapsed>0?(bounded-startBytes)/elapsed:0;
    let detail='';
    if(known){detail=`${mib(bounded)} / ${mib(total)} · ${Math.floor(bounded/total*100)}%`;if(bounded<total&&elapsed>=.5&&rate>0){const seconds=Math.ceil((total-bounded)/rate);if(seconds<3600)detail+=` · ~${seconds>=60?Math.ceil(seconds/60)+' min':seconds+' s'} remaining`;}}
    else if(event?.phase==='scan'&&Number.isFinite(event.members))detail=`${event.members} entries`;
    else if(Number.isFinite(bytes)&&bytes>0)detail=`${mib(bytes)} processed`;
    return {label:detail?`${label} · ${detail}`:label,value:known?bounded/total*100:undefined};
  };
}

// Monitor the response body passed to the existing resolver, retaining its
// final URL for the resolver's provenance checks. Unknown response lengths
// remain indeterminate; totals describe active transfers, not the whole job.
export function meteredFetch(report,fetcher=fetch){
  const transfers=new Map();let sequence=0,last=0;
  const update=force=>{const now=performance.now();if(!force&&now-last<100)return;last=now;const rows=[...transfers.values()];report({phase:'download',bytes:rows.reduce((n,r)=>n+r.bytes,0),total:rows.length&&rows.every(r=>r.total>0&&r.bytes<=r.total)?rows.reduce((n,r)=>n+r.total,0):0});};
  return async(url,options)=>{
    const id=++sequence,row={bytes:0,total:0};transfers.set(id,row);update(true);
    let response;try{response=await fetcher(url,options);}catch(error){transfers.delete(id);update(true);throw error;}
    if(!response.ok||!response.body){transfers.delete(id);update(true);return response;}
    const encoding=response.headers.get('content-encoding'),length=Number(response.headers.get('content-length'));if((!encoding||encoding==='identity')&&Number.isFinite(length)&&length>0)row.total=length;
    update(true);
    const body=response.body.pipeThrough(new TransformStream({transform(chunk,controller){row.bytes+=chunk.byteLength;update(false);controller.enqueue(chunk);},flush(){update(true);}}));
    const monitored=new Response(body,{status:response.status,statusText:response.statusText,headers:response.headers});Object.defineProperty(monitored,'url',{value:response.url});return monitored;
  };
}
