import * as THREE from 'three'

import { bokehOffsets, maxBokehTaps, type MapBokehShape } from './map-bokeh.ts'

/** Circle of confusion in screen pixels, with an in-focus distance band. */
export function createMapDepthOfField(renderer: THREE.WebGLRenderer) {
  const depth = new THREE.DepthTexture(1, 1, THREE.UnsignedInt248Type)
  depth.format = THREE.DepthStencilFormat
  const target = new THREE.WebGLRenderTarget(1, 1, {
    stencilBuffer: true, colorSpace: THREE.SRGBColorSpace, depthTexture: depth, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
  })
  const size = new THREE.Vector2()
  const taps=Array.from({length:maxBokehTaps},()=>new THREE.Vector2())
  let previousShape:MapBokehShape|null=null
  const material = new THREE.ShaderMaterial({
    depthTest: true, depthFunc: THREE.AlwaysDepth, depthWrite: true, toneMapped: false,
    uniforms: {
      image: { value: target.texture }, depthMap: { value: depth },
      pixel: { value: new THREE.Vector2() }, planes: { value: new THREE.Vector2() },
      perspective: { value: false }, wireframe: { value: false }, blurBackground: { value: false },
      focus: { value: 0 }, range: { value: 1 }, strength: { value: 0 },
      apertureTaps: {value:taps}, apertureCount: {value:0},
    },
    vertexShader: `
      varying vec2 uvOut;
      void main() { uvOut = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
    `,
    fragmentShader: `
      uniform sampler2D image, depthMap;
      uniform vec2 pixel, planes;
      uniform float focus, range, strength;
      uniform vec2 apertureTaps[${maxBokehTaps}];
      uniform int apertureCount;
      uniform bool perspective, wireframe, blurBackground;
      varying vec2 uvOut;
      float distanceAt(float depth) {
        if (!perspective) return mix(planes.x, planes.y, depth);
        return (planes.x * planes.y) / mix(planes.y, planes.x, depth);
      }
      // Clear depth is an infinitely distant sky, not a finite far plane.
      float blurRadiusAt(float depth) {
        if (depth >= 1.0) return blurBackground ? strength : 0.0;
        return strength * smoothstep(range, 3.0 * range, abs(distanceAt(depth) - focus));
      }
      void main() {
        float depth = texture2D(depthMap, uvOut).r;
        vec4 color = texture2D(image, uvOut);
        bool background = depth >= 1.0;
        float radius = blurRadiusAt(depth);
        if (radius > 0.01) {
          vec4 sum = color;
          float weight = 1.0;
          vec2 targetSize = vec2(textureSize(depthMap, 0));
          for (int i=0; i<${maxBokehTaps}; i++) {
            if (i>=apertureCount) break;
            vec2 tap = uvOut + pixel * radius * apertureTaps[i];
            // Color and depth must come from the same texel. Bilinear color
            // sampling across a depth edge would leak foreground into the sky.
            ivec2 coord = ivec2(clamp(floor(tap * targetSize), vec2(0.0), targetSize - 1.0));
            float tapDepth = texelFetch(depthMap, coord, 0).r;
            // Reject cross-depth samples by default to protect sharp objects.
            bool tapBackground = tapDepth >= 1.0;
            float w = background ? (tapBackground ? 1.0 : 0.0) :
              wireframe ? 1.0 : tapBackground ? 0.0 :
              smoothstep(-max(range, 4.0), 0.0, distanceAt(tapDepth) - distanceAt(depth));
            // An out-of-focus silhouette is part of the blur, too. Admit a
            // rejected sample in proportion to its own circle of confusion:
            // two fully defocused surfaces mix across their shared edge, but
            // a focused foreground never leaks into the blurred background.
            if (w < 1.0) {
              float tapRadius = blurRadiusAt(tapDepth);
              w = max(w, smoothstep(0.0, max(radius, 1.0), tapRadius));
            }
            sum += texelFetch(image, coord, 0) * w;
            weight += w;
          }
          color = sum / weight;
        }
        // Preserve the main depth ordering for subsequent editor overlays.
        gl_FragDepth = depth;
        gl_FragColor = color;
        #include <colorspace_fragment>
      }
    `,
  })
  const geometry = new THREE.PlaneGeometry(2, 2)
  const scene = new THREE.Scene()
  const quad = new THREE.Mesh(geometry, material)
  quad.frustumCulled = false
  scene.add(quad)
  const camera = new THREE.Camera()
  return {
    render(view: THREE.OrthographicCamera | THREE.PerspectiveCamera, focus: number, range: number, strength: number, wireframe: boolean,
      draw: (target: THREE.WebGLRenderTarget) => void, blurBackground: boolean, shape:MapBokehShape='round') {
      if(shape!==previousShape){
        const offsets=bokehOffsets(shape)
        offsets.forEach(([x,y],i)=>taps[i].set(x,y))
        material.uniforms.apertureCount.value=offsets.length
        previousShape=shape
      }
      renderer.getDrawingBufferSize(size)
      // Focused details must not be rasterized at a lower resolution than the
      // output. The viewport/export already cap their drawing buffers at 8 MP.
      // Keep a defensive cap for direct callers and GPU allocation limits.
      const limit = Math.min(4096, renderer.capabilities.maxTextureSize)
      const scale = Math.min(1, limit / Math.max(1, size.x, size.y),
        Math.sqrt(8_000_000 / Math.max(1, size.x * size.y)))
      const w = Math.max(1, Math.floor(size.x * scale)), h = Math.max(1, Math.floor(size.y * scale))
      if (target.width !== w || target.height !== h) target.setSize(w, h)
      material.uniforms.pixel.value.set(1 / Math.max(1, size.x), 1 / Math.max(1, size.y))
      material.uniforms.planes.value.set(view.near, view.far)
      material.uniforms.perspective.value = view instanceof THREE.PerspectiveCamera
      material.uniforms.wireframe.value = wireframe
      material.uniforms.blurBackground.value = blurBackground
      material.uniforms.focus.value = THREE.MathUtils.clamp(focus, view.near, view.far)
      material.uniforms.range.value = range
      material.uniforms.strength.value = strength
      const previous = renderer.getRenderTarget()
      try {
        renderer.setRenderTarget(target)
        draw(target)
      } finally { renderer.setRenderTarget(previous) }
      renderer.render(scene, camera)
    },
    dispose() { target.dispose(); material.dispose(); geometry.dispose() },
  }
}
