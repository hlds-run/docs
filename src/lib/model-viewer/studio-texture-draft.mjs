import { inspectSpritePng, quantizeStudioRgba } from '../goldsrc-assets/studio-sprite-author.mjs';
import { STUDIO_FLAGS, studioTextureTeamRanges } from './studio-model.mjs';
export const MDL_TEXTURE_IMPORT_LIMITS = Object.freeze({ pixels: 1024 * 1024, pngBytes: 16 * 1024 * 1024, bmpBytes: 32 * 1024 * 1024 });

export function checkStudioTextureDimensions(source, width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width !== source?.width || height !== source?.height)
    throw Error('Replacement must match the original ' + source?.width + '×' + source?.height + ' dimensions.');
}

export function inspectStudioTexturePng(bytes, source, name) {
  if (studioTextureTeamRanges(name)) throw Error('This texture uses reserved team-color indices. Import a prepared indexed BMP or edit individual palette entries.');
  if (bytes.length > MDL_TEXTURE_IMPORT_LIMITS.pngBytes) throw Error('The PNG exceeds 16 MiB.');
  const { width, height } = inspectSpritePng(bytes);
  checkStudioTextureDimensions(source,width,height);
  if (width * height > MDL_TEXTURE_IMPORT_LIMITS.pixels) throw Error('PNG replacement is limited to 1,048,576 pixels.');
  return { width, height };
}

export function makeStudioTexturePngDraft({width,height,rgba}, source, {flags=0,name='',alphaThreshold=128,matte=[0,0,0]} = {}) {
  checkStudioTextureDimensions(source,width,height);
  if (studioTextureTeamRanges(name)) throw Error('PNG cannot preserve reserved team-color indices.');
  if (width * height < 1 || width * height > MDL_TEXTURE_IMPORT_LIMITS.pixels || rgba.length !== width * height * 4)
    throw Error('RGBA bytes do not match the bounded texture dimensions.');
  return { width, height, ...quantizeStudioRgba(rgba, {masked:Boolean(flags & STUDIO_FLAGS.MASKED),alphaThreshold,matte}) };
}

export function setStudioPaletteColor(image, index, color) {
  if (!Number.isInteger(index) || index < 0 || index > 255 || !/^#[0-9a-f]{6}$/i.test(color))
    throw Error('Choose a palette index from 0 to 255 and a six-digit RGB color.');
  const palette = image.palette.slice(), rgb = parseInt(color.slice(1),16);
  palette.set([rgb >>> 16, (rgb >>> 8) & 255, rgb & 255],index * 3);
  return {...image,palette};
}
