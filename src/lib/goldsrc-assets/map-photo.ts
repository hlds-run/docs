import * as THREE from 'three'
import { photoCrop, type PhotoGrade } from './map-photo-settings.ts'

/** Apply lens distortion and grade the final display RGB once, after world lighting, AO and depth of field.
 * No second sRGB conversion: the copied framebuffer already contains display RGB. */
export function createPhotoGrade(renderer:THREE.WebGLRenderer) {
  let texture:THREE.FramebufferTexture|null=null
  const size=new THREE.Vector2(), origin=new THREE.Vector2()
  const material=new THREE.ShaderMaterial({
    depthTest:false,depthWrite:false,toneMapped:false,
    uniforms:{image:{value:null},exposure:{value:0},contrast:{value:1},saturation:{value:1},warmth:{value:0},tint:{value:0},vignette:{value:0},grain:{value:0},frameScale:{value:new THREE.Vector2(1,1)},fisheye:{value:0},lensWeights:{value:new THREE.Vector2(.5,.5)},chromatic:{value:0},glow:{value:0},glowStep:{value:new THREE.Vector2()}},
    vertexShader:`varying vec2 uvOut; void main(){ uvOut=uv; gl_Position=vec4(position.xy,0.,1.); }`,
    fragmentShader:`
      uniform sampler2D image;
      uniform float exposure,contrast,saturation,warmth,tint,vignette,grain;
      uniform vec2 frameScale,lensWeights,glowStep;
      uniform float fisheye,chromatic,glow;
      varying vec2 uvOut;
      vec3 linearRGB(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));}
      vec3 displayRGB(vec3 c){c=max(c,vec3(0.));return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(vec3(.0031308),c));}
      vec3 brightAt(vec2 uv) {
        vec3 c=texture2D(image,clamp(uv,vec2(0.),vec2(1.))).rgb;
        return c*smoothstep(.55,.95,dot(c,vec3(.2126,.7152,.0722)));
      }
      void main(){
        vec2 sampleUv=uvOut;
        if(fisheye>0.) {
          // Match photoLensUv for pointer picking in the distorted preview.
          vec2 offset=uvOut-.5;
          float radiusSquared=4.*dot(offset*offset,lensWeights);
          float k=1.5*fisheye;
          sampleUv=.5+offset*(1.+k*radiusSquared)/(1.+k);
        }
        vec3 c=texture2D(image,sampleUv).rgb;
        // Lateral chromatic aberration: green keeps the geometric lookup;
        // red and blue separate radially, with zero displacement at center.
        if(chromatic>0.) {
          vec2 offset=uvOut-.5;
          float r2=4.*dot(offset*offset,lensWeights);
          vec2 shift=offset*(.045*chromatic*r2);
          c.r=texture2D(image,clamp(sampleUv+shift,vec2(0.),vec2(1.))).r;
          c.b=texture2D(image,clamp(sampleUv-shift,vec2(0.),vec2(1.))).b;
        }
        // Soft highlight diffusion in display space, not an HDR bloom pass.
        // Sample only when enabled; fixed relative radius matches PNG exports.
        if(glow>0.) {
          vec2 d=glowStep;
          vec3 halo=(brightAt(sampleUv+vec2(d.x,0.))+brightAt(sampleUv-vec2(d.x,0.))
            +brightAt(sampleUv+vec2(0.,d.y))+brightAt(sampleUv-vec2(0.,d.y))
            +brightAt(sampleUv+d*.707)+brightAt(sampleUv-d*.707)
            +brightAt(sampleUv+vec2(d.x,-d.y)*.707)+brightAt(sampleUv+vec2(-d.x,d.y)*.707))*.125;
          c=1.-(1.-c)*(1.-halo*glow*.42);
        }
        if(exposure!=0.) c=displayRGB(linearRGB(c)*exp2(exposure));
        c=(c-.5)*contrast+.5;
        float l=dot(c,vec3(.2126,.7152,.0722));
        c=mix(vec3(l),c,saturation);
        c+=vec3(warmth*.18+tint*.07,-tint*.12,-warmth*.18+tint*.07);
        vec2 p=(uvOut-.5)*2./frameScale;
        c*=1.-vignette*smoothstep(.35,1.35,length(p));
        float n=fract(sin(dot(floor(gl_FragCoord.xy),vec2(12.9898,78.233)))*43758.5453)-.5;
        c+=n*grain*.16;
        gl_FragColor=vec4(clamp(c,0.,1.),1.);
      }`,
  })
  const geometry=new THREE.PlaneGeometry(2,2)
  const scene=new THREE.Scene(), quad=new THREE.Mesh(geometry,material), camera=new THREE.Camera()
  quad.frustumCulled=false;scene.add(quad)
  return {
    render(grade:PhotoGrade, aspect:number, fisheye:number, chromatic:number, glow:number) {
      renderer.getDrawingBufferSize(size)
      if(!size.x||!size.y)return
      if(!texture || texture.image.width!==size.x || texture.image.height!==size.y) {
        texture?.dispose()
        texture=new THREE.FramebufferTexture(size.x,size.y)
        texture.minFilter=texture.magFilter=THREE.LinearFilter
        material.uniforms.image.value=texture
      }
      renderer.copyFramebufferToTexture(texture,origin)
      for(const key of Object.keys(grade) as (keyof PhotoGrade)[])material.uniforms[key].value=grade[key]
      material.uniforms.fisheye.value=fisheye
      material.uniforms.chromatic.value=chromatic
      material.uniforms.glow.value=glow
      const radius=.012*Math.min(size.x,size.y)
      material.uniforms.glowStep.value.set(radius/size.x,radius/size.y)
      const diagonal=size.x*size.x+size.y*size.y
      material.uniforms.lensWeights.value.set(size.x*size.x/diagonal,size.y*size.y/diagonal)
      const crop=photoCrop(size.x,size.y,aspect)
      material.uniforms.frameScale.value.set(crop.width/size.x,crop.height/size.y)
      const clear=renderer.autoClear
      try { renderer.autoClear=false;renderer.render(scene,camera) }
      finally { renderer.autoClear=clear }
    },
    dispose(){texture?.dispose();material.dispose();geometry.dispose()},
  }
}
