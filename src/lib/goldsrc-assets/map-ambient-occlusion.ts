import * as THREE from 'three'
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js'

const MAX_X = 1200
const MAX_Y = 768
const MAX_PIXELS = 720_000
// Independent of MAP_SKY_MASK (bit 0).
const MAP_AO_CUTOUT_MASK = 2
type MapAoCamera = THREE.PerspectiveCamera | THREE.OrthographicCamera
const isMasked = (material: THREE.Material) => (material as THREE.ShaderMaterial).uniforms?.masked?.value === true

/** Keep post-processing cost bounded independently of the visible canvas/DPR. */
export function mapAoResolution(width: number, height: number): [number, number] {
  const x = Math.max(1, width), y = Math.max(1, height)
  const scale = Math.min(1, MAX_X / x, MAX_Y / y, Math.sqrt(MAX_PIXELS / (x * y)))
  return [Math.max(1, Math.floor(x * scale)), Math.max(1, Math.floor(y * scale))]
}

/**
 * Optional screen-space ambient occlusion on top of the existing rendered map.
 * The upstream Three pass does the normal/depth, occlusion and blur passes.
 * The final multiply pass preserves the displayed profile's colors and main
 * depth buffer, and does not add light emitters or change BSP lighting data.
 */
export function createMapAmbientOcclusion(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: MapAoCamera) {
  if (!renderer.extensions.has('EXT_color_buffer_float') && !renderer.extensions.has('EXT_color_buffer_half_float'))
    throw new Error('Ambient occlusion is unavailable on this device.')
  if (!renderer.getContext().getContextAttributes()?.stencil)
    throw new Error('Ambient occlusion requires a stencil buffer.')
  const pass = new SSAOPass(scene, camera, 1, 1, 16)
  pass.normalMaterial.side = THREE.DoubleSide
  pass.normalMaterial.flatShading = true
  pass.kernelRadius = 24
  pass.renderToScreen = true
  pass.output = SSAOPass.OUTPUT.Default
  // Preserve foreground pixels accepted by the exact main render alpha test.
  pass.copyMaterial.stencilWrite = true
  pass.copyMaterial.stencilWriteMask = 0
  pass.copyMaterial.stencilRef = MAP_AO_CUTOUT_MASK
  pass.copyMaterial.stencilFuncMask = MAP_AO_CUTOUT_MASK
  pass.copyMaterial.stencilFunc = THREE.NotEqualStencilFunc
  pass.copyMaterial.uniforms.mapAoDepth = { value: pass.normalRenderTarget.depthTexture }
  pass.copyMaterial.fragmentShader = /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D mapAoDepth;
    varying vec2 vUv;
    void main() {
      float valid = 1.0 - step(0.9999999, texture2D(mapAoDepth, vUv).r);
      float ao = texture2D(tDiffuse, vUv).r;
      gl_FragColor = vec4(vec3(mix(1.0, ao, 0.58 * valid)), 1.0);
    }
  `
  const hidden: THREE.Object3D[] = []
  const size = new THREE.Vector2()
  let disposed = false

  return {
    /** Use the real alpha test and depth ordering, at the display resolution. */
    drawBase(activeCamera: MapAoCamera = camera) {
      const restore = new Map<THREE.Material, [number, number, THREE.Material['stencilZPass']]>()
      scene.traverseVisible(object => {
        if (!(object instanceof THREE.Mesh) || object.userData.mapBackground) return
        const materials = Array.isArray(object.material) ? object.material : [object.material]
        for (const material of materials) {
          if (!material.visible || !material.colorWrite || !material.depthWrite || material.transparent ||
              material.stencilWrite || restore.has(material)) continue
          // The nearest opaque fragment owns the bit. A wall in front of a
          // grate clears it, while holes discarded by the grate never set it.
          restore.set(material, [material.stencilRef, material.stencilWriteMask, material.stencilZPass])
          material.stencilWrite = true
          material.stencilRef = isMasked(material) ? MAP_AO_CUTOUT_MASK : 0
          material.stencilWriteMask = MAP_AO_CUTOUT_MASK
          material.stencilZPass = THREE.ReplaceStencilOp
        }
      })
      try { renderer.render(scene, activeCamera) }
      finally {
        for (const [material, [ref, mask, zPass]] of restore) {
          material.stencilWrite = false
          material.stencilRef = ref
          material.stencilWriteMask = mask
          material.stencilZPass = zPass
        }
      }
    },
    /** Runs after the main scene and before viewport overlays (no canvas clear). */
    apply(activeCamera: MapAoCamera = camera, target: THREE.WebGLRenderTarget | null = null) {
      if (disposed) return
      renderer.getDrawingBufferSize(size)
      if (!size.x || !size.y) return
      const [width, height] = mapAoResolution(size.x, size.y)
      pass.camera = activeCamera
      if (width !== pass.width || height !== pass.height) pass.setSize(width, height)
      const perspective = activeCamera instanceof THREE.PerspectiveCamera ? 1 : 0
      // SSAOPass defaults to perspective regardless of the passed camera.
      // Its built-in orthographic reconstruction uses linear depth directly.
      if (pass.ssaoMaterial.defines.PERSPECTIVE_CAMERA !== perspective) {
        pass.ssaoMaterial.defines.PERSPECTIVE_CAMERA = perspective
        pass.ssaoMaterial.needsUpdate = true
      }
      const uniforms = pass.ssaoMaterial.uniforms
      uniforms.cameraNear.value = activeCamera.near
      uniforms.cameraFar.value = activeCamera.far
      uniforms.cameraProjectionMatrix.value.copy(activeCamera.projectionMatrix)
      uniforms.cameraInverseProjectionMatrix.value.copy(activeCamera.projectionMatrixInverse)
      // Three's SSAO shader expresses these biases in normalized *linear*
      // depth. Convert our GoldSrc world distances as the map far plane varies.
      const distance = Math.max(1, activeCamera.far - activeCamera.near)
      pass.minDistance = 1.25 / distance
      pass.maxDistance = 44 / distance
      const previousOverride = scene.overrideMaterial
      const previousTarget = renderer.getRenderTarget()
      const previousAutoClear = renderer.autoClear
      const previousColor = renderer.getClearColor(new THREE.Color())
      const previousAlpha = renderer.getClearAlpha()
      try {
        scene.traverseVisible(object => {
          // Don't add opaque contact shadows from sky, alpha-test
          // fences or debugging sprites when the normals pass overrides materials.
          if (object.userData.mapBackground || object instanceof THREE.Sprite ||
              (object instanceof THREE.Mesh && !Array.isArray(object.material) &&
                (object.material.transparent || isMasked(object.material)))) {
            hidden.push(object)
            object.visible = false
          }
        })
        pass.renderToScreen = target === null
        pass.render(renderer, pass.ssaoRenderTarget, target ?? pass.ssaoRenderTarget)
      } finally {
        for (const object of hidden) object.visible = true
        hidden.length = 0
        scene.overrideMaterial = previousOverride
        renderer.setRenderTarget(previousTarget)
        renderer.autoClear = previousAutoClear
        renderer.setClearColor(previousColor, previousAlpha)
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      pass.dispose()
      // The pinned upstream pass omits these two owned resources in dispose().
      pass.ssaoMaterial.dispose()
      pass.noiseTexture?.dispose()
    }
  }
}

export type MapAmbientOcclusion = ReturnType<typeof createMapAmbientOcclusion>
