/** A browser download filename, not a path; preserve normal map names/casing. */
export function safeMapPngName(filename: string): string {
  const basename = typeof filename === 'string' ? filename.split(/[\\/]/).at(-1) ?? '' : ''
  let stem = basename.replace(/\.bsp$/i, '').replace(/[<>:"|?*\x00-\x1f\x7f]/g, '_')
    .trim().replace(/^\.+|[. ]+$/g, '').slice(0, 96).replace(/[. ]+$/g, '')
  if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(stem)) stem = '_' + stem
  return (stem || 'goldsrc-map') + '.png'
}

/** Render synchronously to a non-preserved WebGL canvas, then immediately snapshot it. */
export function captureRenderedMapPng(canvas: HTMLCanvasElement, render: () => void): Promise<Blob> {
  if (!canvas.width || !canvas.height) return Promise.reject(new Error('The map viewport has no pixels to capture.'))
  return new Promise((resolve, reject) => {
    render()
    canvas.toBlob(blob => {
      if (blob?.type === 'image/png' && blob.size) resolve(blob)
      else reject(new Error('The browser could not encode this map image.'))
    }, 'image/png')
  })
}
