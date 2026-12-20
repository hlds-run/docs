import { LIQUID_VERTEX_UV, subdivideLiquidFace } from './liquid-warp.mjs'
import * as THREE from 'three'
import { bspFaceNeedsWindingFlip } from './parser.ts'
import { LightmapAtlas } from './lightmapAtlas.ts'
import type { Bsp } from './parser.ts'
import { quakeToThree } from '../render/coords.ts'

/** GoldSrc samples lightmaps once every 16 world units. */
const LUMEL_SIZE = 16
const LIGHTMAP_OVERBRIGHT = 2
const UNLIT_SAMPLE = new Uint8Array([128, 128, 128])
// Preserve bounded object count on deliberately extreme custom maps; stock
// windows fit comfortably. Once exhausted, remaining faces sort per brush.
const MAX_INDIVIDUALLY_SORTED_BRUSH_FACES = 2048

/**
 * Tool textures the compiler leaves in the BSP but the engine never draws.
 * Rendering them would wall the map off with opaque orange slabs.
 */
const INVISIBLE_TEXTURES = new Set([
  'aaatrigger', 'clip', 'clipbevel', 'origin', 'skip', 'hint', 'null',
  'bevel', 'nodraw', 'trigger', 'contentwater', 'contentempty', 'black_hidden'
])

const isSky = (name: string): boolean => name.toLowerCase().startsWith('sky')

/**
 * Lightmap value treated as "ordinarily lit", i.e. a shading multiplier of 1.
 * Measured across de_inferno at the feet of every player in the sample demo,
 * the distribution is sharply bimodal — a median of 215 out in the sunlit
 * streets against 35..69 in the fifth to twenty-fifth percentile indoors — so
 * the open street is what a model's own skin brightness should correspond to.
 */
const LIGHT_REFERENCE = 215
/** A player in deep shade stays readable; one in sunlight stops short of white. */
const LIGHT_FLOOR = 0.45
const LIGHT_CEILING = 1.15

const shade = (texel: number): number =>
  Math.min(Math.max(texel / LIGHT_REFERENCE, LIGHT_FLOOR), LIGHT_CEILING)

/**
 * Display-space albedo modulated by the baked lightmap. Both samplers carry
 * raw bytes, matching legacy fixed-function modulation rather than linear PBR.
 */
const WORLD_VERTEX_SHADER = /* glsl */ `
  attribute vec2 lightmapUv;
  uniform bool liquid;
  uniform float liquidTime;
  ${LIQUID_VERTEX_UV}
  varying vec2 vUv;
  varying vec2 vLightmapUv;
  void main() {
    vUv = liquid ? classicLiquidUv(uv, liquidTime) : uv;
    vLightmapUv = lightmapUv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const WORLD_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D diffuseMap;
  uniform sampler2D lightmap;
  uniform float overbright;
  uniform float brightness;
  uniform float displayGamma;
  uniform int lightingView;
  uniform bool masked;
  uniform bool liquid;
  uniform bool brushUnlit;
  uniform float opacity;
  varying vec2 vUv;
  varying vec2 vLightmapUv;
  void main() {
    vec4 albedo = texture2D(diffuseMap, vUv);
    if (masked && albedo.a < 0.5) discard;
    vec3 light = texture2D(lightmap, vLightmapUv).rgb * overbright;
    vec3 displayed = lightingView == 2 ? light : (lightingView == 1 || liquid || brushUnlit ? albedo.rgb : albedo.rgb * light);
    vec3 shaded = clamp(displayed * brightness, 0.0, 1.0);
    gl_FragColor = vec4(pow(shaded, vec3(1.0 / displayGamma)), opacity);
  }
`

export type MapLightingProfile = 'reference' | 'studio'

// Static world-lighting reference derived from the defaults in Xash3D FWGS
// 34ed1e23016aded606f7b9f3f0da0554f8861e47: gamma 2.5, texture gamma 2.0,
// light gamma 2.5, brightness 0, normal lightstyle "m", and non-VBO overbright.
// This is an independently implemented display profile, not native Valve parity.
const REFERENCE_OVERBRIGHT = 4 / 3
const referencePaletteLut = Uint8Array.from({ length: 256 }, (_, n) =>
  Math.floor(Math.pow(n / 255, 2 / 2.5) * 255))
const referenceLightLut = Uint8Array.from({ length: 256 }, (_, n) => {
  const normalized = Math.min(1023, Math.floor(n * 33 / 8)) / 1023
  const corrected = Math.pow(Math.fround(Math.pow(normalized, 2.5)), 1 / 2.5)
  return Math.floor(corrected * 1023) >> 2
})

function remapRgb(data: Uint8Array, lut: Uint8Array): Uint8Array {
  const result = new Uint8Array(data.length)
  for (let i = 0; i < data.length; i += 4) {
    result[i] = lut[data[i]]
    result[i + 1] = lut[data[i + 1]]
    result[i + 2] = lut[data[i + 2]]
    result[i + 3] = data[i + 3]
  }
  return result
}

export type MapLightingView = 'baked' | 'unlit' | 'lightmap'

export interface BuiltMap {
  root: THREE.Object3D
  /** World-space bounding box, in Three.js coordinates. */
  bounds: THREE.Box3
  /** Adjusts the lighting multiplier applied to every surface. */
  setBrightness(value: number): void
  /** 1 is neutral; values above 1 lift the displayed midtones. */
  setDisplayGamma(value: number): void
  /** Inspect raw materials or baked lighting separately, without mutating the BSP. */
  setLightingView(view: MapLightingView): void
  /** Choose a static engine-compatible transfer or the brighter Studio transfer. */
  setLightingProfile(profile: MapLightingProfile): void
  /** Switches diffuse filtering only; the baked lightmap stays bilinear. */
  setTextureSmoothing(smooth: boolean): void
  /** Toggle diagnostic overlay on BSP faces with a sky texture. Opaque roofs are untouched. */
  setSkyOverlay(visible: boolean): void
  readonly hasSkySurfaces: boolean
  readonly hasLiquids: boolean
  setLiquidTime(seconds: number): void
  setLiquidsVisible(visible: boolean): void
  setSkyMask(stencilRef: number | null, fallback?: boolean): void
  setMovingBrushPose(index: number, position: readonly number[], basis: readonly number[]): void
  /**
   * Shading multiplier for a model standing at `point`, from the baked light
   * of the floor beneath it. Returns null when nothing is below — outside the
   * map, or mid-jump over a pit.
   */
  sampleLight(point: THREE.Vector3, out: THREE.Color): THREE.Color | null
  dispose(): void
}

interface FaceGeometry {
  textureIndex: number
  movingBrush: number | null
  liquid: boolean
  cutoutBrush: boolean
  opacity: number
  brushBlend: 'alpha' | 'additive' | null
  positions: number[]
  uvs: number[]
  lightmapUvs: number[]
  indices: number[]
}

export function buildMapScene(bsp: Bsp, options: { skyOverlay?: boolean; lightingProfile?: MapLightingProfile; movingBrushes?: ReadonlySet<number> } = {}): BuiltMap {
  const atlas = new LightmapAtlas(2048)
  const atlasTexture = new THREE.DataTexture(atlas.pixels, atlas.size, atlas.size, THREE.RGBAFormat)
  atlasTexture.minFilter = THREE.LinearFilter
  atlasTexture.magFilter = THREE.LinearFilter
  atlasTexture.generateMipmaps = false
  atlasTexture.colorSpace = THREE.NoColorSpace
  // Reserve a neutral sample for faces with no lightmap or without atlas space.
  // Never borrow the padding around the first real face as a fallback.
  const unlit = atlas.allocate(1, 1)!
  atlas.write(unlit.x, unlit.y, 1, 1, UNLIT_SAMPLE, 0)
  const unlitU = (unlit.x + 0.5) / atlas.size
  const unlitV = (unlit.y + 0.5) / atlas.size

  const diffuseTextures = new Map<number, THREE.DataTexture>()
  const diffuseSources = new Map<THREE.DataTexture, Uint8Array>()
  let lightingProfile: MapLightingProfile = 'studio'
  let textureSmoothing = true
  const materials: THREE.ShaderMaterial[] = []
  const liquidMeshes: { mesh: THREE.Mesh; material: THREE.ShaderMaterial }[] = []
  const geometryByTexture = new Map<string, FaceGeometry>()
  const skyPositions: number[] = []

  // Brush entities (doors, breakables, glass) are separate BSP models placed
  // by an entity's origin; collect those offsets so they land in the map.
  const modelOffsets = new Map<number, [number, number, number]>()
  const invisibleBrushModels = new Set<number>()
  const cutoutBrushModels = new Set<number>()
  const waterBrushAlpha = new Map<number, number>()
  // Valve HLSDK common/const.h declares mode 2 (texture alpha) and mode 5
  // (additive). Mode 4 is cutout, not uniform transparency. In the static
  // preview we apply the authored amount, not runtime game-DLL/renderfx updates.
  const blendBrushes = new Map<number, { blend: 'alpha' | 'additive'; amount: number }>()
  for (const entity of bsp.entities) {
    const model = entity.model
    if (!model || !model.startsWith('*')) continue
    const index = Number.parseInt(model.slice(1), 10)
    if (!Number.isSafeInteger(index) || index <= 0) continue
    // GoldSrc's non-normal modes use renderamt (default 0); an invisible
    // collision shell must not occlude the visible prop behind it. This is
    // display-only, and does not remove its BSP collision model.
    // The game hides func_ladder climb volumes. Some of their faces have
    // ordinary textures (e.g. the downward ladder cap on de_nuke).
    // Only the display is skipped; movement reads the submodel separately.
    if (entity.classname?.toLowerCase() === 'func_ladder') invisibleBrushModels.add(index)
    const renderMode = Number(entity.rendermode ?? 0)
    if (renderMode === 4) cutoutBrushModels.add(index)
    const renderAmount = Number(entity.renderamt ?? 0)
    const renderFx = Number(entity.renderfx ?? 0)
    if (Number.isFinite(renderAmount)) {
      const amount = THREE.MathUtils.clamp(renderAmount / 255, 0, 1)
      if (entity.classname?.toLowerCase() === 'func_water' && renderMode === 2) {
        waterBrushAlpha.set(index, amount)
      } else if (amount > 0 && (renderMode === 2 || renderMode === 5)) {
        blendBrushes.set(index, { blend: renderMode === 2 ? 'alpha' : 'additive', amount })
      }
    }
    if (Number.isInteger(renderMode) && renderMode >= 1 && renderMode <= 5 && renderAmount <= 0 && renderFx === 0)
      invisibleBrushModels.add(index)
    const origin = entity.origin?.split(/\s+/).map(Number)
    if (origin && origin.length === 3 && origin.every(Number.isFinite)) {
      modelOffsets.set(index, origin as [number, number, number])
    }
  }

  let skippedLightmaps = 0
  let individuallySortedFaces = 0
  let liquidTileBudget = 32_768

  for (let modelIndex = 0; modelIndex < bsp.models.length; modelIndex++) {
    if (invisibleBrushModels.has(modelIndex)) continue
    const model = bsp.models[modelIndex]
    const offset = modelOffsets.get(modelIndex) ?? [0, 0, 0]
    const movingBrush = options.movingBrushes?.has(modelIndex) ? modelIndex : null

    for (let f = 0; f < model.faceCount; f++) {
      const face = bsp.faces[model.firstFace + f]
      if (!face) continue
      const texInfo = bsp.texInfo[face.texInfo]
      if (!texInfo) continue
      const texture = bsp.textures[texInfo.textureIndex]
      if (!texture) continue

      const name = texture.name.toLowerCase()
      if (INVISIBLE_TEXTURES.has(name)) continue
      const sky = isSky(name)
      const liquid = name.startsWith('!') || name.startsWith('*') || waterBrushAlpha.has(modelIndex)
      const cutoutBrush = !liquid && cutoutBrushModels.has(modelIndex)
      const brush = liquid ? undefined : blendBrushes.get(modelIndex)
      const brushBlend = brush?.blend ?? null
      const opacity = liquid ? waterBrushAlpha.get(modelIndex) ?? 1 : brush?.amount ?? 1
      const translucent = brushBlend !== null || opacity < 1
      if (sky ? !options.skyOverlay : (!texture.pixels || texture.width === 0)) continue

      // Gather the face's winding by walking its surfedges.
      const points: [number, number, number][] = []
      for (let e = 0; e < face.edgeCount; e++) {
        const surfEdge = bsp.surfEdges[face.firstEdge + e]
        const edgeIndex = Math.abs(surfEdge) * 2
        // A negative surfedge means the edge is traversed backwards.
        const vertexIndex = surfEdge >= 0 ? bsp.edges[edgeIndex] : bsp.edges[edgeIndex + 1]
        const v = vertexIndex * 3
        points.push([
          bsp.vertices[v],
          bsp.vertices[v + 1],
          bsp.vertices[v + 2]
        ])
      }
      if (points.length < 3) continue

      if (sky) {
        const worldPoints = points.map(([x, y, z]) => quakeToThree(x + offset[0], y + offset[1], z + offset[2]))
        const normal = face.visibleNormal
        // BSP normals identify the playable side even if a compiler emitted a
        // different winding. quakeToThree preserves handedness. Without a plane,
        // fall back to the usual clockwise GoldSrc face convention.
        for (let i = 1; i < worldPoints.length - 1; i++) {
          const reverse = bspFaceNeedsWindingFlip(points[0],points[i],points[i+1],normal)
          skyPositions.push(...worldPoints[0], ...worldPoints[reverse ? i+1 : i], ...worldPoints[reverse ? i : i+1])
        }
        continue
      }

      // UVs and baked extents belong to the untransformed BSP face. Match
      // qrad's float projection before snapping extents to the 16-unit light
      // grid; otherwise tiny double-precision errors can change row strides.
      // https://github.com/ValveSoftware/halflife/blob/master/utils/qrad/lightmap.c#L3140-L3212
      const us: number[] = []
      const vs: number[] = []
      for (const p of points) {
        us.push(Math.fround(p[0] * texInfo.s[0] + p[1] * texInfo.s[1] + p[2] * texInfo.s[2] + texInfo.sShift))
        vs.push(Math.fround(p[0] * texInfo.t[0] + p[1] * texInfo.t[1] + p[2] * texInfo.t[2] + texInfo.tShift))
      }
      const minU = Math.floor(Math.min(...us) / LUMEL_SIZE)
      const maxU = Math.ceil(Math.max(...us) / LUMEL_SIZE)
      const minV = Math.floor(Math.min(...vs) / LUMEL_SIZE)
      const maxV = Math.ceil(Math.max(...vs) / LUMEL_SIZE)
      const lightmapWidth = maxU - minU + 1
      const lightmapHeight = maxV - minV + 1

      let rect = null
      const hasLight = face.lightmapOffset >= 0 && face.styles[0] !== 255
      if (hasLight &&
          lightmapWidth > 0 && lightmapHeight > 0 &&
          lightmapWidth <= 64 && lightmapHeight <= 64 &&
          face.lightmapOffset + lightmapWidth * lightmapHeight * 3 <= bsp.lighting.length) {
        rect = atlas.allocate(lightmapWidth, lightmapHeight)
        if (rect) atlas.write(rect.x, rect.y, lightmapWidth, lightmapHeight, bsp.lighting, face.lightmapOffset)
        else skippedLightmaps++
      }

      // Signed brush faces get an individual center for back-to-front sorting.
      // Keep liquid batching by brush as before, and solid batches by texture.
      const independentlySorted = brushBlend !== null && individuallySortedFaces < MAX_INDIVIDUALLY_SORTED_BRUSH_FACES
      if (independentlySorted) individuallySortedFaces++
      const key = independentlySorted ? 'face:' + modelIndex + ':' + f :
        translucent || liquid ? 'brush:' + modelIndex + ':' + texInfo.textureIndex + ':' + String(brushBlend) + ':' + Number(liquid)
          : (cutoutBrush ? 'cutout:' : 'solid:') + texInfo.textureIndex + (movingBrush===null?'':':moving:'+movingBrush)
      let group = geometryByTexture.get(key)
      if (!group) {
        group = { textureIndex: texInfo.textureIndex, movingBrush, liquid, cutoutBrush, opacity, brushBlend, positions: [], uvs: [], lightmapUvs: [], indices: [] }
        geometryByTexture.set(key, group)
      }

      const polygons = liquid && liquidTileBudget > 1
        ? subdivideLiquidFace(points, Math.min(2048, liquidTileBudget)) : [points]
      liquidTileBudget -= polygons.length - 1
      for (const polygon of polygons) {
        const baseIndex = group.positions.length / 3
        for (let i = 0; i < polygon.length; i++) {
          const point = polygon[i]
          const [x, y, z] = quakeToThree(point[0] + offset[0], point[1] + offset[1], point[2] + offset[2])
          group.positions.push(x, y, z)
          if (liquid) {
            // Legacy turbulent projection excludes the authored texture shift
            // and repeats over a fixed 64-unit tile, not the source image size.
            group.uvs.push(point[0] * texInfo.s[0] + point[1] * texInfo.s[1] + point[2] * texInfo.s[2],
              point[0] * texInfo.t[0] + point[1] * texInfo.t[1] + point[2] * texInfo.t[2])
          } else group.uvs.push(us[i] / texture.width, vs[i] / texture.height)

          if (rect && !liquid) {
            // Sample at lumel centres inside the packed block.
            const lu = us[i] / LUMEL_SIZE - minU + 0.5
            const lv = vs[i] / LUMEL_SIZE - minV + 0.5
            group.lightmapUvs.push((rect.x + lu) / atlas.size, (rect.y + lv) / atlas.size)
          } else {
            group.lightmapUvs.push(unlitU, unlitV)
          }
        }

        // BSP faces are convex, so a triangle fan is always valid.
        for (let i = 1; i < polygon.length - 1; i++) {
          const flip = (translucent || cutoutBrush) && bspFaceNeedsWindingFlip(polygon[0],polygon[i],polygon[i+1],face.visibleNormal)
          group.indices.push(baseIndex, baseIndex + (flip ? i + 1 : i), baseIndex + (flip ? i : i + 1))
        }
      }
    }
  }

  atlasTexture.needsUpdate = true

  const root = new THREE.Group()
  root.name = 'map'
  const bounds = new THREE.Box3()
  const surfaceMeshes: THREE.Mesh[] = []

  const movingMeshes = new Map<number, { mesh: THREE.Mesh; center: THREE.Vector3 }[]>()
  for (const { textureIndex, movingBrush, liquid, cutoutBrush, opacity, brushBlend, ...group } of geometryByTexture.values()) {
    if (group.indices.length === 0) continue
    const texture = bsp.textures[textureIndex]

    let diffuse = diffuseTextures.get(textureIndex)
    if (!diffuse) {
      // Not flipped, unlike the skybox: GoldSrc's `vs` texture coordinate and
      // an unflipped upload both start at the image's top row and increase
      // downward, so the two conventions already agree.
      diffuse = new THREE.DataTexture(texture.pixels!, texture.width, texture.height, THREE.RGBAFormat)
      diffuse.wrapS = THREE.RepeatWrapping
      diffuse.wrapT = THREE.RepeatWrapping
      diffuse.minFilter = THREE.LinearMipmapLinearFilter
      diffuse.magFilter = THREE.LinearFilter
      diffuse.generateMipmaps = true
      diffuse.anisotropy = 4
      // ShaderMaterial writes display values directly; an sRGB internal format
      // here would decode albedo on sampling without a matching output encode.
      diffuse.colorSpace = THREE.NoColorSpace
      diffuse.needsUpdate = true
      diffuseTextures.set(textureIndex, diffuse)
      diffuseSources.set(diffuse, texture.pixels!)
    }

    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(group.positions, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(group.uvs, 2))
    geometry.setAttribute('lightmapUv', new THREE.Float32BufferAttribute(group.lightmapUvs, 2))
    geometry.setIndex(group.indices)
    geometry.computeBoundingSphere()
    geometry.computeBoundingBox()
    if (geometry.boundingBox) bounds.union(geometry.boundingBox)
    const translucent = brushBlend !== null || opacity < 1
    // Three sorts by mesh origin, not geometry center. A real face/brush
    // centroid is needed because BSP vertices arrive in world coordinates.
    const center = translucent && geometry.boundingBox
      ? geometry.boundingBox.getCenter(new THREE.Vector3()) : null
    if (center) geometry.translate(-center.x, -center.y, -center.z)

    const material = new THREE.ShaderMaterial({
      uniforms: {
        diffuseMap: { value: diffuse },
        lightmap: { value: atlasTexture },
        overbright: { value: LIGHTMAP_OVERBRIGHT },
        brightness: { value: 1.0 },
        displayGamma: { value: 1.0 },
        lightingView: { value: 0 },
        masked: { value: texture.name.startsWith('{') },
        liquid: { value: liquid },
        brushUnlit: { value: brushBlend !== null },
        liquidTime: { value: 0 },
        opacity: { value: opacity }
      },
      vertexShader: WORLD_VERTEX_SHADER,
      fragmentShader: WORLD_FRAGMENT_SHADER,
      // Quake winds a front face clockwise; OpenGL calls that a back face.
      // Measured on de_inferno, 9342 of 9347 faces are wound opposite their
      // outward normal, so single-sided rendering makes it a coin-flip whether
      // a surface you are looking at survives culling — and any that loses is
      // a hole in the map. Drawing both sides costs some overdraw on a mesh of
      // barely 13k triangles and guarantees the map matches the game.
      // Blended and cutout brush faces are aligned to the signed plane.
      // Do not show the back of a masked brush through its front-face holes.
      side: (translucent || cutoutBrush) ? THREE.FrontSide : THREE.DoubleSide,
      transparent: translucent,
      blending: brushBlend === 'additive' ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: !translucent
    })
    materials.push(material)

    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = texture.name
    if (center) mesh.position.copy(center)
    mesh.frustumCulled = true
    if (movingBrush!==null) {
      const entries=movingMeshes.get(movingBrush)??[]
      const offset=modelOffsets.get(movingBrush)??[0,0,0]
      entries.push({mesh,center:mesh.position.clone().sub(new THREE.Vector3(...quakeToThree(...offset)))})
      movingMeshes.set(movingBrush,entries)
      mesh.userData.bspMovingBrush=movingBrush
    }
    root.add(mesh)
    if (liquid) liquidMeshes.push({ mesh, material })
    else if (!translucent) surfaceMeshes.push(mesh)
  }

  let skyMask: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | undefined
  let diagnosticSky: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | undefined
  if (skyPositions.length) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(skyPositions, 3))
    const material = new THREE.MeshBasicMaterial({
      color: 0x4caafa,
      opacity: 0.3,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false
    })
    diagnosticSky = new THREE.Mesh(geometry, material)
    diagnosticSky.name = 'BSP diagnostic sky surfaces'
    diagnosticSky.visible = false
    // Keep diagnostic geometry out of the solid mesh stats and point-light raycasts.
    const overlay = new THREE.Group()
    overlay.add(diagnosticSky)
    // Share geometry; the diagnostic overlay still shows the physical sky surfaces.
    const maskMaterial = new THREE.MeshBasicMaterial({
      color: 0x304b60, colorWrite: false, depthWrite: false, side: THREE.FrontSide, toneMapped: false,
      stencilWrite: true, stencilWriteMask: 1, stencilRef: 1,
      stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
    })
    // Sky polygons define where the backdrop can be seen, not depth blockers.
    // Test against the cleared far depth without moving the clipped geometry:
    // nearby sky polygons must not cut out farther opaque walls and cliffs.
    maskMaterial.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        '#include <dithering_fragment>\n gl_FragDepth = 1.0;'
      )
    }
    skyMask = new THREE.Mesh(geometry, maskMaterial)
    skyMask.name = 'BSP native sky stencil'
    skyMask.userData.mapBackground = true
    skyMask.renderOrder = 10
    skyMask.visible = false
    overlay.add(skyMask)
    root.add(overlay)
  }

  if (skippedLightmaps > 0) {
    console.warn(`${skippedLightmaps} faces exceeded the lightmap atlas and fell back to flat lighting`)
  }

  // --- point lighting -------------------------------------------------------
  //
  // GoldSrc shades a studio model by the lightmap of the surface under it, not
  // by scene lights, which is why a player walking into shadow goes dark. The
  // same trick works here: drop a ray, find the floor, read the texel that the
  // world shader would have used at that spot.
  const raycaster = new THREE.Raycaster()
  raycaster.far = 512
  const DOWN = new THREE.Vector3(0, -1, 0)
  const from = new THREE.Vector3()
  const bary = new THREE.Vector3()
  const triangle = new THREE.Triangle()

  const sampleLight = (point: THREE.Vector3, out: THREE.Color): THREE.Color | null => {
    // Start above the origin, which sits at the player's feet and can be a
    // hair inside the floor.
    from.copy(point).y += 24
    raycaster.set(from, DOWN)
    const hit = raycaster.intersectObjects(surfaceMeshes, false)[0]
    if (!hit || !hit.face || !(hit.object instanceof THREE.Mesh)) return null

    const lightmapUv = hit.object.geometry.getAttribute('lightmapUv')
    const position = hit.object.geometry.getAttribute('position')
    if (!lightmapUv || !position) return null

    // Three reports which triangle was hit but interpolates only `uv`, so the
    // lightmap coordinate has to be barycentrically weighted by hand.
    const { a, b, c } = hit.face
    triangle.set(
      new THREE.Vector3().fromBufferAttribute(position, a),
      new THREE.Vector3().fromBufferAttribute(position, b),
      new THREE.Vector3().fromBufferAttribute(position, c)
    )
    if (!triangle.getBarycoord(hit.object.worldToLocal(hit.point.clone()), bary)) return null

    const u = lightmapUv.getX(a) * bary.x + lightmapUv.getX(b) * bary.y + lightmapUv.getX(c) * bary.z
    const v = lightmapUv.getY(a) * bary.x + lightmapUv.getY(b) * bary.y + lightmapUv.getY(c) * bary.z

    const x = Math.min(Math.max(Math.floor(u * atlas.size), 0), atlas.size - 1)
    const y = Math.min(Math.max(Math.floor(v * atlas.size), 0), atlas.size - 1)
    const at = (y * atlas.size + x) * 4
    // Expressed relative to a normally-lit surface rather than as a raw
    // fraction. The world shader multiplies its lightmap in gamma space while
    // models are lit in linear space by three, so the engine's overbright does
    // not carry across — reusing it washes every player out to a pale ghost.
    // Anchoring on the mid-tone instead keeps a model's own skin brightness
    // where the map is ordinarily lit, and only real shade or real sunlight
    // moves it. The clamp stops a black corner erasing a player altogether.
    if (at === (unlit.y * atlas.size + unlit.x) * 4) return out.setRGB(1, 1, 1)
    out.setRGB(
      shade(atlas.pixels[at]),
      shade(atlas.pixels[at + 1]),
      shade(atlas.pixels[at + 2])
    )
    return out
  }

  function setLightingProfile(profile: MapLightingProfile): void {
    if (profile === lightingProfile) return
    lightingProfile = profile
    const reference = profile === 'reference'
    // Apply transfer before filtering, as the runtime does when uploading
    // palette and lightmap texels. Keep source buffers intact for switching.
    const lightPixels = reference ? remapRgb(atlas.pixels, referenceLightLut) : atlas.pixels
    if (reference) {
      // The reserved block (including its border) stays optically neutral.
      const neutral = Math.round(255 / REFERENCE_OVERBRIGHT)
      for (let y = unlit.y - 1; y <= unlit.y + 1; y++) {
        for (let x = unlit.x - 1; x <= unlit.x + 1; x++) {
          const pixel = (y * atlas.size + x) * 4
          lightPixels.fill(neutral, pixel, pixel + 3)
        }
      }
    }
    atlasTexture.image.data = lightPixels
    atlasTexture.needsUpdate = true
    for (const [texture, source] of diffuseSources) {
      texture.image.data = reference ? remapRgb(source, referencePaletteLut) : source
      texture.needsUpdate = true
    }
    for (const material of materials)
      material.uniforms.overbright.value = reference ? REFERENCE_OVERBRIGHT : LIGHTMAP_OVERBRIGHT
  }

  if (options.lightingProfile === 'reference') setLightingProfile('reference')
  const doorRotation = new THREE.Matrix4()
  const doorQuaternion = new THREE.Quaternion()
  const doorOrigin = new THREE.Vector3()

  return {
    root,
    bounds,
    sampleLight,
    setLightingProfile,
    setMovingBrushPose(index, position, m) {
      const entries=movingMeshes.get(index)
      if (!entries) return
      // Q maps Quake [x,y,z] to Three [x,z,-y]. Convert the same model
      // basis the clip hull uses via Q * m * Q^-1 without Euler ambiguity.
      doorRotation.set(m[0],m[2],-m[1],0,m[6],m[8],-m[7],0,-m[3],-m[5],m[4],0,0,0,0,1)
      doorQuaternion.setFromRotationMatrix(doorRotation)
      doorOrigin.set(position[0],position[2],-position[1])
      for (const {mesh,center} of entries) {
        mesh.quaternion.copy(doorQuaternion)
        mesh.position.copy(center).applyQuaternion(doorQuaternion).add(doorOrigin)
        mesh.updateMatrixWorld()
      }
    },
    setSkyOverlay(visible: boolean) { if (diagnosticSky) diagnosticSky.visible = visible },
    hasSkySurfaces: Boolean(skyMask),
    hasLiquids: liquidMeshes.length > 0,
    setLiquidTime(seconds) {
      const time = Number.isFinite(seconds) ? seconds % (2 * Math.PI) : 0
      for (const { material } of liquidMeshes) material.uniforms.liquidTime.value = time
    },
    setLiquidsVisible(visible) { for (const { mesh } of liquidMeshes) mesh.visible = visible },
    setSkyMask(stencilRef: number | null, fallback = false) {
      if (!skyMask) return
      skyMask.visible = stencilRef !== null || fallback
      skyMask.material.colorWrite = fallback
      skyMask.material.stencilWrite = stencilRef !== null
      if (stencilRef !== null) {
        skyMask.material.stencilRef = stencilRef
        skyMask.material.stencilWriteMask = stencilRef
      }
    },
    setBrightness(value: number) {
      for (const material of materials) material.uniforms.brightness.value = value
    },
    setDisplayGamma(value: number) {
      if (!Number.isFinite(value)) return
      const gamma = THREE.MathUtils.clamp(value, 0.5, 3)
      for (const material of materials) material.uniforms.displayGamma.value = gamma
    },
    setLightingView(view: MapLightingView) {
      const mode = view === 'unlit' ? 1 : view === 'lightmap' ? 2 : 0
      for (const material of materials) material.uniforms.lightingView.value = mode
    },
    setTextureSmoothing(smooth: boolean) {
      if (smooth === textureSmoothing) return
      textureSmoothing = smooth
      for (const texture of diffuseTextures.values()) {
        texture.minFilter = smooth ? THREE.LinearMipmapLinearFilter : THREE.NearestMipmapNearestFilter
        texture.magFilter = smooth ? THREE.LinearFilter : THREE.NearestFilter
        texture.anisotropy = smooth ? 4 : 1
        texture.needsUpdate = true
      }
    },
    dispose() {
      root.traverse((object) => {
        if (object instanceof THREE.Mesh && object !== skyMask) object.geometry.dispose()
      })
      for (const material of materials) material.dispose()
      for (const texture of diffuseTextures.values()) texture.dispose()
      diagnosticSky?.material.dispose()
      skyMask?.material.dispose()
      atlasTexture.dispose()
    }
  }
}
