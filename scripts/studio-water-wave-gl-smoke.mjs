import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {LIQUID_VERTEX_WAVE} from '../src/vendor/cs-viewer/bsp/liquid-warp.mjs';

const browser=await chromium.launch({
  executablePath:process.env.MODEL_VIEWER_CHROMIUM || undefined,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']
});
try {
  const page=await browser.newPage();
  const values=await page.evaluate(waveSource=>{
    const gl=document.createElement('canvas').getContext('webgl2');
    if(!gl) throw new Error('WebGL 2 unavailable');
    function shader(type,text){
      const shader=gl.createShader(type);
      gl.shaderSource(shader,text);
      gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(shader));
      return shader;
    }
    const program=gl.createProgram();
    gl.attachShader(program,shader(gl.VERTEX_SHADER,`#version 300 es
      uniform float seconds;
      uniform float scale;
      out float displacedY;
      ${waveSource}
      void main() {
        vec2 point = gl_VertexID == 0 ? vec2(0., 0.) : vec2(64., 0.);
        displacedY = 12.0 + classicLiquidWave(point,seconds,scale);
        gl_Position = vec4(point.x / 64., displacedY / 64., 0., 1.);
      }
    `));
    gl.attachShader(program,shader(gl.FRAGMENT_SHADER,'#version 300 es\nprecision highp float; out vec4 color; void main(){color=vec4(1.0);}'));
    gl.transformFeedbackVaryings(program,['displacedY'],gl.INTERLEAVED_ATTRIBS);
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.enable(gl.RASTERIZER_DISCARD);
    const buffer=gl.createBuffer();
    gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER,buffer);
    gl.bufferData(gl.TRANSFORM_FEEDBACK_BUFFER,8,gl.DYNAMIC_READ);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER,0,buffer);
    function positions(seconds,scale){
      gl.uniform1f(gl.getUniformLocation(program,'seconds'),seconds);
      gl.uniform1f(gl.getUniformLocation(program,'scale'),scale);
      gl.beginTransformFeedback(gl.POINTS);
      gl.drawArrays(gl.POINTS,0,2);
      gl.endTransformFeedback();
      const y=new Float32Array(2);
      gl.getBufferSubData(gl.TRANSFORM_FEEDBACK_BUFFER,0,y);
      if(gl.getError()!==gl.NO_ERROR)throw new Error('WebGL feedback failed');
      return [...y];
    }
    return {start:positions(0,.4),advance:positions(.37,.4),under:positions(.37,-.4),flat:positions(.37,0)};
  },LIQUID_VERTEX_WAVE);
  assert.deepEqual(values.flat,[12,12]);
  assert.ok(values.start.every((value,i)=>Math.abs(values.advance[i]-value)>.1),'physical vertex heights change over time');
  assert.ok(Math.abs((values.advance[0]-values.start[0])-(values.advance[1]-values.start[1]))>.1,'neighboring vertices change by different heights, not a moving flat plane');
  assert.ok(values.advance.every((value,i)=>Math.abs(value+values.under[i]-24)<1e-4),'underside mirrors displacement');
  console.log('PASS real WebGL geometric waves, tilted tiles, flat zero scale and underside.');
} finally { await browser.close(); }
