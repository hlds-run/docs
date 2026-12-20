import { createStudioSourceZip } from './studio-source-zip.mjs'

export const SKY_FACES = Object.freeze([
  ['ft', 'Front'], ['rt', 'Right'], ['bk', 'Back'], ['lf', 'Left'], ['up', 'Up'], ['dn', 'Down'],
].map(Object.freeze))
export const SKY_SIZES = Object.freeze([128, 256])
const sideNames = new Set(SKY_FACES.map(([id]) => id))
export const isSkyName = (name) => typeof name === 'string' && /^[a-z0-9][a-z0-9_-]{0,30}$/.test(name)
const validSize = (size) => SKY_SIZES.includes(size)
const pixelArray = (pixels) => pixels instanceof Uint8Array || pixels instanceof Uint8ClampedArray

export function skyFaceFromName(name) {
  const match = /^(.*?)(ft|rt|bk|lf|up|dn)\.(?:png|jpe?g|webp|bmp|tga|avif)$/i.exec(name)
  return match?.[1] ? match[2].toLowerCase() : null
}

// Input and output pixels are top-left RGBA; transform source with no resampling.
export function orientSkyFace(pixels, size, turns = 0, mirror = false) {
  if (!validSize(size) || !pixelArray(pixels) || pixels.length !== 4 * size * size || !Number.isInteger(turns))
    throw Error('Expected a supported square RGBA sky face.')
  const out = new Uint8ClampedArray(pixels.length)
  const rotation = (turns % 4 + 4) % 4, last = size - 1
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = mirror ? last - x : x
    const sx = rotation === 0 ? u : rotation === 1 ? y : rotation === 2 ? last-u : last-y
    const sy = rotation === 0 ? y : rotation === 1 ? last-u : rotation === 2 ? last-y : u
    const i = 4*(sy*size+sx), j = 4*(y*size+x)
    out[j] = pixels[i]; out[j+1] = pixels[i+1]; out[j+2] = pixels[i+2]; out[j+3] = pixels[i+3]
  }
  return out
}

export function encodeSkyTga(pixels, size) {
  if (!validSize(size) || !pixelArray(pixels) || pixels.length !== 4*size*size) throw Error('Invalid sky face dimensions.')
  const bytes = new Uint8Array(18+3*size*size)
  const header = new DataView(bytes.buffer)
  bytes[2] = 2 // Uncompressed true color, no palette.
  header.setUint16(12,size,true); header.setUint16(14,size,true)
  bytes[16] = 24 // Bottom-left origin, BGR, no alpha.
  let at = 18
  for (let y = size-1; y>=0; y--) for (let x = 0; x<size; x++) {
    const i = 4*(y*size+x), alpha = pixels[i+3]/255
    bytes[at++] = Math.round(pixels[i+2]*alpha)
    bytes[at++] = Math.round(pixels[i+1]*alpha)
    bytes[at++] = Math.round(pixels[i]*alpha)
  }
  return bytes
}

// Accept truecolor type-2/type-10 TGA; validate every packet before touching it.
export function decodeSkyTga(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 18 || bytes[1] !== 0 || ![2,10].includes(bytes[2])
    || ![24,32].includes(bytes[16]) || (bytes[17] & 0xc0)) throw Error('Use an uncompressed or RLE 24/32-bit true-color TGA.')
  const header = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const width = header.getUint16(12,true), height = header.getUint16(14,true)
  if (!width || !height || width>4096 || height>4096 || width*height>8_388_608) throw Error('TGA dimensions exceed the import limit.')
  const stride = bytes[16]/8, top = Boolean(bytes[17]&32), right = Boolean(bytes[17]&16)
  const alphaBits = bytes[17]&15
  const pixels = new Uint8ClampedArray(4*width*height)
  let at = 18+bytes[0], pixel = 0
  let anyAlpha = false, anyColor = false
  while (pixel < width*height) {
    if (at >= bytes.length) throw Error('Truncated TGA image.')
    const packet = bytes[2] === 10 ? bytes[at++] : 0
    const count = (packet&127)+1, repeated = Boolean(packet&128)
    if (pixel+count > width*height || at + stride*(repeated?1:count) > bytes.length) throw Error('Truncated or oversized TGA pixel packet.')
    for (let i=0; i<count; i++,pixel++) {
      const row = Math.floor(pixel/width), col = pixel%width
      const dst = 4*((top?row:height-1-row)*width + (right?width-1-col:col))
      const from = at + (repeated ? 0 : i*stride)
      pixels[dst]=bytes[from+2]; pixels[dst+1]=bytes[from+1]; pixels[dst+2]=bytes[from]
      pixels[dst+3]=stride===4 && alphaBits ? bytes[from+3] : 255
      anyAlpha ||= pixels[dst+3] !== 0
      anyColor ||= (pixels[dst] | pixels[dst+1] | pixels[dst+2]) !== 0
    }
    at += stride*(repeated?1:count)
  }
  // Original GoldSrc skies such as Dust2's des use 32-bit TGA with an
  // all-zero alpha channel even though the RGB faces are opaque in game.
  // Keep meaningful per-pixel alpha and other formats unchanged.
  if (!anyAlpha && anyColor) {
    for(let i=3;i<pixels.length;i+=4) pixels[i]=255
  }
  return { width, height, pixels }
}

// Matches replay BoxGeometry material order ft/bk/up/dn/rt/lf and
// createImageTexture's top-row-to-v=1 upload. Three uses Quake (x, z, -y).
export function skyFaceDirection(side, u, v) {
  switch (side) {
    case 'ft': return [1,-v,-u]
    case 'bk': return [-1,-v,u]
    case 'up': return [u,1,v]
    case 'dn': return [u,-1,-v]
    case 'rt': return [u,-v,1]
    case 'lf': return [-u,-v,-1]
    default: throw Error('Invalid sky face.')
  }
}

export function projectSkyPanorama({ pixels, width, height }, size, heading = 0) {
  if (!validSize(size) || !Number.isInteger(height) || width !== height*2 || height < 2 || width>4096 ||
    !pixelArray(pixels) || pixels.length !== width*height*4 || !Number.isFinite(heading))
    throw Error('Choose a 2:1 panorama up to 4096 × 2048 pixels.')
  const faces = {}
  for (const [side] of SKY_FACES) {
    const out = new Uint8ClampedArray(4*size*size)
    for (let j=0;j<size;j++) for (let i=0;i<size;i++) {
      const [x,y,z] = skyFaceDirection(side, 2*(i+.5)/size-1, 2*(j+.5)/size-1)
      const lon = Math.atan2(z,x)/(2*Math.PI)+.5+heading/360
      const lat = .5-Math.atan2(y,Math.hypot(x,z))/Math.PI
      const fx=(lon-Math.floor(lon))*width-.5, fy=Math.min(height-1,Math.max(0,lat*height-.5))
      const xx=Math.floor(fx), yy=Math.floor(fy), dx=fx-xx, dy=fy-yy
      const a=4*(yy*width+(xx+width)%width), b=4*(yy*width+(xx+1)%width)
      const c=4*(Math.min(yy+1,height-1)*width+(xx+width)%width), d=4*(Math.min(yy+1,height-1)*width+(xx+1)%width)
      const at=4*(j*size+i)
      for(let k=0;k<4;k++) out[at+k]=(pixels[a+k]*(1-dx)+pixels[b+k]*dx)*(1-dy)+(pixels[c+k]*(1-dx)+pixels[d+k]*dx)*dy
    }
    faces[side] = out
  }
  return faces
}

export function createSkyboxZip(name, faces, size) {
  if (!isSkyName(name)) throw Error('Use up to 31 lowercase letters, digits, underscores or hyphens; start with a letter or digit.')
  if (!faces || Object.keys(faces).some(id=>!sideNames.has(id)) || SKY_FACES.some(([id])=>!faces[id]))
    throw Error('All six named faces are required.')
  return createStudioSourceZip(SKY_FACES.map(([id])=>({ name: name+id+'.tga', source: encodeSkyTga(faces[id],size) })))
}
