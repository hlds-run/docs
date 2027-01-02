import {readMapArchiveReport} from './map-archive-report.ts'
import type {ArchiveProgress} from './read-map-archive.ts'

type GoRuntime = { importObject: WebAssembly.Imports; env: Record<string,string>; run(instance: WebAssembly.Instance): Promise<void> }
type GoResult = { format?: string; skipped?: number; skippedEntries?: unknown; error?: string }
const scope = self as unknown as {
  Go: new () => GoRuntime
  studioUnpackMapArchive?: (data: Uint8Array, onMember: (path: string, value: Uint8Array<ArrayBuffer>) => void, options:{mode:string;filename:string;onProgress:(progress:ArchiveProgress)=>void}) => GoResult
  onmessage: ((message: MessageEvent<{file: File;mode?:string}>) => void) | null
  postMessage(value: unknown, transfer?: Transferable[]): void
}

const base = ((import.meta as ImportMeta&{env:{BASE_URL:string}}).env.BASE_URL).replace(/\/+$/, '')
const runtime = base + '/map-archive-runtime/v2/'
const MAX_MODULE_BYTES = 12 * 1024 * 1024

async function boundedBody(stream: ReadableStream<Uint8Array>, report?: (bytes:number)=>void): Promise<Uint8Array<ArrayBuffer>> {
  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  let length = 0
  try {
    while (true) {
      const current = await reader.read()
      if (current.done) break
      length += current.value.byteLength
      if (length > MAX_MODULE_BYTES) throw new Error('The local decoder exceeded its static module size limit.')
      chunks.push(current.value); report?.(length)
    }
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock() }
  const bytes = new Uint8Array(length)
  let at = 0
  for (const chunk of chunks) { bytes.set(chunk,at); at += chunk.byteLength }
  return bytes
}

scope.onmessage = async ({ data }) => {
  scope.onmessage = null // One archive and runtime per dedicated worker.
  try {
    const execUrl = new URL(runtime + 'wasm_exec.js',location.origin)
    await import(/* @vite-ignore */ execUrl.href)
    const response = await fetch(runtime + 'map-archive.wasm.gz',{credentials:'same-origin',mode:'same-origin',redirect:'error'})
    if (!response.ok || !response.body) throw new Error('The browser could not load the local archive decoder.')
    const size=Number(response.headers.get('Content-Length'))||0;
    const total=response.headers.get('Content-Encoding')?0:size;
    const reportProgress=(progress:ArchiveProgress)=>scope.postMessage({progress});
    let bytes = await boundedBody(response.body,n=>reportProgress({phase:'runtime',bytes:n,total}))
    // Static hosts may serve the gzip file itself or decode Content-Encoding.
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
      if (typeof DecompressionStream !== 'function') throw new Error('This browser cannot load the compressed local archive decoder.')
      bytes = await boundedBody(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')))
    }
    if (bytes[0] !== 0 || bytes[1] !== 97 || bytes[2] !== 115 || bytes[3] !== 109)
      throw new Error('The local archive decoder could not be loaded.')
    const go = new scope.Go()
    go.env.GOMEMLIMIT = data.mode==='demo'?'700MiB':'300MiB'
    const { instance } = await WebAssembly.instantiate(bytes,go.importObject)
    const task = go.run(instance)
    task.catch(() => { scope.postMessage({error:'The local archive decoder stopped unexpectedly.'}) })
    if (!scope.studioUnpackMapArchive) throw new Error('The local archive decoder could not initialize.')
    const entries: { path: string; buffer: ArrayBuffer }[] = []
    const archiveBytes=new Uint8Array(data.file.size);
    const reader=data.file.stream().getReader();let at=0;
    try{while(true){const part=await reader.read();if(part.done)break;if(at+part.value.byteLength>archiveBytes.length)throw Error('Archive changed while reading.');archiveBytes.set(part.value,at);at+=part.value.byteLength;reportProgress({phase:'read',bytes:at,total:archiveBytes.length});}}
    finally{reader.releaseLock()}
    if(at!==archiveBytes.length)throw Error('Archive changed while reading.');
    const result = scope.studioUnpackMapArchive(archiveBytes,(path,value)=>{
      entries.push({path,buffer:value.buffer})
    },{mode:data.mode??'assets',filename:data.file.name,onProgress:reportProgress})
    if (result.error) {
      const error = result.error.slice(0,320)
      scope.postMessage({ error: /password|encrypt/i.test(error) ? 'Encrypted archives are not supported. Use an unencrypted copy.' : error })
      return
    }
    const report = readMapArchiveReport(result.skipped,result.skippedEntries)
    scope.postMessage({ format:result.format, ...report, entries },entries.map(x=>x.buffer))
  } catch (error) {
    scope.postMessage({error:error instanceof Error ? error.message.slice(0,320) : 'Could not extract this archive.'})
  }
}
