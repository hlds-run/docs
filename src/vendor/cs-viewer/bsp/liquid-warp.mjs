// Independent implementation of the classic GL liquid geometry/UV behavior.
// Two references (not Valve's proprietary client renderer):
// https://github.com/id-Software/Quake/blob/master/WinQuake/gl_warp.c
// https://github.com/FWGS/xash3d-fwgs/blob/34ed1e23016aded606f7b9f3f0da0554f8861e47/ref/gl/gl_rsurf.c#L172-L287
// https://github.com/FWGS/xash3d-fwgs/blob/34ed1e23016aded606f7b9f3f0da0554f8861e47/ref/gl/gl_rsurf.c#L956-L1022
export const LIQUID_TILE = 64;
const EDGE_MARGIN = 8;
const MAX_TILES_PER_FACE = 2048;

// Clip a convex BSP winding at the nearest grid plane on each axis. At least
// eight units must remain on both sides, avoiding small edge slivers.
export function subdivideLiquidFace(points, limit = MAX_TILES_PER_FACE) {
  const tiles = [], pending = [points];
  while (pending.length) {
    const poly = pending.pop();
    let split;
    for (let axis = 0; axis < 3; axis++) {
      let min = Infinity, max = -Infinity;
      for (const point of poly) {
        min = Math.min(min, point[axis]);
        max = Math.max(max, point[axis]);
      }
      const plane = LIQUID_TILE * Math.floor((min + max) / (2 * LIQUID_TILE) + 0.5);
      if (plane - min >= EDGE_MARGIN && max - plane >= EDGE_MARGIN) {
        split = { axis, plane };
        break;
      }
    }
    if (!split) {
      tiles.push(poly);
      continue;
    }
    // Pathological custom winding: keep the original instead of growing an
    // unbounded geometry buffer or leaving holes in the water surface.
    if (tiles.length + pending.length + 2 > limit) return [points];
    const { axis, plane } = split;
    const front = [], back = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const da = a[axis] - plane, db = b[axis] - plane;
      if (da >= 0) front.push(a);
      if (da <= 0) back.push(a);
      if (da * db < 0) {
        const part = da / (da - db);
        const mid = a.map((n, k) => k === axis ? plane : n + part * (b[k] - n));
        front.push(mid);
        back.push(mid);
      }
    }
    pending.push(back, front);
  }
  return tiles;
}

// The sine lookup in legacy GL contains 256 entries. Reconstruct the function
// rather than embedding its table. GLSL mod also wraps negative phases.
export const LIQUID_VERTEX_UV = /* glsl */ `
  vec2 classicLiquidUv(vec2 raw, float seconds) {
    const float tau = 6.283185307179586;
    vec2 phaseSample = (raw.yx * 0.125 + vec2(seconds)) * (256.0 / tau);
    vec2 discrete = sign(phaseSample) * floor(abs(phaseSample));
    return (raw + 8.0 * sin(mod(discrete, 256.0) * (tau / 256.0))) / ${LIQUID_TILE.toFixed(1)};
  }
`;

// Valve HLSDK dlls/world.cpp and dlls/doors.cpp: convert authored units to
// network scale by dividing by eight. Missing/invalid values stay flat.
export function liquidWaveScale(entity) {
  const key = Object.keys(entity ?? {}).find(key => key.toLowerCase() === 'waveheight');
  const authored = Number(key === undefined ? 0 : entity[key]);
  return Number.isFinite(authored) ? Math.min(256, Math.max(-256, authored)) / 8 : 0;
}

// Pinned Xash GL EmitWaterPolys (link above): the two quantized sine terms
// both include a positive bias; switch sign once per face below the surface.
export const LIQUID_VERTEX_WAVE = /* glsl */ `
  float classicLiquidWaveSine(float phase) {
    float discrete = sign(phase) * floor(abs(phase));
    return sin(mod(discrete, 256.0) * (6.283185307179586 / 256.0));
  }
  float classicLiquidWave(vec2 quakeXY, float seconds, float scale) {
    float a = classicLiquidWaveSine(seconds * 160.0 + quakeXY.y + quakeXY.x);
    float b = classicLiquidWaveSine(quakeXY.x * 5.0 + seconds * 171.0 - quakeXY.y);
    return ((a + 1.0) * 8.0 + (b + 1.0) * 6.4) * scale;
  }
`;
