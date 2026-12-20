const REASONS = ['directory','metadata','non-regular','unsupported-type','empty'] as const
const MAX_SKIPPED = 8192
const MAX_SHOWN = 256
const MAX_PATH_BYTES = 64 * 1024
const encoder = new TextEncoder()

export type SkippedMapArchiveEntry = { path: string; reason: typeof REASONS[number] }
export type MapArchiveReport = { skipped: number; skippedEntries: SkippedMapArchiveEntry[] }

/** Treat all paths as labels; the decoder cannot introduce an unchecked path. */
export function readMapArchiveReport(skipped: unknown, details: unknown): MapArchiveReport {
  if (typeof skipped !== 'number' || !Number.isInteger(skipped) || skipped < 0 || skipped > MAX_SKIPPED)
    throw new Error('Invalid archive skip count.')
  // Deployed clients can still receive the older cached WASM (count only).
  if (details === undefined) return {skipped,skippedEntries:[]}
  if (!Array.isArray(details) || details.length > skipped || details.length > MAX_SHOWN)
    throw new Error('Invalid archive skip report.')
  let bytes = 0
  const skippedEntries = details.map(entry => {
    const {path,reason} = entry ?? {}
    if (typeof path !== 'string' || path.length > 768 || !REASONS.includes(reason) ||
      /[\\%#:*?"<>|\p{Cc}\p{Cf}\p{Cs}\uFFFD]/u.test(path))
      throw new Error('Invalid skipped archive member.')
    const parts = path ? path.split('/') : []
    const length = encoder.encode(path).length
    if (length > 768 || (bytes += length) > MAX_PATH_BYTES || parts.length > 24 ||
        parts.some(part => !part || part==='.' || part==='..' || part.trim()!==part || part.endsWith('.')))
      throw new Error('Invalid skipped archive path.')
    return {path,reason:reason as SkippedMapArchiveEntry['reason']}
  })
  return {skipped,skippedEntries}
}
