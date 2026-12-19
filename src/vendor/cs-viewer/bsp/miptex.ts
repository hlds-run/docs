import { ByteReader } from '../core/ByteReader.ts'

export interface MipTexture {
  name: string
  width: number
  height: number
  /** RGBA8, top-left origin. Null when the texture lives in an external WAD. */
  pixels: Uint8Array | null
}

/** Textures whose name starts with `{` use palette entry 255 as transparent. */
const MASKED_PREFIX = '{'

/**
 * Decodes a GoldSrc `miptex` at `offset`.
 *
 * Layout: a 16-byte name, width/height, and four mip level offsets, followed
 * by the level data and a 256-entry RGB palette. A zero first offset means the
 * BSP only references the texture and the pixels live in a WAD.
 */
export function readMipTexture(bytes: Uint8Array, offset: number): MipTexture {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > bytes.length - 40) throw Error('A miptex header is truncated.')
  const r = new ByteReader(bytes, offset)
  const name = r.strFixed(16)
  const width = r.u32()
  const height = r.u32()
  const mipOffsets = [r.u32(), r.u32(), r.u32(), r.u32()]

  if (width > 2048 || height > 2048) throw Error('Mip texture exceeds the 2048-pixel edge limit.')
  if (mipOffsets[0] === 0 || width === 0 || height === 0) {
    return { name, width, height, pixels: null }
  }

  let end = offset + 40
  for (let level = 0; level < 4; level++) {
    const start = offset + mipOffsets[level]
    const size = Math.max(1, width >> level) * Math.max(1, height >> level)
    if (start < end || start > bytes.length - size) throw Error('A mip texture level is outside its data.')
    end = start + size
  }
  if (end > bytes.length - 2) throw Error('A mip texture is missing its palette.')
  const indicesAt = offset + mipOffsets[0]
  const paletteCount = bytes[end] + bytes[end + 1] * 256
  const paletteAt = end + 2
  if (paletteCount < 1 || paletteCount > 256 || paletteAt + paletteCount * 3 > bytes.length) throw Error('Invalid mip texture palette.')

  const masked = name.startsWith(MASKED_PREFIX)
  const pixels = new Uint8Array(width * height * 4)

  for (let i = 0; i < width * height; i++) {
    const index = bytes[indicesAt + i]
    const p = paletteAt + index * 3
    const o = i * 4
    if (masked && index === 255) {
      // Fully transparent, and the colour must be zeroed too so that filtering
      // does not bleed the palette's blue fringe into the visible edge.
      pixels[o] = 0
      pixels[o + 1] = 0
      pixels[o + 2] = 0
      pixels[o + 3] = 0
      continue
    }
    if (index >= paletteCount) throw Error('A mip texture index exceeds its palette.')
    pixels[o] = bytes[p]
    pixels[o + 1] = bytes[p + 1]
    pixels[o + 2] = bytes[p + 2]
    pixels[o + 3] = 255
  }

  return { name, width, height, pixels }
}

/** A WAD3 archive: a flat directory of miptex lumps shared between maps. */
export class Wad {
  private readonly bytes: Uint8Array
  private readonly directory = new Map<string, { first: number; size: number }>()

  constructor(bytes: Uint8Array) {
    this.bytes = bytes
    if (bytes.length < 12) throw Error('A WAD3 header is truncated.')
    const r = new ByteReader(bytes)
    if (r.strFixed(4) !== 'WAD3') throw new Error('Not a WAD3 archive')
    const count = r.i32()
    const directoryOffset = r.i32()
    if (count < 0 || count > 32768 || directoryOffset < 12 || directoryOffset + count * 32 > bytes.length)
      throw Error('Invalid WAD3 directory bounds.')

    for (let i = 0; i < count; i++) {
      const entry = new ByteReader(bytes, directoryOffset + i * 32)
      const filePos = entry.i32()
      const diskSize = entry.i32()
      entry.skip(4) // uncompressed size
      const type = entry.u8()
      const compression = entry.u8()
      entry.skip(2)
      const name = entry.strFixed(16).toLowerCase()
      if (type === 0x43 && compression === 0 && filePos >= 12 && diskSize >= 40 && filePos + diskSize <= bytes.length && !this.directory.has(name))
        this.directory.set(name, { first: filePos, size: diskSize })
    }
  }

  get(name: string): MipTexture | null {
    const entry = this.directory.get(name.toLowerCase())
    return entry === undefined ? null : readMipTexture(this.bytes.subarray(entry.first, entry.first + entry.size), 0)
  }
}
