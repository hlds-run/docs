import * as THREE from 'three'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'

const NEAR_FULL_WIDTH_AT = 125
const FAR_NORMAL_WIDTH_AT = 220
const NEAR_WIDTH_DEVICE = 3.5
const PIXEL_RATIO_BOOST = 1.9
const MAX_BOOST_RATIO = 2.5
const SEGMENT_STEP = 64
const MAX_EXTRA_SEGMENTS = 8192
const VARYING = '\nvarying vec3 vBombViewPosition;\n'
const range = `length(vBombViewPosition) < ${FAR_NORMAL_WIDTH_AT.toFixed(1)}`
const color = 0xff9f3a
const dashSize = 7, gapSize = 6, opacity = 0.36

// Keep the original one-device-pixel rasterizer for all distant fragments;
// switching the whole overlay to quads would change far aliasing at high DPR.
function nativeLine<T extends THREE.LineBasicMaterial>(material: T): T {
  material.onBeforeCompile = shader => {
    shader.vertexShader = VARYING + shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n vBombViewPosition = mvPosition.xyz;')
    shader.fragmentShader = VARYING + shader.fragmentShader.replace('void main() {',
      `void main() { if (${range}) discard;`)
  }
  material.customProgramCacheKey = () => 'far-bomb-outline-v1'
  return material
}

function nearLine(dashed: boolean): LineMaterial {
  const material = new LineMaterial({
    color, linewidth: 1, depthWrite: false, depthTest: !dashed,
    dashed, dashSize, gapSize, opacity: dashed ? opacity : 1,
    transparent: dashed,
  })
  // Wide-line triangles are supported where WebGL native linewidth is fixed.
  // Compute width independently at each extrusion endpoint after near clipping.
  material.uniforms.bombNearWidth = { value: NEAR_WIDTH_DEVICE }
  material.vertexShader = VARYING + "uniform float bombNearWidth;\n" + material.vertexShader
    .replace('offset *= linewidth;', `
      vec3 endpoint = position.y < 0.5 ? start.xyz : end.xyz;
      float nearBoost = 1.0 - smoothstep(${NEAR_FULL_WIDTH_AT.toFixed(1)},
        ${FAR_NORMAL_WIDTH_AT.toFixed(1)}, length(endpoint));
      offset *= linewidth * mix(1.0, bombNearWidth, nearBoost);
    `)
    .replace('#include <logdepthbuf_vertex>', 'vBombViewPosition = mvPosition.xyz;\n#include <logdepthbuf_vertex>')
  material.fragmentShader = VARYING + material.fragmentShader.replace('void main() {',
    `void main() { if (!(${range})) discard;`)
  return material
}

export function createBombOutlineMaterials() {
  const farVisible = nativeLine(new THREE.LineBasicMaterial({ color, depthWrite: false }))
  const farOccluded = nativeLine(new THREE.LineDashedMaterial({
    color, opacity, transparent: true, depthTest: false, depthWrite: false, dashSize, gapSize,
  }))
  const nearVisible = nearLine(false), nearOccluded = nearLine(true)
  return {
    farVisible, farOccluded, nearVisible, nearOccluded,
    dispose() { for (const material of [farVisible, farOccluded, nearVisible, nearOccluded]) material.dispose() },
  }
}

export function createBombOutline(segments: readonly number[], materials: ReturnType<typeof createBombOutlineMaterials>) {
  const positions = new Float32Array(segments.length)
  const nearPositions: number[] = []
  let extra = MAX_EXTRA_SEGMENTS
  for (let i = 0; i < positions.length; i += 6) {
    const ax = segments[i], ay = segments[i + 2], az = -segments[i + 1]
    const bx = segments[i + 3], by = segments[i + 5], bz = -segments[i + 4]
    positions.set([ax, ay, az, bx, by, bz], i)
    const dx = bx - ax, dy = by - ay, dz = bz - az
    // A long edge can pass next to the camera with both endpoints distant.
    // Split only the quad geometry, preserving cumulative world-space dash
    // distances and the far path's exact original vertices.
    const count = Math.min(1 + extra, Math.max(1, Math.ceil(Math.hypot(dx, dy, dz) / SEGMENT_STEP)))
    extra -= count - 1
    for (let p = 0; p < count; p++) {
      const t = p / count, u = (p + 1) / count
      nearPositions.push(ax + dx*t, ay + dy*t, az + dz*t, ax + dx*u, ay + dy*u, az + dz*u)
    }
  }
  const farGeometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(positions, 3))
  const nearGeometry = new LineSegmentsGeometry().setPositions(nearPositions)
  const farDashed = new THREE.LineSegments(farGeometry, materials.farOccluded)
  const farVisible = new THREE.LineSegments(farGeometry, materials.farVisible)
  const nearDashed = new LineSegments2(nearGeometry, materials.nearOccluded)
  const nearVisible = new LineSegments2(nearGeometry, materials.nearVisible)
  farDashed.computeLineDistances()
  nearDashed.computeLineDistances()
  for (const dashed of [farDashed, nearDashed]) dashed.renderOrder = -2
  for (const solid of [farVisible, nearVisible]) solid.renderOrder = -1
  for (const mesh of [nearDashed, nearVisible]) {
    const prepare = mesh.onBeforeRender
    mesh.onBeforeRender = function (renderer) {
      // The addon synchronizes viewport size every draw. At the handover,
      // use the same physical-pixel width as the distant native line.
      prepare.call(this, renderer)
      const ratio = Math.max(1, renderer.getPixelRatio())
      this.material.linewidth = 1 / ratio
      this.material.uniforms.bombNearWidth.value =
        NEAR_WIDTH_DEVICE + PIXEL_RATIO_BOOST * (Math.min(MAX_BOOST_RATIO, ratio) - 1)
    }
  }
  return {
    objects: [farDashed, farVisible, nearDashed, nearVisible],
    dispose() { farGeometry.dispose(); nearGeometry.dispose() },
  }
}
