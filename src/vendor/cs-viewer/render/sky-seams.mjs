/**
 * Pad each face with a one-texel linear-filter gutter from its neighbors.
 * Input and output pixels are RGBA, top row first. The face layout provides
 * matching cube corner keys in TL, TR, BL, BR order. The original faces are
 * copied verbatim; nothing away from a half-texel around a seam is altered.
 */
export function padSkyFaces(images, faceCorners) {
  const edges = [[0, 1], [2, 3], [0, 2], [1, 3]]
  const edgesByKey = new Map(), cornersByKey = new Map()
  const colorAt = ({ pixels, width, height }, corner) => {
    const x = corner & 1 ? width - 1 : 0
    const y = corner & 2 ? height - 1 : 0
    return pixels.subarray((y * width + x) * 4, (y * width + x + 1) * 4)
  }
  for (let face = 0; face < images.length; face++) {
    for (let corner = 0; corner < 4; corner++) {
      const key = faceCorners[face][corner]
      let colors = cornersByKey.get(key)
      if (!colors) cornersByKey.set(key, colors = [])
      colors.push(colorAt(images[face], corner))
    }
    for (let edge = 0; edge < 4; edge++) {
      const [a, b] = edges[edge].map(corner => faceCorners[face][corner])
      const key = [a, b].sort().join(';')
      let pair = edgesByKey.get(key)
      if (!pair) edgesByKey.set(key, pair = [])
      pair.push({ face, edge, a })
    }
  }

  return images.map(({ pixels, width, height }, face) => {
    const paddedWidth = width + 2, paddedHeight = height + 2
    const padded = new Uint8Array(paddedWidth * paddedHeight * 4)
    for (let y = 0; y < height; y++) {
      padded.set(pixels.subarray(y * width * 4, (y + 1) * width * 4), ((y + 1) * paddedWidth + 1) * 4)
    }
    for (let edge = 0; edge < 4; edge++) {
      const [a, b] = edges[edge].map(corner => faceCorners[face][corner])
      const source = edgesByKey.get([a, b].sort().join(';')).find(item => item.face !== face)
      const neighbor = images[source.face], horizontal = edge < 2, sourceHorizontal = source.edge < 2
      const length = horizontal ? width : height, sourceLength = sourceHorizontal ? neighbor.width : neighbor.height
      for (let t = 0; t < length; t++) {
        const sample = Math.floor((t + 0.5) * sourceLength / length)
        const k = source.a === a ? sample : sourceLength - 1 - sample
        const srcX = sourceHorizontal ? k : source.edge === 2 ? 0 : neighbor.width - 1
        const srcY = sourceHorizontal ? source.edge === 0 ? 0 : neighbor.height - 1 : k
        const x = horizontal ? t + 1 : edge === 2 ? 0 : paddedWidth - 1
        const y = horizontal ? edge === 0 ? 0 : paddedHeight - 1 : t + 1
        const offset = (srcY * neighbor.width + srcX) * 4
        padded.set(neighbor.pixels.subarray(offset, offset + 4), (y * paddedWidth + x) * 4)
      }
    }
    for (let corner = 0; corner < 4; corner++) {
      const x = corner & 1 ? paddedWidth - 1 : 0
      const y = corner & 2 ? paddedHeight - 1 : 0
      const colors = cornersByKey.get(faceCorners[face][corner])
      for (let channel = 0; channel < 4; channel++) {
        padded[(y * paddedWidth + x) * 4 + channel] = Math.round(colors.reduce((sum, rgba) => sum + rgba[channel], 0) / colors.length)
      }
    }
    return { pixels: padded, width: paddedWidth, height: paddedHeight }
  })
}
