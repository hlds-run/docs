import { pathToFileURL } from 'node:url';
import sharp from 'sharp';

export function comparePixels(reference, candidate, { width, height, crop = [0, 0, width, height], mask, heatmap = false } = {}) {
  const size = width * height, [left, top, w, h] = crop;
  if (![width, height].every(n => Number.isSafeInteger(n) && n > 0) || size > 16_777_216
    || reference.length !== 4 * size || candidate.length !== 4 * size || (mask && mask.length !== 4 * size)) {
    throw new Error('Compared captures and mask must have the same valid dimensions.');
  }
  if (crop.length !== 4 || !crop.every(Number.isSafeInteger) || left < 0 || top < 0 || w < 1 || h < 1
    || left + w > width || top + h > height) throw new Error('Crop must be inside the original frame.');
  const heat = heatmap ? new Uint8Array(4 * w * h) : null;
  let pixels = 0, exact = 0, absolute = 0, squared = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = 4 * ((y + top) * width + left + x);
    if (mask && (mask[i + 3] < 128 || Math.max(mask[i], mask[i+1], mask[i+2]) < 128)) continue;
    if (reference[i + 3] !== 255 || candidate[i + 3] !== 255) {
      throw new Error('Capture pixels must be opaque; composite both captures against the same background first.');
    }
    const r = Math.abs(reference[i] - candidate[i]), g = Math.abs(reference[i+1] - candidate[i+1]),
      b = Math.abs(reference[i+2] - candidate[i+2]);
    const max = Math.max(r, g, b);
    pixels++;
    if (max === 0) exact++;
    absolute += r + g + b;
    squared += r*r + g*g + b*b;
    if (heat) heat.set([Math.min(255, max * 4), 0, 0, 255], 4 * (y*w+x));
  }
  if (!pixels) throw new Error('No pixels selected by crop and mask.');
  return { metrics: {
    width, height, crop, comparedPixels: pixels, exactPixels: exact, exactRate: exact / pixels,
    mae: absolute / (3*pixels), psnrDb: squared === 0 ? null : 10*Math.log10(255*255*3*pixels/squared),
  }, heatmap: heat };
}

async function png(file) {
  const pipeline = sharp(file, { limitInputPixels: 16_777_216, failOn: 'error' });
  const metadata = await pipeline.metadata();
  if (metadata.format !== 'png' || (metadata.pages ?? 1) !== 1) throw new Error('Expected a single-frame PNG: ' + file);
  const { data, info } = await pipeline.toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

async function main(args) {
  if (args.length === 1 && args[0] === '--help') {
    console.log('Usage: node scripts/compare-goldsrc-captures.mjs ref.png candidate.png [--crop x,y,width,height] [--mask include.png] [--heatmap diff.png]');
    return;
  }
  if (args.length < 2) throw new Error('Two PNG paths are required; see --help.');
  const [ref, other, ...rest] = args;
  const options = {};
  for (let i=0; i<rest.length; i+=2) {
    const key = rest[i], value = rest[i+1];
    if (!['--crop','--mask','--heatmap'].includes(key) || !value || value.startsWith('--') || key in options) {
      throw new Error('Invalid option: ' + key);
    }
    options[key] = value;
  }
  const [reference, candidate] = await Promise.all([png(ref), png(other)]);
  const mask = options['--mask'] ? await png(options['--mask']) : null;
  const { width, height } = reference;
  if ([candidate, mask].filter(Boolean).some(img => img.width !== width || img.height !== height)) {
    throw new Error('Compared captures and mask must have the same dimensions; no resizing or alignment applied.');
  }
  const cropInput = options['--crop'];
  if (cropInput && !/^\d+,\d+,\d+,\d+$/.test(cropInput)) throw new Error('Use --crop x,y,width,height.');
  const crop = cropInput?.split(',').map(Number);
  const output = options['--heatmap'];
  const result = comparePixels(reference.data, candidate.data, { width, height, crop, mask: mask?.data, heatmap: Boolean(output) });
  if (output) {
    if (!/\.png$/i.test(output)) throw new Error('Heatmap filename must end in .png.');
    const { writeFile } = await import('node:fs/promises');
    const [, , w, h] = result.metrics.crop;
    const bytes = await sharp(result.heatmap, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
    await writeFile(output, bytes, { flag: 'wx' });
  }
  console.log(JSON.stringify(result.metrics, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1; });
}
