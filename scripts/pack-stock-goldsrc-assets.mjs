import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { lstat, mkdir, mkdtemp, open, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseStudioBsp } from '../src/lib/goldsrc-assets/studio-bsp.mjs'

const MiB = 1024 * 1024
const ASSET_RELEASE = 'https://github.com/hlds-run/goldsrc-builds/releases/download/public/'
export const STOCK_ARCHIVES = Object.freeze({
  cstrike: Object.freeze({ name: 'goldsrc-hlds-cstrike-linux-x86.tar.xz', bytes: 350883000, sha256: 'c583650b9fae785ff8248c63dbe687802c0173a7450ddea84c049e6fe5b4d108' }),
  valve: Object.freeze({ name: 'goldsrc-hlds-valve-linux-x86.tar.xz', bytes: 241991080, sha256: '3b08b03e983d9d0e04f5f9ebfdc0d4b266c61630bf32e9accc119ef4e01722b6' }),
})
const maxSize = { bsp: 64 * MiB, wad: 64 * MiB, mdl: 32 * MiB, spr: 8 * MiB, wav: 16 * MiB, mp3: 16 * MiB, ogg: 16 * MiB, tga: 12 * MiB, bmp: 12 * MiB }
const MAX_ENTRIES = 100000
const MAX_PACK_FILES = 24000
const MAX_PACK_BYTES = 700 * MiB
const MAX_STREAM_BYTES = 3 * 1024 * MiB
const MAX_MAP_COUNT = 512
const MAX_WAD_TEXTURES = 8192
const MAX_GENERIC_WAD_BYTES = 128 * MiB
const MAX_GENERIC_WADS = 48
const MAX_MIP_BYTES = 20 * MiB
const WAD3_MIP = 0x43
const format = (message) => new Error('Stock GoldSrc pack: ' + message)
const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0
const equalBytes = (a, b) => a.length === b.length && a.equals(b)
const sha = data => createHash('sha256').update(data).digest('hex')
const stemOk = value => /^[a-z0-9_][a-z0-9_.-]{0,62}$/.test(value)
const rootWadOk = value => /^[a-z0-9_][a-z0-9_.-]{0,62}\.wad$/.test(value)
const lumpName = bytes => {
  const end = bytes.indexOf(0)
  return (end < 0 ? bytes : bytes.subarray(0, end)).toString('latin1')
}

/** Lowercase relative VFS names; no escapes, traversal, or executable types. */
export function stockRuntimePath(value) {
  if (typeof value !== 'string' || value.length > 240) return null
  const p = value.toLowerCase(), parts = p.split('/')
  if (!parts.every(n => /^[a-z0-9_][a-z0-9_.+~ -]{0,95}$/.test(n))) return null
  if (/^maps\/[a-z0-9_][a-z0-9_.-]{0,62}\.(?:bsp|wad)$/.test(p) ||
      (p.startsWith('wads/') && rootWadOk(p.slice(5)))) return p
  if (/^models\/.+\.mdl$/.test(p) || /^sprites\/.+\.spr$/.test(p) ||
      /^sound\/.+\.(?:wav|mp3|ogg)$/.test(p) || /^gfx\/env\/.+\.(?:tga|bmp)$/.test(p)) return p
  return null
}
function archivePath(raw) {
  if (typeof raw !== 'string' || raw.length > 1024 || /[\x00-\x1f\x7f\\]/.test(raw)) throw format('invalid tar member name')
  const clean = raw.replace(/^\.\//, '').replace(/\/$/, '')
  if (clean === '.' || clean === '') return ''
  if (clean.split('/').some(p => !p || p === '.' || p === '..') || /^[A-Za-z]:/.test(clean))
    throw format('unsafe tar member path: ' + raw)
  return clean
}
function octal(data) {
  // GNU base-256 positive sizes are uncommon but accepted within safe integers.
  if (data[0] & 0x80) {
    if (data[0] !== 0x80) throw format('unsupported tar numeric field')
    let value = 0
    for (const byte of data.subarray(1)) {
      value = value * 256 + byte
      if (!Number.isSafeInteger(value)) throw format('oversized tar numeric field')
    }
    return value
  }
  const text = lumpName(data).trim()
  if (!/^[0-7]*$/.test(text)) throw format('invalid tar numeric field')
  const value = Number.parseInt(text || '0', 8)
  if (!Number.isSafeInteger(value)) throw format('oversized tar numeric field')
  return value
}
function decodePax(buffer) {
  const attrs = new Map()
  for (let at = 0; at < buffer.length; ) {
    const space = buffer.indexOf(32, at)
    const size = space < 0 ? NaN : Number(buffer.toString('ascii', at, space))
    if (!Number.isSafeInteger(size) || size <= (space - at + 2) || size > buffer.length - at || buffer[at + size - 1] !== 10)
      throw format('invalid PAX record')
    const record = buffer.toString('utf8', space + 1, at + size - 1)
    const equal = record.indexOf('=')
    if (equal < 1) throw format('invalid PAX field')
    attrs.set(record.slice(0, equal), record.slice(equal + 1))
    at += size
  }
  return attrs
}
export async function scanStockTar(archive, callbacks) {
  const xz = spawn('xz', ['--decompress', '--stdout', '--memlimit-decompress=256MiB', '--', archive], { stdio: ['ignore', 'pipe', 'pipe'] })
  const finished = new Promise((resolve, reject) => {
    xz.once('error', reject)
    xz.once('close', (code) => resolve(code))
  })
  // Attach before awaiting the stream so an absent executable can't cause an
  // unhandled rejection while the stdout iterator is still pending.
  finished.catch(() => {})
  let error = ''
  xz.stderr.on('data', chunk => { if (error.length < 4096) error += chunk.toString() })
  const stream = xz.stdout[Symbol.asyncIterator]()
  let current = Buffer.alloc(0), at = 0, streamBytes = 0
  async function take(size, keep) {
    let written = 0
    const out = keep ? Buffer.allocUnsafe(size) : null
    while (written < size) {
      if (at === current.length) {
        const { done, value } = await stream.next()
        if (done) throw format('truncated tar stream')
        current = value
        at = 0
        streamBytes += current.length
        if (streamBytes > MAX_STREAM_BYTES) throw format('unpacked stream exceeds 3 GiB')
      }
      const n = Math.min(size - written, current.length - at)
      if (out) current.copy(out, written, at, at + n)
      written += n
      at += n
    }
    return out
  }
  try {
    let extraPath, pax
    for (let i = 0; ; i++) {
      if (i > MAX_ENTRIES) throw format('too many tar entries')
      const header = await take(512, true)
      if (!header.some(Boolean)) {
        if ((await take(512, true)).some(Boolean)) throw format('invalid tar end records')
        break
      }
      let checksum = 0
      for (let j = 0; j < 512; j++) checksum += j >= 148 && j < 156 ? 32 : header[j]
      if (checksum !== octal(header.subarray(148, 156))) throw format('tar header checksum mismatch')
      const type = header[156], headerSize = octal(header.subarray(124, 136))
      if (type === 76 || type === 120 || type === 103 || type === 75) {
        if (headerSize > 64 * 1024) throw format('oversized tar metadata')
        const data = await take(headerSize, true)
        if (type === 76) extraPath = lumpName(data)
        else if (type === 120) {
          pax = decodePax(data)
          if ([...pax.keys()].some(k => k.startsWith('GNU.sparse'))) throw format('unsupported sparse tar member')
        } else if (type === 103) {
          if ([...decodePax(data).keys()].some(k => ['path', 'linkpath', 'size'].includes(k) || k.startsWith('GNU.sparse')))
            throw format('unsupported global PAX path/size override')
        }
        await take((512 - headerSize % 512) % 512, false)
        continue
      }
      const filename = header.subarray(0, 100)
      // POSIX ustar has a prefix; GNU's old header occupies this region with times.
      const prefix = header.toString('ascii', 257, 263) === 'ustar\x00' ? lumpName(header.subarray(345, 500)) : ''
      const clean = archivePath(pax?.get('path') ?? extraPath ?? (prefix ? prefix + '/' : '') + lumpName(filename))
      const size = pax?.has('size') ? Number(pax.get('size')) : headerSize
      if (!Number.isSafeInteger(size) || size < 0 || size > MAX_STREAM_BYTES) throw format('invalid PAX size')
      extraPath = undefined
      pax = undefined
      const record = callbacks.candidate(clean)
      if (record && type !== 0 && type !== 48 && type !== 53) throw format('asset member is not a regular file: ' + clean)
      if (record && (type === 0 || type === 48)) {
        if (size <= 0 || size > record.limit) throw format('invalid asset size: ' + clean)
        await callbacks.write(record, await take(size, true))
      } else {
        await take(size, false)
      }
      await take((512 - size % 512) % 512, false)
    }
    // A standard archive may pad zero blocks. Read to EOF so xz checks
    // integrity, while bounding padding and rejecting concatenated tar data.
    let padding = current.length - at
    if (current.subarray(at).some(Boolean)) throw format('unexpected bytes after tar end')
    for (;;) {
      const current = await stream.next()
      if (current.done) break
      padding += current.value.length
      if (padding > MiB || current.value.some(Boolean)) throw format('invalid tar padding')
    }
    const code = await finished
    if (code !== 0) throw format('xz failed: ' + error.trim())
  } finally {
    if (xz.exitCode == null) xz.kill()
    await finished.catch(() => {})
  }
}

async function hashFile(file) {
  const digest = createHash('sha256')
  for await (const chunk of createReadStream(file)) digest.update(chunk)
  return digest.digest('hex')
}
async function verifyInput(file, pinned) {
  if ((await stat(file)).size !== pinned.bytes || await hashFile(file) !== pinned.sha256)
    throw format('size or SHA-256 differs from pinned release: ' + pinned.name + ' (' + ASSET_RELEASE + pinned.name + ')')
}

function assetCandidate(raw, component, selected, mapOnly) {
  const parts = raw.split('/')
  // Build archives have top-level game directories. Do not select any other tree.
  const game = parts.shift()?.toLowerCase()
  if (game !== 'valve' && !(game === 'cstrike' && component !== 'valve')) return null
  const key = parts.join('/').toLowerCase()
  const rank = (game === 'cstrike' ? 100 : 0) + (component === 'cstrike' ? 10 : 0)
  if (/^(?:maps\/|wads\/)?[a-z0-9_][a-z0-9_.-]{0,62}\.wad$/.test(key))
    return { type: 'wad', key: key.startsWith('maps/') ? key : key.split('/').at(-1), rootLevel: !key.includes('/'), rank, limit: maxSize.wad }
  const normalized = stockRuntimePath(key)
  if (!normalized || normalized.endsWith('.wad')) return null
  const extension = normalized.split('.').at(-1)
  if (extension === 'bsp') {
    if (game !== 'cstrike' || (selected && !selected.has(normalized.slice(5, -4)))) return null
  } else if (mapOnly) return null
  return { type: 'runtime', key: normalized, rank, limit: maxSize[extension] }
}

function inspectWad(data, archive) {
  if (data.length < 12 || data.toString('ascii', 0, 4) !== 'WAD3') return null
  const count = data.readInt32LE(4), directory = data.readInt32LE(8)
  if (count < 0 || count > 32768 || directory < 12 || directory + count * 32 > data.length)
    throw format('invalid WAD3 directory: ' + archive)
  const records = new Map()
  for (let i = 0; i < count; i++) {
    const entry = directory + i * 32
    if (data[entry + 12] !== WAD3_MIP || data[entry + 13] !== 0) continue
    const offset = data.readInt32LE(entry)
    const size = data.readInt32LE(entry + 4)
    if (offset < 12 || size < 40 || size > MAX_MIP_BYTES || offset + size > directory) continue
    const name = lumpName(data.subarray(entry + 16, entry + 32))
    const key = name.toLowerCase()
    if (!name || records.has(key)) continue
    const d = data.subarray(offset, offset + size)
    if (lumpName(d.subarray(0, 16)).toLowerCase() !== key) continue
    const width = d.readUInt32LE(16), height = d.readUInt32LE(20)
    if (!width || !height || width * height > 8 * MiB) continue
    let valid = true, end = 0
    for (let m = 0; m < 4; m++) {
      const p = d.readUInt32LE(24 + m * 4)
      end = p + Math.max(1, width >> m) * Math.max(1, height >> m)
      if (p < 40 || end > size) { valid = false; break }
    }
    if (!valid || end + 2 > size) continue
    const count = d.readUInt16LE(end)
    if (!count || count > 256 || end + 2 + count * 3 > size) continue
    records.set(key, { name, offset, size, width, height })
  }
  return records
}
/** Strict validator for original root WADs, not just map subset selection. */
function verifyRootWad(data, archive) {
  const valid = inspectWad(data, archive)
  if (!valid?.size) return false
  const count = data.readInt32LE(4), directory = data.readInt32LE(8), names = new Set()
  for (let i = 0; i < count; i++) {
    const p = directory + i * 32
    const offset = data.readInt32LE(p), diskSize = data.readInt32LE(p + 4)
    if (offset < 12 || diskSize < 1 || offset > directory - diskSize || data.readInt32LE(p + 8) < 1)
      throw format('invalid original WAD3 lump bounds: ' + archive)
    if (data[p + 12] !== WAD3_MIP) continue
    const name = lumpName(data.subarray(p + 16, p + 32)).toLowerCase()
    const parsed = valid.get(name)
    if (!parsed || parsed.offset !== offset || parsed.size !== diskSize || names.has(name))
      throw format('invalid or ambiguous original WAD3 texture: ' + archive)
    names.add(name)
  }
  return names.size > 0
}

function makeWad(lumps) {
  const align = bytes => Math.ceil(bytes / 4) * 4
  let next = 12
  for (const lump of lumps) {
    lump.offset = next
    next += align(lump.data.length)
  }
  const directory = next, total = directory + lumps.length * 32
  if (lumps.length > MAX_WAD_TEXTURES || total > maxSize.wad) throw format('map WAD subset exceeds its limit')
  const wad = Buffer.alloc(total)
  wad.write('WAD3')
  wad.writeInt32LE(lumps.length, 4)
  wad.writeInt32LE(directory, 8)
  for (const [i, lump] of lumps.entries()) {
    lump.data.copy(wad, lump.offset)
    const entry = directory + i * 32
    wad.writeInt32LE(lump.offset, entry)
    wad.writeInt32LE(lump.data.length, entry + 4)
    wad.writeInt32LE(lump.data.length, entry + 8)
    wad[entry + 12] = WAD3_MIP
    Buffer.from(lump.name, 'latin1').copy(wad, entry + 16, 0, 16)
  }
  return wad
}

export async function packStock({ cstrike, valve, sourceDir, out, maps, mapOnly = false }) {
  const works = path.resolve(out)
  await mkdir(path.dirname(works), { recursive: true })
  if (await lstat(works).catch(error => error.code === 'ENOENT' ? null : Promise.reject(error)))
    throw format('output already exists: ' + works)
  const selected = maps?.length ? new Set(maps) : null
  if (selected && [...selected].some(stem => !stemOk(stem))) throw format('invalid selected map stem')
  const work = await mkdtemp(path.join(path.dirname(works), '.goldsrc-stock-'))
  const assets = path.join(work, 'assets'), tempWads = path.join(work, 'wads')
  await mkdir(assets)
  await mkdir(tempWads)
  const wadInputs = new Map(), runtimeInputs = new Map()
  let wadNext = 0, stagedRuntime = 0, stagedWads = 0, scannedEntries = 0
  async function write(record, data) {
    const list = record.type === 'wad' ? wadInputs : runtimeInputs
    const previous = list.get(record.key)
    if (previous?.rank > record.rank) return
    if (previous?.rank === record.rank) {
      if (!equalBytes(data, await readFile(previous.filename))) throw format('ambiguous asset at same priority: ' + record.key)
      return
    }
    const delta = data.length - (previous?.bytes ?? 0)
    if (record.type === 'wad') {
      stagedWads += delta
      if (stagedWads > 512 * MiB) throw format('source WAD inventory exceeds 512 MiB')
    } else {
      stagedRuntime += delta
      if (stagedRuntime > MAX_PACK_BYTES) throw format('runtime inventory exceeds 700 MiB')
    }
    const filename = previous?.filename ?? (record.type === 'wad' ? path.join(tempWads, String(wadNext++)) : path.join(assets, record.key))
    if (record.type === 'runtime') await mkdir(path.dirname(filename), { recursive: true })
    await writeFile(filename, data)
    list.set(record.key, { filename, rank: record.rank, bytes: data.length, rootLevel: record.rootLevel })
    if (runtimeInputs.size > MAX_PACK_FILES || wadInputs.size > 256)
      throw format('pack asset count exceeds its limit')
  }

  async function scanDirectory(prefix = '', depth = 0) {
    if (depth > 32) throw format('fixture nesting exceeds its limit')
    for (const entry of (await readdir(path.join(sourceDir, prefix), { withFileTypes: true })).sort((a, b) => cmp(a.name, b.name))) {
      if (++scannedEntries > MAX_ENTRIES) throw format('too many fixture entries')
      const key = prefix ? prefix + '/' + entry.name : entry.name
      const normalized = archivePath(key)
      // Fixture selection is never allowed to traverse symlinks.
      if (entry.isSymbolicLink()) throw format('symlink in fixture root: ' + key)
      if (entry.isDirectory()) await scanDirectory(key, depth + 1)
      else if (entry.isFile()) {
        const record = assetCandidate(normalized, 'fixture', selected, mapOnly)
        if (!record) continue
        const src = path.join(sourceDir, key)
        const size = (await stat(src)).size
        if (!size || size > record.limit) throw format('fixture asset size exceeds limit: ' + key)
        await write(record, await readFile(src))
      }
    }
  }

  try {
    if (sourceDir) await scanDirectory()
    else {
      await verifyInput(valve, STOCK_ARCHIVES.valve)
      await verifyInput(cstrike, STOCK_ARCHIVES.cstrike)
      for (const [role, file] of [['valve', valve], ['cstrike', cstrike]]) {
        await scanStockTar(file, { candidate: raw => assetCandidate(raw, role, selected, mapOnly), write })
      }
    }
    const files = Object.create(null), mapEntries = Object.create(null)
    for (const [key, record] of [...runtimeInputs].sort(([a], [b]) => cmp(a, b))) files[key] = { bytes: record.bytes }
    const mapKeys = Object.keys(files).filter(key => key.endsWith('.bsp'))
    if (!mapKeys.length || mapKeys.length > MAX_MAP_COUNT) throw format('invalid stock map count')
    if (selected && [...selected].some(stem => !files['maps/' + stem + '.bsp'])) throw format('at least one selected map is absent')
    const wadIndexes = new Map()
    async function readIndex(key) {
      const entry = wadInputs.get(key)
      if (!entry) return null
      if (!wadIndexes.has(key)) wadIndexes.set(key, inspectWad(await readFile(entry.filename), key))
      return wadIndexes.get(key)
    }
    for (const key of mapKeys) {
      const stem = key.slice(5, -4)
      const binary = await readFile(path.join(assets, key))
      const map = parseStudioBsp(binary)
      mapEntries[stem] = { bsp: key, sha256: sha(binary) }
      const external = map.materials.filter(tex => tex.kind === 'external')
      if (!external.length) continue
      const proposedWad = 'maps/' + stem + '.wad'
      // Follow the compiled worldspawn basename order. A pre-bundled map WAD
      // is checked first, matching the existing browser renderer. Installed
      // WAD fallbacks are sorted, never assembled in filesystem order.
      const sources = [...new Set([proposedWad, ...map.wadFiles.map(n => n.toLowerCase()), ...[...wadInputs.keys()].filter(k => !k.includes('/')).sort(cmp)])]
      const done = new Set(), lumps = [], unresolved = []
      const handles = new Map()
      try {
        for (const texture of external) {
          const material = texture.name.toLowerCase()
          if (done.has(material)) continue
          done.add(material)
          let found = false
          for (const source of sources) {
            const match = (await readIndex(source))?.get(material)
            if (!match || match.width !== texture.width || match.height !== texture.height) continue
            let fd = handles.get(source)
            if (!fd) {
              fd = await open(wadInputs.get(source).filename, 'r')
              handles.set(source, fd)
            }
            const data = Buffer.allocUnsafe(match.size)
            for (let at = 0; at < data.length; ) {
              const { bytesRead } = await fd.read(data, at, data.length - at, match.offset + at)
              if (!bytesRead) throw format('truncated WAD lump: ' + texture.name)
              at += bytesRead
            }
            lumps.push({ name: match.name, data })
            found = true
            break
          }
          if (!found) unresolved.push(texture.name)
        }
      } finally {
        await Promise.all([...handles.values()].map(fd => fd.close()))
      }
      if (unresolved.length) throw format(stem + ': unresolved stock texture(s): ' + unresolved.join(', '))
      const wad = makeWad(lumps)
      stagedRuntime += wad.length
      if (stagedRuntime > MAX_PACK_BYTES) throw format('generated WADs exceed pack budget')
      await writeFile(path.join(assets, proposedWad), wad)
      files[proposedWad] = { bytes: wad.length }
      mapEntries[stem].wad = proposedWad
    }
    const genericWads = Object.create(null)
    let genericBytes = 0
    if (!mapOnly) {
      // Preserve source bytes and source loading order. Only root-level
      // official archives with mip textures qualify, never arbitrary subdirs.
      for (const [basename, entry] of [...wadInputs].sort(([a], [b]) => cmp(a, b))) {
        if (!entry.rootLevel || !rootWadOk(basename)) continue
        const data = await readFile(entry.filename)
        if (!verifyRootWad(data, basename)) continue
        genericBytes += data.length
        stagedRuntime += data.length
        if (genericBytes > MAX_GENERIC_WAD_BYTES || stagedRuntime > MAX_PACK_BYTES || Object.keys(genericWads).length >= MAX_GENERIC_WADS)
          throw format('generic stock WAD inventory exceeds its limit')
        const key = 'wads/' + basename
        await mkdir(path.join(assets, 'wads'), { recursive: true })
        await writeFile(path.join(assets, key), data)
        files[key] = { bytes: data.length }
        genericWads[basename] = { path: key, sha256: sha(data) }
      }
    }
    const manifest = {
      version: 1, maps: mapEntries,
      ...(Object.keys(genericWads).length ? { wads: genericWads } : {}),
      files: Object.fromEntries(Object.entries(files).sort(([a], [b]) => cmp(a, b))),
    }
    await writeFile(path.join(assets, 'manifest.json'), JSON.stringify(manifest) + '\n')
    await verifyStock(assets)
    await rename(assets, works)
    return manifest
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}

export async function verifyStock(root, { requireWads = false } = {}) {
  root = path.resolve(root)
  const manifestFile = path.join(root, 'manifest.json')
  const manifestStat = await lstat(manifestFile)
  if (!manifestStat.isFile() || manifestStat.size > 4 * MiB) throw format('manifest unavailable or oversized')
  const manifest = JSON.parse(await readFile(manifestFile, 'utf8'))
  if (manifest.version !== 1 || !manifest.maps || !manifest.files || Array.isArray(manifest.maps) || Array.isArray(manifest.files))
    throw format('invalid asset manifest')
  const paths = Object.keys(manifest.files), stems = Object.keys(manifest.maps)
  if (!stems.length || stems.length > MAX_MAP_COUNT || paths.length > MAX_PACK_FILES ||
      stems.some(k => !stemOk(k)) || paths.some(k => stockRuntimePath(k) !== k)) throw format('asset manifest paths are invalid')
  const genericWads = manifest.wads === undefined ? {} : manifest.wads
  if (!genericWads || typeof genericWads !== 'object' || Array.isArray(genericWads))
    throw format('invalid generic WAD manifest table')
  const wadNames = Object.keys(genericWads)
  if ((requireWads && !wadNames.length) || wadNames.length > MAX_GENERIC_WADS ||
      wadNames.some(name => !rootWadOk(name))) throw format('missing or invalid generic WAD manifest entries')
  let bytes = 0, genericBytes = 0
  let verifiedEntries = 0
  async function tree(prefix, seen, depth = 0) {
    if (depth > 32) throw format('output nesting exceeds its limit')
    for (const item of await readdir(path.join(root, prefix), { withFileTypes: true })) {
      if (++verifiedEntries > MAX_ENTRIES) throw format('too many output entries')
      const rel = prefix ? prefix + '/' + item.name : item.name
      if (rel === 'manifest.json') continue
      if (item.isDirectory()) await tree(rel, seen, depth + 1)
      else if (item.isFile()) seen.add(rel)
      else throw format('non-regular output path: ' + rel)
      if (seen.size > MAX_PACK_FILES) throw format('too many output paths')
    }
  }
  const seen = new Set()
  await tree('', seen)
  if (seen.size !== paths.length || paths.some(p => !seen.has(p))) throw format('manifest paths differ from files on disk')
  for (const asset of paths) {
    const entry = manifest.files[asset]
    const ext = asset.split('.').at(-1)
    if (!entry || !Number.isSafeInteger(entry.bytes) || entry.bytes <= 0 || entry.bytes > maxSize[ext] ||
        entry.bytes !== (await stat(path.join(root, asset))).size) throw format('incorrect file size: ' + asset)
    bytes += entry.bytes
    if (bytes > MAX_PACK_BYTES) throw format('pack exceeds 700 MiB')
    if (asset.startsWith('wads/')) {
      const wad = genericWads[asset.slice(5)]
      if (!wad || wad.path !== asset || !/^[0-9a-f]{64}$/.test(wad.sha256))
        throw format('invalid original WAD declaration: ' + asset)
      genericBytes += entry.bytes
      if (genericBytes > MAX_GENERIC_WAD_BYTES) throw format('generic stock WAD inventory exceeds 128 MiB')
      const data = await readFile(path.join(root, asset))
      if (sha(data) !== wad.sha256) throw format('original WAD hash differs: ' + asset)
      if (!verifyRootWad(data, asset)) throw format('original WAD is not a valid texture archive: ' + asset)
    } else if (ext === 'bsp' || ext === 'wad') {
      const stem = asset.slice(5, -4)
      if (!Object.hasOwn(manifest.maps, stem) || ![manifest.maps[stem].bsp, manifest.maps[stem].wad].includes(asset))
        throw format('orphan map or WAD: ' + asset)
    }
  }
  for (const name of wadNames) if (!Object.hasOwn(manifest.files, 'wads/' + name))
    throw format('original WAD manifest entry has no file: ' + name)
  for (const stem of stems) {
    const map = manifest.maps[stem]
    if (map?.bsp !== 'maps/' + stem + '.bsp' || !Object.hasOwn(manifest.files, map.bsp) || !/^[0-9a-f]{64}$/.test(map.sha256))
      throw format('invalid map declaration: ' + stem)
    const bsp = await readFile(path.join(root, map.bsp))
    if (sha(bsp) !== map.sha256) throw format('map hash differs: ' + stem)
    const parsed = parseStudioBsp(bsp)
    const names = new Map(parsed.materials.filter(t => t.kind === 'external').map(t => [t.name.toLowerCase(), t]))
    if (!names.size && !map.wad) continue
    if (map.wad !== 'maps/' + stem + '.wad' || !Object.hasOwn(manifest.files, map.wad)) throw format('missing or irregular map WAD: ' + stem)
    const directory = inspectWad(await readFile(path.join(root, map.wad)), map.wad)
    if (directory?.size !== names.size || [...names].some(([name, v]) => {
      const t = directory.get(name)
      return !t || t.width !== v.width || t.height !== v.height
    })) throw format('map WAD does not exactly cover external texture dimensions: ' + stem)
  }
  return { maps: stems.length, files: paths.length, bytes }
}

function parseArgs(args) {
  const values = {}
  for (let i = 0; i < args.length; i++) {
    const key = args[i]
    if (key === '--map-only') values.mapOnly = true
    else if (key === '--require-wads') values.requireWads = true
    else if (['--out', '--valve', '--cstrike', '--maps', '--verify', '--source-dir'].includes(key) && args[i + 1] && !args[i + 1].startsWith('--')) {
      values[key.slice(2).replace('source-dir', 'sourceDir')] = args[++i]
    } else throw format('unknown/incomplete argument ' + key)
  }
  if (values.maps) values.maps = values.maps.split(',').map(s => s.trim()).filter(Boolean)
  return values
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const args = parseArgs(process.argv.slice(2))
    if (args.verify) console.log(JSON.stringify(await verifyStock(args.verify, { requireWads: args.requireWads })))
    else if (args.out && (args.sourceDir ? !args.valve && !args.cstrike : args.valve && args.cstrike)) {
      await packStock(args)
      console.log(JSON.stringify(await verifyStock(args.out)))
    } else throw format('use --valve archive --cstrike archive --out directory [--maps map,map] [--map-only], or --verify directory')
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
