import * as THREE from 'three'
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js'

export type MapAntialias = 'auto' | 'fxaa' | 'native'

/** Screen-space AA operates on the composed display RGB, including the
 * single-sample depth-of-field output, without changing its depth buffer. */
export function createMapAntialias(renderer: THREE.WebGLRenderer) {
  let texture: THREE.FramebufferTexture | null = null
  const size = new THREE.Vector2(), origin = new THREE.Vector2()
  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.clone(FXAAShader.uniforms),
    vertexShader: `varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: FXAAShader.fragmentShader,
    depthTest: false, depthWrite: false, toneMapped: false,
  })
  const geometry = new THREE.PlaneGeometry(2, 2)
  const scene = new THREE.Scene(), camera = new THREE.Camera()
  const quad = new THREE.Mesh(geometry, material)
  quad.frustumCulled = false
  scene.add(quad)
  return {
    render() {
      renderer.getDrawingBufferSize(size)
      if (!size.x || !size.y) return
      if (!texture || texture.image.width !== size.x || texture.image.height !== size.y) {
        texture?.dispose()
        texture = new THREE.FramebufferTexture(size.x, size.y)
        texture.minFilter = texture.magFilter = THREE.LinearFilter
        texture.colorSpace = THREE.NoColorSpace
        material.uniforms.tDiffuse.value = texture
      }
      material.uniforms.resolution.value.set(1 / size.x, 1 / size.y)
      renderer.copyFramebufferToTexture(texture, origin)
      const clear = renderer.autoClear
      try { renderer.autoClear = false; renderer.render(scene, camera) }
      finally { renderer.autoClear = clear }
    },
    dispose() { texture?.dispose(); material.dispose(); geometry.dispose() },
  }
}
