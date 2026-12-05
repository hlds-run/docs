import montage from '../assets/goldsrc/goldsrc-hero.webp?url&no-inline';
import counterstrikeWide from '../assets/goldsrc/goldsrc-scene-counterstrike-wide.webp?url&no-inline';
import counterstrike from '../assets/goldsrc/goldsrc-scene-counterstrike.webp?url&no-inline';
import counterstrikeSmall from '../assets/goldsrc/goldsrc-scene-counterstrike-small.webp?url&no-inline';
import dod from '../assets/goldsrc/goldsrc-scene-dod.webp?url&no-inline';
import dodSmall from '../assets/goldsrc/goldsrc-scene-dod-small.webp?url&no-inline';
import halflife from '../assets/goldsrc/goldsrc-scene-halflife.webp?url&no-inline';
import halflifeSmall from '../assets/goldsrc/goldsrc-scene-halflife-small.webp?url&no-inline';
import tfc from '../assets/goldsrc/goldsrc-scene-tfc.webp?url&no-inline';
import tfcSmall from '../assets/goldsrc/goldsrc-scene-tfc-small.webp?url&no-inline';

// Vite fingerprints each local image; all pages with the same crop reuse
// one browser cache entry, and replacing an asset changes only its own URL.
export const goldsrcScenes = {
  counterstrike: { wide: counterstrikeWide, compact: counterstrikeSmall },
  dod: { wide: dod, compact: dodSmall },
  halflife: { wide: halflife, compact: halflifeSmall },
  tfc: { wide: tfc, compact: tfcSmall },
};
export const goldsrcHero = { wide: montage, compact: counterstrike };
