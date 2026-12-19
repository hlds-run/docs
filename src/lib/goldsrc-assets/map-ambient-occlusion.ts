import * as THREE from 'three'
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js'

const MAX_X = 1200
const MAX_Y = 768
const MAX_PIXELS = 720_000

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
export function createMapAmbientOcclusion(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  if (!renderer.extensions.has('EXT_color_buffer_float') && !renderer.extensions.has('EXT_color_buffer_half_float'))
    throw new Error('Ambient occlusion is unavailable on this device.')
  const pass = new SSAOPass(scene, camera, 1, 1, 16)
  pass.normalMaterial.side = THREE.DoubleSide
  pass.normalMaterial.flatShading = true
  pass.kernelRadius = 24
  pass.renderToScreen = true
  pass.output = SSAOPass.OUTPUT.Default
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
    /** Runs after the main scene and before viewport overlays (no canvas clear). */
    apply() {
      if (disposed) return
      renderer.getDrawingBufferSize(size)
      if (!size.x || !size.y) return
      const [width, height] = mapAoResolution(size.x, size.y)
      if (width !== pass.width || height !== pass.height) pass.setSize(width, height)
      const uniforms = pass.ssaoMaterial.uniforms
      uniforms.cameraNear.value = camera.near
      uniforms.cameraFar.value = camera.far
      uniforms.cameraProjectionMatrix.value.copy(camera.projectionMatrix)
      uniforms.cameraInverseProjectionMatrix.value.copy(camera.projectionMatrixInverse)
      // Three's SSAO shader expresses these biases in normalized *linear*
      // depth. Convert our GoldSrc world distances as the map far plane varies.
      const distance = Math.max(1, camera.far - camera.near)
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
                (object.material.transparent || (object.material as THREE.ShaderMaterial).uniforms?.masked?.value))) {
            hidden.push(object)
            object.visible = false
          }
        })
        pass.render(renderer, pass.ssaoRenderTarget, pass.ssaoRenderTarget)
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
