import { MAX_ASSET_FILES, type LocalSelection } from './source.ts'

export interface GameFile extends LocalSelection {
  file: File
}

/** Repeated batches matter: Chromium caps a single readEntries() call. */
export async function collectEntries(entries: Iterable<FileSystemEntry>): Promise<GameFile[]> {
  const result: GameFile[] = []
  let visited = 0
  async function visit(entry: FileSystemEntry, parents: string[]): Promise<void> {
    if (++visited > MAX_ASSET_FILES || parents.length > 31) throw Error('The dropped directory is too large or deeply nested.')
    const next = [...parents, entry.name]
    if (entry.isFile) {
      const contents = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject))
      result.push({ file: contents, path: next.join('/') })
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader()
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject))
        if (batch.length === 0) break
        for (const child of batch) await visit(child, next)
      }
    }
  }
  for (const entry of entries) await visit(entry, [])
  return result
}

/** Capture entries synchronously before the browser leaves the trust-scoped drop event. */
export function collectDrop(transfer: DataTransfer): Promise<GameFile[]> {
  const files = Array.from(transfer.files)
  const entries = Array.from(transfer.items ?? []).flatMap(item => {
    if (item.kind !== 'file') return []
    const entry = item.webkitGetAsEntry?.()
    return entry ? [entry] : []
  })
  if (entries.length) return collectEntries(entries)
  if (files.length > MAX_ASSET_FILES) return Promise.reject(Error('Select at most 32,000 game files.'))
  return Promise.resolve(files.map(file => ({ file, path: file.webkitRelativePath || file.name })))
}
