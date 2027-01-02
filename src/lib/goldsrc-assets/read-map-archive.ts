import {readMapArchiveReport,type MapArchiveReport} from './map-archive-report.ts'

export const MAP_ARCHIVE_ACCEPT = '.zip,.rar,.7z,.tar,.tgz,.gz,.tbz,.tbz2,.bz2,.txz,.xz,.tzst,.zst,application/zip,application/x-zip-compressed,application/vnd.rar,application/x-rar-compressed,application/x-7z-compressed,application/x-tar,application/gzip,application/x-gzip,application/x-bzip2,application/x-xz,application/zstd,application/x-zstd'
export const isMapArchive = (value: string): boolean => /\.(?:zip|rar|7z|tar|tgz|gz|tbz|tbz2|bz2|txz|xz|tzst|zst)$/i.test(value)
export type ArchiveFile = File & { readonly archivePath: string }
export interface ArchiveResult extends MapArchiveReport {
  format: string
  files: ArchiveFile[]
  entries: { path: string; file: ArchiveFile }[]
}
export type ArchiveProgress = {phase:'runtime'|'read'|'scan'|'extract'; bytes:number; total:number; members?:number}
type RawResult = { progress?: ArchiveProgress; error?: string; format?: string; skipped?: number; skippedEntries?: unknown; entries?: { path: string; buffer: ArrayBuffer }[] }

export function readMapArchive(file: File, { signal, mode='assets', onProgress }: { signal?: AbortSignal;mode?:'assets'|'demo';onProgress?:(progress:ArchiveProgress)=>void } = {}): Promise<ArchiveResult> {
  const maxInput = (mode==='demo'?256:128) * 1024 * 1024
  if (signal?.aborted) return Promise.reject(signal.reason)
  if (!file || file.size < 4 || file.size > maxInput)
    return Promise.reject(new Error(`Choose a non-empty archive up to ${maxInput/1024/1024} MiB.`))
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./read-map-archive.worker.ts', import.meta.url), { type: 'module' })
    let done = false
    const finish = (error?: Error, value?: ArchiveResult) => {
      if (done) return
      done = true
      clearTimeout(watchdog)
      signal?.removeEventListener('abort',cancel)
      worker.terminate()
      if (error) reject(error)
      else if (value) resolve(value)
      else reject(new Error('Could not read the archive.'))
    }
    const cancel = () => finish(signal?.reason instanceof Error ? signal.reason : new DOMException('Archive import canceled.', 'AbortError'))
    const watchdog = setTimeout(() => finish(new Error('Archive extraction timed out. Use smaller archives, or unpack the files locally.')),mode==='demo'?120_000:45_000)
    signal?.addEventListener('abort',cancel,{once:true})
    if (signal?.aborted) { cancel(); return }
    worker.onmessage = ({ data }: MessageEvent<RawResult>) => {
      try {
        if(data?.progress){const p=data.progress;if(['runtime','read','scan','extract'].includes(p.phase)&&Number.isFinite(p.bytes)&&p.bytes>=0&&Number.isFinite(p.total)&&p.total>=0)onProgress?.(p);return;}
        if (typeof data?.error === 'string') throw new Error(data.error)
        if (!Array.isArray(data?.entries) || !data.entries.length || typeof data.format !== 'string')
          throw new Error('The archive decoder returned an invalid result.')
        const report = readMapArchiveReport(data.skipped,data.skippedEntries)
        const entries = data.entries.map(({ path,buffer }) => {
          const basename = path.split('/').at(-1)
          if (!basename || !(buffer instanceof ArrayBuffer)) throw new Error('Invalid archive member.')
          const extracted = new File([buffer],basename,{type:'application/octet-stream',lastModified:0}) as ArchiveFile
          Object.defineProperty(extracted,'archivePath',{value:path})
          return { path,file:extracted }
        })
        finish(undefined,{ format:data.format,...report,entries,files:entries.map(x=>x.file) })
      } catch (error) { finish(error instanceof Error ? error : new Error('Could not read the archive.')) }
    }
    worker.onerror = () => finish(new Error('Could not start the local archive decoder.'))
    worker.onmessageerror = () => finish(new Error('Could not transfer extracted archive files.'))
    worker.postMessage({ file, mode })
  })
}
