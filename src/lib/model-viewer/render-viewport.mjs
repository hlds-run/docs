import { projectHitboxHandles } from './studio-hitbox-drag.mjs';
import { resolveStudioFirstPerson, STUDIO_CAMERA_SOURCES } from './studio-camera.mjs';
import {
  add, applyBone, clamp, dot, hitAabb, hitTriangle, length, makeCamera, mul,
  niceStep, normalize, pixelRay, sub, validBounds, vec3,
} from './render-math.mjs';

const STUDIO_FLATSHADE = 1;
const STUDIO_CHROME = 2;
const STUDIO_FULLBRIGHT = 4;
const STUDIO_ADDITIVE = 32;
const STUDIO_MASKED = 64;
const STUDIO_ALPHA = 16;
const MAX_VISIBLE_VERTICES = 1_500_000;
const MIN_DISTANCE = 0.0001;
const DEFAULT_YAW = -Math.PI * 0.24;
const DEFAULT_PITCH = Math.PI * 0.105;
const FOV = Math.PI / 4;
const MODEL_MODES = new Set(['textured', 'solid', 'smooth', 'flat', 'wireframe', 'uv']);
const CAMERA_MODES = new Set(['orbit', 'free', 'firstPerson']);
const CAMERA_PRESETS = Object.freeze({
  front: [0, 0],
  back: [Math.PI, 0],
  left: [Math.PI / 2, 0],
  right: [-Math.PI / 2, 0],
  side: [-Math.PI / 2, 0],
  top: [0, Math.PI / 2],
  bottom: [0, -Math.PI / 2],
  iso: [DEFAULT_YAW, DEFAULT_PITCH],
});
const IDENTITY = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const DEFAULT_BACKGROUND = [0.038, 0.059, 0.093, 1];
const DEFAULTS = Object.freeze({
  mode: 'textured',
  solidShading: 'smooth',
  showWireOverlay: false,
  camera: 'orbit',
  firstPersonSource: 'auto',
  projection: 'perspective',
  skin: 0,
  bodygroups: Object.freeze([]),
  texture: 0,
  topColor: null,
  bottomColor: null,
  showGrid: true,
  showAxes: true,
  showBones: false,
  showHitboxes: false,
  showAttachments: false,
  showBounds: false,
  showHull: false,
  showNormals: false,
  showUv: true,
  showGround: false,
  filter: 'nearest',
  background: Object.freeze(DEFAULT_BACKGROUND),
});

const MESH_VERTEX = `
attribute vec3 a_position;
attribute vec3 a_normal;
attribute vec2 a_uv;
uniform mat4 u_clip;
varying mediump vec3 v_normal;
varying mediump vec2 v_uv;
void main() {
  gl_Position = u_clip * vec4(a_position, 1.0);
  v_normal = a_normal;
  v_uv = a_uv;
}`;
const MESH_FRAGMENT = `
precision mediump float;
uniform sampler2D u_texture;
uniform vec2 u_textureSize;
uniform vec4 u_color;
uniform vec3 u_cameraRight;
uniform vec3 u_cameraUp;
uniform float u_useTexture;
uniform float u_lighting;
uniform float u_mask;
uniform float u_chrome;
uniform float u_repeat;
uniform float u_checker;
varying mediump vec3 v_normal;
varying mediump vec2 v_uv;
void main() {
  vec3 n = normalize(v_normal);
  vec2 uv = v_uv / u_textureSize;
  if (u_chrome > 0.5) {
    // A view-space environment preview, not a reconstruction of level lighting.
    uv = 0.5 + 0.49 * vec2(dot(n, u_cameraRight), -dot(n, u_cameraUp));
  } else if (u_repeat > 0.5) {
    uv = fract(uv);
  }
  vec4 color = u_color;
  if (u_useTexture > 0.5) color *= texture2D(u_texture, uv);
  if (u_mask > 0.5 && color.a < 0.5) discard;
  if (u_checker > 0.5) {
    float tile = mod(floor(gl_FragCoord.x / 12.0) + floor(gl_FragCoord.y / 12.0), 2.0);
    vec3 check = mix(vec3(0.22, 0.25, 0.29), vec3(0.33, 0.36, 0.40), tile);
    color = vec4(mix(check, color.rgb, color.a), 1.0);
  }
  float light = 0.57 + 0.43 * max(0.0, dot(n, vec3(0.35, -0.61, 0.71)));
  gl_FragColor = vec4(color.rgb * mix(1.0, light, u_lighting), color.a);
}`;
const LINE_VERTEX = `
attribute vec3 a_position;
uniform mat4 u_clip;
void main() { gl_Position = u_clip * vec4(a_position, 1.0); }`;
const LINE_FRAGMENT = `
precision mediump float;
uniform vec4 u_color;
void main() { gl_FragColor = u_color; }`;

function asVec3(x, backup = [0, 0, 0]) {
  return vec3(x) ? [x[0], x[1], x[2]] : Array.from(backup);
}

function asInteger(number, fallback = 0) {
  return Number.isSafeInteger(number) ? number : fallback;
}

function sanitizeBackground(value) {
  if (!value || value.length < 3 || !vec3(value)) return Array.from(DEFAULT_BACKGROUND);
  return [clamp(value[0], 0, 1), clamp(value[1], 0, 1), clamp(value[2], 0, 1),
    Number.isFinite(value[3]) ? clamp(value[3], 0, 1) : 1];
}

function rgbaFromPalette(texture) {
  const size = texture.width * texture.height;
  if (!(texture.pixels instanceof Uint8Array) || texture.pixels.length < size
    || !(texture.palette instanceof Uint8Array) || texture.palette.length < 768) {
    throw new Error('Texture is missing its indexed pixels or palette.');
  }
  const bytes = new Uint8Array(size * 4);
  for (let i = 0; i < size; i++) {
    const index = texture.pixels[i];
    bytes[i * 4] = texture.palette[index * 3];
    bytes[i * 4 + 1] = texture.palette[index * 3 + 1];
    bytes[i * 4 + 2] = texture.palette[index * 3 + 2];
    bytes[i * 4 + 3] = (texture.flags & STUDIO_MASKED) && index === 255 ? 0 : 255;
  }
  return bytes;
}

function compileProgram(gl, vertex, fragment, attr, uni) {
  const shaders = [];
  let program;
  try {
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      if (!shader) throw new Error('Graphics shader allocation failed.');
      shaders.push(shader);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error('Graphics shader compilation failed: ' + gl.getShaderInfoLog(shader));
      }
    }
    program = gl.createProgram();
    if (!program) throw new Error('Graphics program allocation failed.');
    for (const shader of shaders) gl.attachShader(program, shader);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error('Graphics program linking failed: ' + gl.getProgramInfoLog(program));
    }
    return {
      program,
      attr: Object.fromEntries(attr.map((key) => [key, gl.getAttribLocation(program, 'a_' + key)])),
      uni: Object.fromEntries(uni.map((key) => [key, gl.getUniformLocation(program, 'u_' + key)])),
    };
  } catch (error) {
    if (program) gl.deleteProgram(program);
    throw error;
  } finally {
    for (const shader of shaders) gl.deleteShader(shader);
  }
}

function createBuffer(gl, data, usage = gl.STATIC_DRAW, target = gl.ARRAY_BUFFER) {
  const buffer = gl.createBuffer();
  if (!buffer) throw new Error('Graphics buffer allocation failed.');
  gl.bindBuffer(target, buffer);
  gl.bufferData(target, data, usage);
  return buffer;
}

function bindAttribute(gl, location, buffer, size) {
  if (location < 0) return;
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.enableVertexAttribArray(location);
  gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
}

function disableAttribute(gl, location, x = 0, y = 0, z = 0, w = 1) {
  if (location < 0) return;
  gl.disableVertexAttribArray(location);
  gl.vertexAttrib4f(location, x, y, z, w);
}

function boundsFromPositions(vertices) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < vertices.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const v = vertices[i + j];
      if (!Number.isFinite(v)) continue;
      if (v < min[j]) min[j] = v;
      if (v > max[j]) max[j] = v;
    }
  }
  return validBounds({ min, max }) ? { min, max } : null;
}

function joinBounds(a, b) {
  if (!a) return b;
  if (!b) return a;
  return { min: a.min.map((v, i) => Math.min(v, b.min[i])), max: a.max.map((v, i) => Math.max(v, b.max[i])) };
}

function cloneBounds(b) {
  return b ? { min: [...b.min], max: [...b.max] } : null;
}

function poseArray(output, input, bones, pose, direction) {
  if (!pose) {
    output.set(input);
    return;
  }
  for (let v = 0, i = 0; i < input.length; v++, i += 3) {
    const o = 16 * bones[v];
    const x = input[i], y = input[i + 1], z = input[i + 2];
    if (o + 15 >= pose.length) {
      output[i] = x;
      output[i + 1] = y;
      output[i + 2] = z;
      continue;
    }
    // Studio vertices and normals have separate one-bone rigid bindings.
    output[i] = x * pose[o] + y * pose[o + 4] + z * pose[o + 8] + (direction ? 0 : pose[o + 12]);
    output[i + 1] = x * pose[o + 1] + y * pose[o + 5] + z * pose[o + 9] + (direction ? 0 : pose[o + 13]);
    output[i + 2] = x * pose[o + 2] + y * pose[o + 6] + z * pose[o + 10] + (direction ? 0 : pose[o + 14]);
  }
}

function flatNormals(out, p, sourceNormals) {
  for (let i = 0; i < p.length; i += 9) {
    const x = p[i + 3] - p[i], y = p[i + 4] - p[i + 1], z = p[i + 5] - p[i + 2];
    const a = p[i + 6] - p[i], b = p[i + 7] - p[i + 1], c = p[i + 8] - p[i + 2];
    const nx = y * c - z * b, ny = z * a - x * c, nz = x * b - y * a;
    const sign = nx * sourceNormals[i] + ny * sourceNormals[i + 1] + nz * sourceNormals[i + 2] < 0 ? -1 : 1;
    const norm = Math.hypot(nx, ny, nz);
    const scale = norm > 1e-14 ? sign / norm : 0;
    for (let j = 0; j < 9; j += 3) {
      out[i + j] = nx * scale;
      out[i + j + 1] = ny * scale;
      out[i + j + 2] = nz * scale;
    }
  }
}

function outlineBox(lines, min, max, pose = null, bone = -1) {
  const pts = Array.from({ length: 8 }, (_, i) => applyBone(pose, bone,
    (i & 1) ? max[0] : min[0], (i & 2) ? max[1] : min[1], (i & 4) ? max[2] : min[2]));
  for (let i = 0; i < 8; i++) {
    for (let bit = 1; bit < 8; bit <<= 1) {
      if (!(i & bit)) lines.push(...pts[i], ...pts[i | bit]);
    }
  }
}

function crossMarker(lines, point, size) {
  for (let i = 0; i < 3; i++) {
    const a = [...point], b = [...point];
    a[i] -= size;
    b[i] += size;
    lines.push(...a, ...b);
  }
}

function textureIndex(model, mesh, selection) {
  const family = model.skinFamilies?.[selection] ?? model.skinFamilies?.[0];
  return family?.[mesh.skinRef] ?? mesh.skinRef;
}

function visibleMeshes(model, bodygroups) {
  const result = [];
  if (!model) return result;
  for (const [part, group] of (model.bodyParts ?? []).entries()) {
    if (!group.models?.length) continue;
    const variant = clamp(asInteger(bodygroups[part]), 0, group.models.length - 1);
    for (const [meshIndex, mesh] of (group.models[variant]?.meshes ?? []).entries()) {
      if (!(mesh.positions instanceof Float32Array) || !mesh.positions.length
        || mesh.positions.length % 9 !== 0 || mesh.normals.length !== mesh.positions.length
        || mesh.uvs.length !== mesh.positions.length / 3 * 2
        || mesh.vertexBones.length !== mesh.positions.length / 3
        || mesh.normalBones.length !== mesh.positions.length / 3) continue;
      result.push({ mesh, part, variant, meshIndex });
    }
  }
  return result;
}

/**
 * A client-only WebGL viewport for parsed, triangulated GoldSrc studio models.
 * setScene() accepts the parser model, setPose() accepts its column-major bone matrices.
 * Measurements and picks stay in native model units; no physical scale is assumed.
 */
export function createModelViewport(canvas, options = {}) {
  const view = canvas.ownerDocument?.defaultView;
  if (!view) throw new Error('A browser canvas is required.');
  const gl = canvas.getContext('webgl', {
    alpha: true, antialias: true, depth: true, premultipliedAlpha: false,
    preserveDrawingBuffer: false, stencil: false,
  });
  if (!gl) throw new Error('WebGL is unavailable. Try enabling hardware acceleration or another browser.');
  let prop = null;
  let highlightedHitbox = null;
  let scene = null, pose = null, settings = { ...DEFAULTS };
  let sceneFilename = '';
  let programs, buffers, blankTexture, uintIndices, gpuTextureSize, maxViewport;
  let batches = [], shownBounds = null, meshCount = 0, vertexCount = 0;
  let textures = new Map(), overrides = new Map(), textureBytes = 0;
  const warnings = new Set();
  let aim = [0, 0, 0], freeEye = null, distance = 84, radius = 30, orthoHalfHeight = 32;
  let yaw = DEFAULT_YAW, pitch = DEFAULT_PITCH, groundZ = 0;
  let keepFit = true, autoFrame = false, batchDirty = true, poseDirty = true, notify = true;
  let raf = 0, destroyed = false, lost = false, failed = false;
  let mark = null;
  let camera = null;
  let hadHitboxHandles = false;
  const previousTouchAction = canvas.style.touchAction;
  const previousTabIndex = canvas.getAttribute('tabindex');
  const pointers = new Map();

  function initialize() {
    try {
      programs = {};
      programs.line = compileProgram(gl, LINE_VERTEX, LINE_FRAGMENT, ['position'], ['clip', 'color']);
      programs.mesh = compileProgram(gl, MESH_VERTEX, MESH_FRAGMENT,
        ['position', 'normal', 'uv'],
        ['clip', 'texture', 'textureSize', 'color', 'cameraRight', 'cameraUp', 'useTexture',
          'lighting', 'mask', 'chrome', 'repeat', 'checker']);
      buffers = {};
      for (const key of ['line', 'quadPosition', 'quadUv']) buffers[key] = createBuffer(gl, 0, gl.DYNAMIC_DRAW);
      uintIndices = gl.getExtension('OES_element_index_uint');
      gpuTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      maxViewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
      blankTexture = gl.createTexture();
      if (!blankTexture) throw new Error('Graphics texture allocation failed.');
      gl.bindTexture(gl.TEXTURE_2D, blankTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
        new Uint8Array([255, 255, 255, 255]));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.disable(gl.CULL_FACE); // Keep two-sided and mod-authored winding visible.
      gl.depthFunc(gl.LEQUAL);
    } catch (error) {
      freeGl();
      throw error;
    }
  }

  function deleteBatch(batch) {
    for (const buffer of [batch.vertexBuffer, batch.normalBuffer, batch.uvBuffer, batch.flatBuffer, batch.wireBuffer]) {
      if (buffer) gl.deleteBuffer(buffer);
    }
  }

  function clearBatches() {
    if (!lost) batches.forEach(deleteBatch);
    batches = [];
    meshCount = 0;
    vertexCount = 0;
    shownBounds = null;
  }

  function clearTextureCache() {
    if (!lost) for (const item of textures.values()) if (item) gl.deleteTexture(item.glTexture);
    textures.clear();
    textureBytes = 0;
  }

  function invalidateTextures() {
    clearTextureCache();
    invalidate(true);
  }

  function freeGl() {
    if (lost) return;
    clearBatches();
    clearTextureCache();
    for (const program of Object.values(programs ?? {})) gl.deleteProgram(program.program);
    for (const buffer of Object.values(buffers ?? {})) gl.deleteBuffer(buffer);
    if (blankTexture) gl.deleteTexture(blankTexture);
    programs = undefined;
    buffers = undefined;
    blankTexture = undefined;
  }

  function material(index) {
    if(index >= (scene?.textures?.length ?? 0)) return prop?.model.textures?.[index-(scene?.textures?.length ?? 0)] ?? null;
    const source = scene?.textures?.[index];
    if (!source) return null;
    const updated = overrides.get(index);
    return updated ? { ...source, ...updated } : source;
  }

  function textureImage(index) {
    const source = material(index);
    if (!source) return null;
    if (textures.has(index)) {
      const current = textures.get(index);
      // Mark recently used images before evicting inactive skins.
      textures.delete(index);
      textures.set(index, current);
      return current;
    }
    const { width, height } = source;
    const bytes = 4 * width * height;
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1
      || width > gpuTextureSize || height > gpuTextureSize || bytes > 32 * 1024 * 1024) {
      warnings.add('A texture exceeds the device preview size limit.');
      textures.set(index, null);
      return null;
    }
    let tex;
    try {
      const rgba = source.rgba ?? (options.textureToRgba
        ? options.textureToRgba(source, { topColor: settings.topColor, bottomColor: settings.bottomColor })
        : rgbaFromPalette(source));
      if (!(rgba instanceof Uint8Array) || rgba.length !== bytes) throw new Error('Invalid RGBA texture size.');
      const budget = 96 * 1024 * 1024;
      for (const [k, item] of textures) {
        if (textureBytes + bytes <= budget) break;
        if (item) {
          gl.deleteTexture(item.glTexture);
          textureBytes -= item.bytes;
        }
        textures.delete(k);
      }
      tex = gl.createTexture();
      if (!tex) throw new Error('Graphics texture allocation failed.');
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const filter = settings.filter === 'linear' ? gl.LINEAR : gl.NEAREST;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      const item = { width, height, bytes, glTexture: tex };
      textures.set(index, item);
      textureBytes += bytes;
      return item;
    } catch {
      if (tex) gl.deleteTexture(tex);
      warnings.add('A texture could not be uploaded; the affected mesh is shown without it.');
      textures.set(index, null);
      return null;
    }
  }

  function rebuildBatches() {
    clearBatches();
    warnings.delete('The viewport vertex budget was reached.');
    const base = visibleMeshes(scene, settings.bodygroups);
    const attachment = visibleMeshes(prop?.model, []).map(info => ({ ...info, prop: true }));
    for (const info of [...base, ...attachment]) {
      const { mesh } = info;
      const count = mesh.positions.length / 3;
      if (vertexCount + count > MAX_VISIBLE_VERTICES) {
        warnings.add('The viewport vertex budget was reached.');
        continue;
      }
      const batch = {
        ...info, count, bounds: null,
        positions: new Float32Array(mesh.positions.length),
        normals: new Float32Array(mesh.normals.length),
      };
      // Track partially allocated buffers so a context reset can free them.
      batches.push(batch);
      batch.vertexBuffer = createBuffer(gl, mesh.positions.byteLength, gl.DYNAMIC_DRAW);
      batch.normalBuffer = createBuffer(gl, mesh.normals.byteLength, gl.DYNAMIC_DRAW);
      batch.uvBuffer = createBuffer(gl, mesh.uvs);
      vertexCount += count;
      meshCount++;
    }
    batchDirty = false;
    poseDirty = true;
  }

  function preparePose() {
    if (batchDirty) rebuildBatches();
    if (!poseDirty) return;
    shownBounds = null;
    const propPose = prop?.mount.update(scene, pose, prop.anchor);
    if (prop) prop.frame = propPose.frame;
    for (const batch of batches) {
      const { mesh } = batch;
      const matrices = batch.prop ? propPose.matrices : pose;
      poseArray(batch.positions, mesh.positions, mesh.vertexBones, matrices, false);
      poseArray(batch.normals, mesh.normals, mesh.normalBones, matrices, true);
      batch.bounds = boundsFromPositions(batch.positions);
      if (!batch.prop) shownBounds = joinBounds(shownBounds, batch.bounds);
      gl.bindBuffer(gl.ARRAY_BUFFER, batch.vertexBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, batch.positions);
      gl.bindBuffer(gl.ARRAY_BUFFER, batch.normalBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, batch.normals);
      batch.flatDirty = true;
      batch.wireDirty = true;
    }
    poseDirty = false;
  }

  function getFlatBuffer(batch) {
    if (!batch.flatBuffer) {
      batch.flatBuffer = createBuffer(gl, batch.normals.byteLength, gl.DYNAMIC_DRAW);
      batch.flatNormals = new Float32Array(batch.normals.length);
    }
    if (batch.flatDirty) {
      flatNormals(batch.flatNormals, batch.positions, batch.normals);
      gl.bindBuffer(gl.ARRAY_BUFFER, batch.flatBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, batch.flatNormals);
      batch.flatDirty = false;
    }
    return batch.flatBuffer;
  }

  function wireBatch(batch, color = [0.68, 0.85, 0.94, 1]) {
    const glBuffer = batch.wireBuffer;
    if (!glBuffer && (batch.count <= 65536 || uintIndices)) {
      const Index = batch.count <= 65536 ? Uint16Array : Uint32Array;
      const indices = new Index(batch.count * 2);
      for (let i = 0, j = 0; i < batch.count; i += 3, j += 6) {
        indices[j] = i;
        indices[j + 1] = i + 1;
        indices[j + 2] = i + 1;
        indices[j + 3] = i + 2;
        indices[j + 4] = i + 2;
        indices[j + 5] = i;
      }
      batch.wireType = Index === Uint16Array ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT;
      batch.wireBuffer = createBuffer(gl, indices, gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER);
    }
    const w = programs.line;
    gl.useProgram(w.program);
    gl.uniformMatrix4fv(w.uni.clip, false, camera.matrix);
    gl.uniform4fv(w.uni.color, color);
    // Attribute indices can alias those of the previous program, so always bind
    // the right buffer before switching draw topology.
    if (batch.wireType) {
      bindAttribute(gl, w.attr.position, batch.vertexBuffer, 3);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, batch.wireBuffer);
      gl.drawElements(gl.LINES, batch.count * 2, batch.wireType, 0);
    } else {
      if (!batch.wireBuffer) {
        batch.wirePositions = new Float32Array(batch.positions.length * 2);
        batch.wireBuffer = createBuffer(gl, batch.wirePositions.byteLength, gl.DYNAMIC_DRAW);
      }
      if (batch.wireDirty) {
        const p = batch.positions, lines = batch.wirePositions;
        for (let i = 0, j = 0; i < p.length; i += 9, j += 18) {
          lines.set(p.subarray(i, i + 6), j);
          lines.set(p.subarray(i + 3, i + 9), j + 6);
          lines.set(p.subarray(i + 6, i + 9), j + 12);
          lines.set(p.subarray(i, i + 3), j + 15);
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, batch.wireBuffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, lines);
        batch.wireDirty = false;
      }
      bindAttribute(gl, w.attr.position, batch.wireBuffer, 3);
      gl.drawArrays(gl.LINES, 0, batch.count * 2);
    }
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, Math.max(1, view.devicePixelRatio || 1));
    const maxW = Math.min(4096, maxViewport?.[0] ?? 4096);
    const maxH = Math.min(4096, maxViewport?.[1] ?? 4096);
    const width = Math.max(1, rect.width || canvas.clientWidth || 1);
    const height = Math.max(1, rect.height || canvas.clientHeight || 1);
    const ratio = Math.min(dpr, maxW / width, maxH / height);
    const w = Math.max(1, Math.round(width * ratio)), h = Math.max(1, Math.round(height * ratio));
    if (canvas.width === w && canvas.height === h) return;
    canvas.width = w;
    canvas.height = h;
    if (keepFit) autoFrame = true;
    notify = true;
  }

  function frame() {
    const bounds = shownBounds ?? (validBounds(scene?.bounds) ? scene.bounds : null);
    aim = bounds ? mul(add(bounds.min, bounds.max), 0.5) : [0, 0, 0];
    radius = bounds ? Math.max(0.01, length(sub(bounds.max, bounds.min)) / 2) : 26;
    const available = Math.min(1, canvas.width / canvas.height);
    const correction = Math.atan(Math.tan(FOV / 2) * available);
    distance = Math.max(MIN_DISTANCE, 1.15 * radius / Math.sin(correction));
    orthoHalfHeight = 1.15 * radius / available;
    groundZ = bounds?.min?.[2] ?? 0;
    if (settings.camera === 'free') freeEye = null;
    autoFrame = false;
  }

  function currentCamera() {
    const firstPerson = settings.camera === 'firstPerson' && !!scene;
    if (firstPerson && freeEye === null) {
      if (autoFrame) { preparePose(); frame(); }
      const initial = resolveStudioFirstPerson({
        modelEye: scene.eyePosition ?? scene.eye, filename: sceneFilename,
        source: settings.firstPersonSource, bounds: shownBounds ?? scene.bounds, aim, radius, yaw, pitch, distance,
      });
      freeEye = initial.eye;
      yaw = initial.yaw;
      pitch = initial.pitch;
    }
    return makeCamera({
      aim, eyeOverride: settings.camera === 'orbit' || !scene ? null : freeEye, yaw, pitch, distance,
      aspect: canvas.width / canvas.height, radius,
      projection: firstPerson ? 'perspective' : settings.projection,
      fov: FOV, orthoHalfHeight,
    });
  }

  function meshUniforms({ clip, texture = null, color = [1, 1, 1, 1], light = false,
    masked = false, chrome = false, repeat = false, checker = false }) {
    const m = programs.mesh;
    gl.useProgram(m.program);
    gl.uniformMatrix4fv(m.uni.clip, false, clip);
    gl.uniform2f(m.uni.textureSize, texture?.width ?? 1, texture?.height ?? 1);
    gl.uniform4fv(m.uni.color, color);
    gl.uniform3fv(m.uni.cameraRight, camera?.right ?? [1, 0, 0]);
    gl.uniform3fv(m.uni.cameraUp, camera?.up ?? [0, 0, 1]);
    gl.uniform1f(m.uni.useTexture, texture ? 1 : 0);
    gl.uniform1f(m.uni.lighting, light ? 1 : 0);
    gl.uniform1f(m.uni.mask, masked ? 1 : 0);
    gl.uniform1f(m.uni.chrome, chrome ? 1 : 0);
    gl.uniform1f(m.uni.repeat, repeat ? 1 : 0);
    gl.uniform1f(m.uni.checker, checker ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture?.glTexture ?? blankTexture);
    gl.uniform1i(m.uni.texture, 0);
    return m.attr;
  }

  function drawTriangles(batch, index, info, preparedTexture = undefined) {
    const mode = settings.mode;
    const textured = mode === 'textured';
    const texture = textured ? (preparedTexture === undefined ? textureImage(index) : preparedTexture) : null;
    const masked = !!texture && !!(info?.flags & STUDIO_MASKED);
    const fullbright = !!texture && !!(info?.flags & STUDIO_FULLBRIGHT);
    const flat = mode === 'flat' || (mode === 'solid' && settings.solidShading === 'flat')
      || (textured && !!(info?.flags & STUDIO_FLATSHADE));
    const chrome = !!texture && !!(info?.flags & STUDIO_CHROME);
    const attr = meshUniforms({
      clip: camera.matrix, texture, masked, chrome, light: !fullbright, repeat: true,
      color: texture ? [1, 1, 1, 1] : textured ? [0.8, 0.64, 0.38, 1] : [0.71, 0.78, 0.84, 1],
    });
    bindAttribute(gl, attr.position, batch.vertexBuffer, 3);
    bindAttribute(gl, attr.normal, flat ? getFlatBuffer(batch) : batch.normalBuffer, 3);
    bindAttribute(gl, attr.uv, batch.uvBuffer, 2);
    gl.drawArrays(gl.TRIANGLES, 0, batch.count);
  }

  function drawModel(clean = false) {
    if (settings.mode === 'wireframe') {
      for (const batch of batches) wireBatch(batch);
      return;
    }
    const overlay = !clean && settings.showWireOverlay;
    if (overlay) {
      // Offset the filled surface, not the lines. The depth test still hides
      // edges behind opaque surfaces, without coincident-depth flicker.
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1, 1);
    }
    try {
      const blended = [];
      for (const batch of batches) {
        const index = batch.prop
          ? (scene?.textures?.length ?? 0) + textureIndex(prop.model, batch.mesh, 0)
          : textureIndex(scene, batch.mesh, settings.skin);
        const info = material(index);
        if (settings.mode === 'textured' && ((info?.flags ?? 0) & (STUDIO_ADDITIVE | STUDIO_ALPHA))) {
          const center = batch.bounds ? mul(add(batch.bounds.min, batch.bounds.max), 0.5) : aim;
          blended.push({ batch, index, info, depth: dot(sub(center, camera.eye), camera.forward) });
        } else {
          drawTriangles(batch, index, info);
        }
      }
      if (blended.length) {
        blended.sort((a, b) => b.depth - a.depth);
        gl.enable(gl.BLEND);
        gl.depthMask(false);
        try {
          for (const { batch, index, info } of blended) {
            const texture = textureImage(index);
            if (texture) {
              if (clean) {
                gl.blendFuncSeparate(gl.SRC_ALPHA,
                  (info.flags & STUDIO_ADDITIVE) ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA,
                  gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
              } else gl.blendFunc(gl.SRC_ALPHA, (info.flags & STUDIO_ADDITIVE) ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
              drawTriangles(batch, index, info, texture);
            } else {
              // An unavailable material cannot supply its transparency or
              // blend equation. Draw it as the same opaque fallback as others.
              gl.disable(gl.BLEND);
              gl.depthMask(true);
              drawTriangles(batch, index, info, null);
              gl.enable(gl.BLEND);
              gl.depthMask(false);
            }
          }
        } finally {
          gl.depthMask(true);
          gl.disable(gl.BLEND);
        }
      }
    } finally {
      if (overlay) gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    if (overlay) for (const batch of batches) wireBatch(batch, [0.3, 0.85, 0.93, 1]);
  }

  function drawLines(lines, color, clip = camera.matrix) {
    if (!lines.length) return;
    const w = programs.line;
    gl.useProgram(w.program);
    gl.uniformMatrix4fv(w.uni.clip, false, clip);
    gl.uniform4fv(w.uni.color, color);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.line);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lines), gl.DYNAMIC_DRAW);
    bindAttribute(gl, w.attr.position, buffers.line, 3);
    gl.drawArrays(gl.LINES, 0, lines.length / 3);
  }

  function drawQuad(clip, positions, color, tex = null, uv = null, checker = false) {
    const attr = meshUniforms({ clip, texture: tex, color, checker });
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.quadPosition);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.DYNAMIC_DRAW);
    bindAttribute(gl, attr.position, buffers.quadPosition, 3);
    disableAttribute(gl, attr.normal, 0, 0, 1);
    if (uv) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers.quadUv);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(uv), gl.DYNAMIC_DRAW);
      bindAttribute(gl, attr.uv, buffers.quadUv, 2);
    } else {
      disableAttribute(gl, attr.uv);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  function drawGrid() {
    if (!settings.showGrid && !settings.showGround) return;
    const base = groundZ - radius * 0.025;
    const step = niceStep(radius / 4);
    const x = step * Math.round(aim[0] / step);
    const y = step * Math.round(aim[1] / step);
    const ticks = Math.min(24, Math.max(6, Math.ceil(radius * 1.65 / step)));
    const half = ticks * step;
    if (settings.showGround) {
      drawQuad(camera.matrix, [
        x - half, y - half, base, x + half, y - half, base, x - half, y + half, base,
        x - half, y + half, base, x + half, y - half, base, x + half, y + half, base,
      ], [0.075, 0.108, 0.155, 1]);
    }
    if (settings.showGrid) {
      const z = base + radius * 0.0007;
      const minor = [], major = [];
      for (let i = -ticks; i <= ticks; i++) {
        const line = i % 5 === 0 ? major : minor;
        const a = i * step;
        line.push(x + a, y - half, z, x + a, y + half, z, x - half, y + a, z, x + half, y + a, z);
      }
      drawLines(minor, [0.15, 0.23, 0.32, 1]);
      drawLines(major, [0.23, 0.33, 0.43, 1]);
    }
  }

  function drawOverlays() {
    gl.disable(gl.DEPTH_TEST);
    if (settings.showAxes) {
      const l = radius * 0.4;
      drawLines([0, 0, 0, l, 0, 0], [1, 0.42, 0.43, 1]);
      drawLines([0, 0, 0, 0, l, 0], [0.49, 0.89, 0.56, 1]);
      drawLines([0, 0, 0, 0, 0, l], [0.38, 0.70, 1, 1]);
    }
    if (settings.showBounds) {
      const bounds = validBounds(scene?.bounds) ? scene.bounds : shownBounds;
      if (bounds) {
        const lines = [];
        outlineBox(lines, bounds.min, bounds.max);
        drawLines(lines, [0.45, 0.90, 0.57, 1]);
      }
    }
    if (settings.showHull && validBounds(scene?.hull)) {
      const lines = [];
      outlineBox(lines, scene.hull.min, scene.hull.max);
      drawLines(lines, [0.98, 0.84, 0.33, 1]);
    }
    if (settings.showBones && pose) {
      const lines = [], joints = [];
      for (const [i, bone] of (scene?.bones ?? []).entries()) {
        const p = applyBone(pose, i, 0, 0, 0);
        crossMarker(joints, p, radius * 0.014);
        if (bone.parent >= 0) lines.push(...p, ...applyBone(pose, bone.parent, 0, 0, 0));
      }
      drawLines(lines, [0.30, 0.86, 0.99, 1]);
      drawLines(joints, [0.72, 0.93, 1, 1]);
    }
    if (settings.showHitboxes) {
      const lines = [];
      for (const box of scene?.hitboxes ?? []) {
        if (validBounds(box)) outlineBox(lines, box.min, box.max, pose, box.bone);
      }
      drawLines(lines, [1, 0.56, 0.41, 1]);
    }
    if (highlightedHitbox) {
      const current = highlightedHitbox.draft ?? scene?.hitboxes?.[highlightedHitbox.index];
      if (validBounds(current)) {
        const lines=[];
        outlineBox(lines,current.min,current.max,pose,current.bone);
        drawLines(lines,[1,.91,.2,1]);
      }
    }
    if (settings.showAttachments) {
      const lines = [];
      for (const a of scene?.attachments ?? []) {
        const p = applyBone(pose, a.bone, ...asVec3(a.origin));
        crossMarker(lines, p, radius * 0.035);
        for (const v of a.vectors ?? []) {
          const axis = normalize(applyBone(pose, a.bone, ...asVec3(v), true));
          lines.push(...p, ...add(p, mul(axis, radius * 0.12)));
        }
      }
      drawLines(lines, [0.80, 0.59, 1, 1]);
    }
    if (settings.showAttachments && prop?.frame) {
      const m = prop.frame, p = [m[12],m[13],m[14]];
      for (const [i,color] of [[1,0.28,0.28,1],[0.36,0.94,0.48,1],[0.38,0.67,1,1]].entries()) {
        const v = [m[i*4],m[i*4+1],m[i*4+2]];
        drawLines([...p,...add(p,mul(v,radius*0.16))],color);
      }
    }
    if (settings.showNormals) {
      const lines = [];
      const stride = 3 * Math.max(1, Math.ceil(vertexCount / 6000));
      const scale = radius * 0.045;
      for (const { positions: p, normals: n } of batches) {
        for (let i = 0; i < p.length; i += stride) {
          lines.push(p[i], p[i + 1], p[i + 2],
            p[i] + scale * n[i], p[i + 1] + scale * n[i + 1], p[i + 2] + scale * n[i + 2]);
        }
      }
      drawLines(lines, [0.96, 0.82, 0.43, 1]);
    }
    if (mark?.length) {
      const lines = [];
      for (const point of mark) crossMarker(lines, point, radius * 0.025);
      if (mark.length === 2) lines.push(...mark[0], ...mark[1]);
      drawLines(lines, [1, 0.92, 0.42, 1]);
    }
    gl.enable(gl.DEPTH_TEST);
  }

  function drawUv(clean = false) {
    const texture = textureImage(settings.texture);
    if (!texture) return;
    const { width, height } = texture;
    const scale = Math.min(0.9 * canvas.width / width, 0.9 * canvas.height / height);
    const x = (scale * width) / canvas.width, y = (scale * height) / canvas.height;
    gl.disable(gl.DEPTH_TEST);
    drawQuad(IDENTITY, [-x, y, 0, -x, -y, 0, x, y, 0, x, y, 0, -x, -y, 0, x, -y, 0],
      [1, 1, 1, 1], texture, [0, 0, 0, height, width, 0, width, 0, 0, height, width, height], true);
    if (!clean && settings.showUv) {
      const lines = [];
      // Clip repeated coordinates to the texture preview, not to the canvas.
      for (const batch of batches) {
        if (batch.prop || textureIndex(scene, batch.mesh, settings.skin) !== settings.texture) continue;
        const uv = batch.mesh.uvs;
        for (let i = 0; i < uv.length && lines.length < 1_800_000; i += 6) {
          const a = [(uv[i] / width * 2 - 1) * x, (1 - uv[i + 1] / height * 2) * y, 0];
          const b = [(uv[i + 2] / width * 2 - 1) * x, (1 - uv[i + 3] / height * 2) * y, 0];
          const c = [(uv[i + 4] / width * 2 - 1) * x, (1 - uv[i + 5] / height * 2) * y, 0];
          lines.push(...a, ...b, ...b, ...c, ...c, ...a);
        }
      }
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(Math.floor((1 - x) * canvas.width / 2), Math.floor((1 - y) * canvas.height / 2),
        Math.ceil(x * canvas.width), Math.ceil(y * canvas.height));
      drawLines(lines, [0.35, 0.90, 0.98, 1], IDENTITY);
      gl.disable(gl.SCISSOR_TEST);
    }
    gl.enable(gl.DEPTH_TEST);
  }

  function draw({ clean = false, background = settings.background } = {}) {
    if (lost || destroyed || failed) return false;
    resize();
    preparePose();
    if (autoFrame) frame();
    camera = currentCamera();
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(...background);
    gl.clearDepth(1);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    if (settings.mode === 'uv') {
      drawUv(clean);
    } else {
      if (!clean) drawGrid();
      drawModel(clean);
      if (!clean) drawOverlays();
    }
    if (!clean && options.onHitboxHandles) {
      const current = settings.mode !== 'uv' && highlightedHitbox
        ? highlightedHitbox.draft ?? scene?.hitboxes?.[highlightedHitbox.index] : null;
      const handles = validBounds(current)
        ? projectHitboxHandles(current, pose, camera, canvas.clientWidth, canvas.clientHeight, highlightedHitbox.index) : [];
      if (handles.length || hadHitboxHandles) options.onHitboxHandles(handles);
      hadHitboxHandles = Boolean(handles.length);
    }
    if (!clean && notify) {
      notify = false;
      options.onChange?.(getStats());
    }
    return true;
  }

  function render() {
    try {
      return draw();
    } catch (error) {
      failed = true;
      options.onError?.(error);
      if (!options.onError) throw error;
      return false;
    }
  }

  function invalidate(changed = false) {
    if (changed) notify = true;
    if (!raf && !lost && !destroyed && !failed) raf = view.requestAnimationFrame(() => { raf = 0; render(); });
  }

  function getStats() {
    return {
      triangles: vertexCount / 3,
      vertices: vertexCount,
      meshes: meshCount,
      textures: scene?.textures?.length ?? 0,
      width: canvas.width,
      height: canvas.height,
      bounds: cloneBounds(shownBounds),
      warnings: Array.from(warnings),
      contextLost: lost,
    };
  }

  function setScene(model, initialPose = null, { preserveCamera = false, filename = '' } = {}) {
    prop = null;
    if (scene !== model) highlightedHitbox = null;
    scene = model ?? null;
    sceneFilename = filename;
    pose = validPose(initialPose);
    clearBatches();
    invalidateTextures();
    overrides.clear();
    warnings.clear();
    mark = null;
    if (!preserveCamera) {
      settings = { ...settings, bodygroups: [], skin: 0, texture: 0 };
      freeEye = null;
      keepFit = true;
      autoFrame = true;
    }
    batchDirty = true;
    poseDirty = true;
    invalidate(true);
  }

  function setProp(next = null) {
    if (next && (!scene || !pose || !next.model || typeof next.mount?.update !== 'function')) {
      throw new TypeError('Load and pose the host model before mounting a prop.');
    }
    if (next) next.mount.update(scene, pose, next.anchor);
    prop = next ? { ...next } : null;
    clearTextureCache();
    batchDirty = true;
    poseDirty = true;
    invalidate(true);
  }

  function validPose(matrices) {
    if (matrices == null) return null;
    if (!(matrices instanceof Float32Array) || matrices.length % 16
      || matrices.length < 16 * (scene?.bones?.length ?? 0)) {
      throw new TypeError('Expected column-major studio bone matrices in a Float32Array.');
    }
    return matrices;
  }

  function setPose(matrices) {
    // The parser may update a reusable typed array in-place.
    pose = validPose(matrices);
    if (!pose && prop) setProp();
    poseDirty = true;
    invalidate();
  }

  function setSettings(patch = {}) {
    const next = { ...settings };
    if (MODEL_MODES.has(patch.mode)) next.mode = patch.mode;
    if (patch.solidShading === 'smooth' || patch.solidShading === 'flat') next.solidShading = patch.solidShading;
    if (CAMERA_MODES.has(patch.camera)) next.camera = patch.camera;
    if (STUDIO_CAMERA_SOURCES.includes(patch.firstPersonSource)) next.firstPersonSource = patch.firstPersonSource;
    if (patch.projection === 'perspective' || patch.projection === 'orthographic') next.projection = patch.projection;
    if (patch.filter === 'linear' || patch.filter === 'nearest') next.filter = patch.filter;
    if (patch.background != null) next.background = sanitizeBackground(patch.background);
    if (patch.skin != null) next.skin = Math.max(0, asInteger(patch.skin));
    if (patch.texture != null) next.texture = Math.max(0, asInteger(patch.texture));
    if (patch.bodygroups && typeof patch.bodygroups[Symbol.iterator] === 'function') {
      next.bodygroups = Array.from(patch.bodygroups, (n) => Math.max(0, asInteger(n)));
    }
    for (const key of ['showGrid', 'showAxes', 'showBones', 'showHitboxes',
      'showAttachments', 'showBounds', 'showHull', 'showNormals', 'showUv', 'showGround', 'showWireOverlay']) {
      if (typeof patch[key] === 'boolean') next[key] = patch[key];
    }
    for (const key of ['topColor', 'bottomColor']) {
      if (patch[key] === null) next[key] = null;
      else if (Number.isFinite(patch[key])) next[key] = clamp(Math.round(patch[key]), 0, 255);
    }
    const invalidateTex = next.filter !== settings.filter || next.topColor !== settings.topColor
      || next.bottomColor !== settings.bottomColor;
    if (next.bodygroups.length !== settings.bodygroups.length
      || next.bodygroups.some((n, i) => n !== settings.bodygroups[i])) batchDirty = true;
    if (next.camera !== settings.camera) {
      freeEye = next.camera === 'free' ? Array.from(currentCamera().eye) : null;
      keepFit = next.camera === 'orbit';
    }
    if (next.camera === 'firstPerson' && next.firstPersonSource !== settings.firstPersonSource) freeEye = null;
    if (next.projection !== settings.projection && settings.camera === 'orbit' && keepFit) autoFrame = true;
    settings = next;
    if (invalidateTex) invalidateTextures();
    invalidate(true);
  }

  function resetCamera() {
    yaw = DEFAULT_YAW;
    pitch = DEFAULT_PITCH;
    freeEye = null;
    keepFit = true;
    autoFrame = true;
    invalidate(true);
  }

  function setCameraPreset(preset, projection = undefined) {
    const angles = Object.hasOwn(CAMERA_PRESETS, preset) ? CAMERA_PRESETS[preset] : null;
    if (!angles) return false;
    [yaw, pitch] = angles;
    if (projection === 'perspective' || projection === 'orthographic') setSettings({ projection });
    invalidate(true);
    return true;
  }

  function zoomBy(factor) {
    if (!Number.isFinite(factor) || factor <= 0) return;
    if (settings.camera !== 'orbit') {
      const cam = currentCamera();
      const direction = clamp(1 - factor, -2, 2);
      freeEye = add(cam.eye, mul(cam.forward, radius * direction));
    } else {
      distance = clamp(distance * factor, Math.max(MIN_DISTANCE, radius / 100), radius * 1e4);
      orthoHalfHeight = clamp(orthoHalfHeight * factor, Math.max(MIN_DISTANCE, radius / 100), radius * 1e4);
    }
    keepFit = false;
    invalidate(true);
  }

  function orbitBy(x, y) {
    pitch = clamp(pitch + y * 0.008, -Math.PI / 2, Math.PI / 2);
    yaw = (yaw - x * 0.008) % (Math.PI * 2);
    invalidate(true);
  }

  function panBy(x, y) {
    const h = Math.max(1, canvas.getBoundingClientRect().height);
    const cam = currentCamera();
    const half = cam.ortho ? orthoHalfHeight : Math.tan(FOV / 2) * distance;
    const units = 2 * half / h;
    const offset = add(mul(cam.right, -x * units), mul(cam.up, y * units));
    if (settings.camera === 'orbit') aim = add(aim, offset);
    else freeEye = add(cam.eye, offset);
    keepFit = false;
    invalidate(true);
  }

  function setHitboxPreview(index, draft = null) {
    if (!Number.isInteger(index) || !scene?.hitboxes?.[index]) highlightedHitbox=null;
    else {
      const valid = draft?.index === index && validBounds(draft)
        && Number.isInteger(draft.bone) && draft.bone>=0 && draft.bone<(scene?.bones?.length ?? 0);
      highlightedHitbox={index,draft:valid?{ bone:draft.bone,min:asVec3(draft.min),max:asVec3(draft.max) }:null};
    }
    invalidate(true);
  }

  function setMeasurement(points) {
    mark = Array.isArray(points) ? points.slice(0, 2).filter(vec3).map((point) => asVec3(point)) : null;
    invalidate(true);
  }

  function visibleSurface(batch, triangle, weights, index) {
    const source = material(index);
    if (!source || !(source.flags & STUDIO_MASKED) || (source.flags & STUDIO_CHROME)) return true;
    if (!(source.width > 0) || !(source.height > 0)) return true;
    const wrap = (v, size) => ((v % size) + size) % size;
    const uv = batch.mesh.uvs, at = triangle * 6;
    const sample = (axis) => weights[0] * uv[at + axis]
      + weights[1] * uv[at + 2 + axis] + weights[2] * uv[at + 4 + axis];
    const x = Math.floor(wrap(sample(0), source.width)), y = Math.floor(wrap(sample(1), source.height));
    const i = y * source.width + x;
    return source.rgba ? source.rgba[i * 4 + 3] >= 128 : source.pixels?.[i] !== 255;
  }

  function pickAt(clientX, clientY, opts = {}) {
    if (lost || destroyed || failed || !scene || settings.mode === 'uv') return null;
    if (batchDirty || poseDirty || !camera) {
      if (!render()) return null;
    }
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const x = (clientX - rect.x) * 2 / rect.width - 1;
    const y = 1 - (clientY - rect.y) * 2 / rect.height;
    if (Math.abs(x) > 1 || Math.abs(y) > 1) return null;
    const pickCamera = currentCamera();
    const ray = pixelRay(pickCamera, x, y);
    const depthScale = dot(ray.direction, pickCamera.forward);
    let best = null;
    for (const batch of batches) {
      if (batch.prop || !hitAabb(ray, batch.bounds, best?.distance)) continue;
      const index = textureIndex(scene, batch.mesh, settings.skin);
      for (let i = 0; i < batch.positions.length; i += 9) {
        const hit = hitTriangle(ray, batch.positions, i);
        if (!hit || hit.distance >= (best?.distance ?? Infinity)) continue;
        const depth = hit.distance * depthScale;
        if (depth <= pickCamera.near || depth > pickCamera.far) continue;
        const triangle = i / 9;
        if (settings.mode === 'textured' && !visibleSurface(batch, triangle, hit.barycentric, index)) continue;
        best = { ...hit, batch, triangle, index };
      }
    }
    if (!best) return null;
    const { barycentric, distance: t, batch, triangle, index } = best;
    const surfacePoint = add(ray.origin, mul(ray.direction, t));
    let point = surfacePoint;
    if (opts.snap === 'vertex' || opts.vertex === true) {
      const i = triangle * 9 + barycentric.indexOf(Math.max(...barycentric)) * 3;
      point = [batch.positions[i], batch.positions[i + 1], batch.positions[i + 2]];
    }
    return {
      point, surfacePoint, distance: t, barycentric, triangle, texture: index,
      bodyPart: batch.part, bodyModel: batch.variant, mesh: batch.meshIndex,
    };
  }

  function setTextureOverride(index, rgba, override = {}) {
    if (!Number.isSafeInteger(index) || !scene?.textures?.[index]) return false;
    if (rgba === null) {
      overrides.delete(index);
    } else {
      const source = scene.textures[index];
      const width = override.width ?? source.width, height = override.height ?? source.height;
      if (!(rgba instanceof Uint8Array) || !Number.isSafeInteger(width) || !Number.isSafeInteger(height)
        || width < 1 || height < 1 || rgba.length !== 4 * width * height || rgba.length > 32 * 1024 * 1024) {
        throw new TypeError('Expected a bounded RGBA buffer matching the replacement texture dimensions.');
      }
      overrides.set(index, { width, height, rgba, flags: override.flags ?? source.flags });
    }
    invalidateTextures();
    return true;
  }

  function capture(type = 'image/png', quality = undefined) {
    return new Promise((resolve, reject) => {
      if (!render()) { reject(new Error('The viewport is not available.')); return; }
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Could not export the viewport image.'));
      }, type, quality);
    });
  }

  // Snapshot synchronously, before the next browser composite discards WebGL's
  // drawing buffer. The visible canvas never displays the clean pass.
  function cleanSnapshot({ background = settings.background, pose: framePose, maxSide = 4096 } = {}) {
    if (!scene || lost || destroyed || failed) throw new Error('The model viewport is not available.');
    const savedPose = pose;
    const surface = canvas.ownerDocument.createElement('canvas');
    const context = surface.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Canvas image export is unavailable.');
    try {
      // Establish framing from the visible pose before the optional pose swap.
      resize();
      preparePose();
      if (autoFrame) frame();
      if (framePose !== undefined) {
        pose = validPose(framePose);
        poseDirty = true;
      }
      if (!draw({ clean: true, background: sanitizeBackground(background) })) {
        throw new Error('Could not render a clean model preview.');
      }
      const limit = Number.isFinite(maxSide) ? Math.min(4096, Math.max(1, Math.floor(maxSide))) : 4096;
      const scale = Math.min(1, limit / Math.max(canvas.width, canvas.height));
      surface.width = Math.max(1, Math.round(canvas.width * scale));
      surface.height = Math.max(1, Math.round(canvas.height * scale));
      context.drawImage(canvas, 0, 0, surface.width, surface.height);
      return { surface, context };
    } finally {
      if (framePose !== undefined) {
        pose = savedPose;
        poseDirty = true;
      }
      render();
    }
  }

  async function captureClean(options = {}) {
    const { surface } = cleanSnapshot(options);
    return new Promise((resolve, reject) => {
      surface.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Could not encode the preview PNG.')), 'image/png');
    });
  }

  function captureCleanFrame(options = {}) {
    const { surface, context } = cleanSnapshot(options);
    return context.getImageData(0, 0, surface.width, surface.height);
  }

  function onPointerDown(event) {
    if (event.button < 0 || event.button > 2 || (settings.mode === 'uv' && !(scene && options.onContextMenu && event.button === 2))) return;
    canvas.focus({ preventScroll: true });
    try { canvas.setPointerCapture(event.pointerId); } catch { /* synthetic/unavailable capture */ }
    if (pointers.size) for (const pointer of pointers.values()) pointer.moved = true;
    pointers.set(event.pointerId, {
      x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY,
      moved: pointers.size > 0, button: event.button, pan: event.shiftKey || event.button !== 0,
    });
  }

  function onPointerMove(event) {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const x = event.clientX, y = event.clientY;
    let dx = x - previous.x, dy = y - previous.y;
    const wasMoved = previous.moved;
    if (Math.hypot(x - previous.startX, y - previous.startY) > 4) previous.moved = true;
    if (previous.button === 2) {
      if (!previous.moved) return;
      if (!wasMoved) { dx = x - previous.startX; dy = y - previous.startY; }
    }
    if (settings.mode !== 'uv') {
      if (pointers.size > 1) {
        const second = [...pointers.entries()].find(([id]) => id !== event.pointerId)?.[1];
        if (second) {
          const oldDistance = Math.hypot(previous.x - second.x, previous.y - second.y);
          const newDistance = Math.hypot(x - second.x, y - second.y);
          if (oldDistance > 4 && newDistance > 4) zoomBy(clamp(oldDistance / newDistance, 0.5, 2));
          panBy(dx / 2, dy / 2);
        }
      } else if (previous.pan || event.shiftKey) {
        panBy(dx, dy);
      } else if (previous.moved) {
        orbitBy(dx, dy);
      }
    }
    previous.x = x;
    previous.y = y;
  }

  function onPointerUp(event) {
    const previous = pointers.get(event.pointerId);
    pointers.delete(event.pointerId);
    if (event.type !== 'pointerup' || !previous || previous.moved
      || Math.hypot(event.clientX - previous.startX, event.clientY - previous.startY) > 4) return;
    if (previous.button === 0) options.onPick?.(pickAt(event.clientX, event.clientY), event);
    if (previous.button === 2 && scene) options.onContextMenu?.({ x: event.clientX, y: event.clientY });
  }

  function onWheel(event) {
    if (settings.mode === 'uv' || !scene) return;
    event.preventDefault();
    const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 640 : 1;
    zoomBy(Math.exp(clamp(event.deltaY * scale * 0.0016, -1.5, 1.5)));
  }

  function onKeydown(event) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const key = event.key.toLowerCase();
    if (scene && options.onContextMenu && (key === 'contextmenu' || (key === 'f10' && event.shiftKey))) {
      event.preventDefault();
      if (!event.repeat) {
        const rect = canvas.getBoundingClientRect();
        options.onContextMenu({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
      }
      return;
    }
    if (settings.mode === 'uv') return;
    const speed = event.shiftKey ? 30 : 14;
    if (key === 'arrowup') orbitBy(0, speed);
    else if (key === 'arrowdown') orbitBy(0, -speed);
    else if (key === 'arrowleft') orbitBy(speed, 0);
    else if (key === 'arrowright') orbitBy(-speed, 0);
    else if (key === '+' || key === '=') zoomBy(0.82);
    else if (key === '-' || key === '_') zoomBy(1.22);
    else if (key === 'home' || key === 'r') resetCamera();
    else if (settings.camera !== 'orbit' && /^[wasd]$/.test(key)) {
      const cam = currentCamera();
      const direction = key === 'w' || key === 's' ? cam.forward : cam.right;
      freeEye = add(cam.eye, mul(direction, (key === 'w' || key === 'd' ? 1 : -1) * radius * 0.06));
      invalidate(true);
    } else return;
    event.preventDefault();
  }

  function onContextLost(event) {
    options.onHitboxHandles?.([]);
    hadHitboxHandles = false;
    event.preventDefault();
    lost = true;
    if (raf) view.cancelAnimationFrame(raf);
    raf = 0;
    options.onChange?.(getStats());
  }

  function onContextRestored() {
    lost = false;
    failed = false;
    textures = new Map();
    textureBytes = 0;
    batches = [];
    batchDirty = true;
    poseDirty = true;
    try {
      initialize();
      invalidate(true);
    } catch (error) {
      failed = true;
      options.onError?.(error);
    }
  }

  const handlers = {
    pointerdown: onPointerDown,
    pointermove: onPointerMove,
    pointerup: onPointerUp,
    pointercancel: onPointerUp,
    lostpointercapture: onPointerUp,
    wheel: onWheel,
    keydown: onKeydown,
    contextmenu: (event) => { if (scene && (options.onContextMenu || settings.mode !== 'uv')) event.preventDefault(); },
    webglcontextlost: onContextLost,
    webglcontextrestored: onContextRestored,
  };
  initialize();
  if (previousTabIndex === null) canvas.setAttribute('tabindex', '0');
  canvas.style.touchAction = 'none';
  for (const [event, handler] of Object.entries(handlers)) {
    canvas.addEventListener(event, handler, event === 'wheel' ? { passive: false } : undefined);
  }
  const onResize = () => invalidate(true);
  const resizeObserver = view.ResizeObserver ? new view.ResizeObserver(onResize) : null;
  resizeObserver?.observe(canvas);
  view.addEventListener('resize', onResize);
  invalidate(true);

  function dispose() {
    if (destroyed) return;
    destroyed = true;
    if (raf) view.cancelAnimationFrame(raf);
    raf = 0;
    resizeObserver?.disconnect();
    view.removeEventListener('resize', onResize);
    for (const [event, handler] of Object.entries(handlers)) canvas.removeEventListener(event, handler);
    canvas.style.touchAction = previousTouchAction;
    if (previousTabIndex === null) canvas.removeAttribute('tabindex');
    pointers.clear();
    overrides.clear();
    freeGl();
    batches = [];
    textures.clear();
    scene = null;
    pose = null;
    prop = null;
  }

  return {
    setScene, setPose, setProp, setSettings, setCameraPreset, resetCamera, setMeasurement, setHitboxPreview,
    setTextureOverride, zoomBy, pickAt, render, capture, captureClean, captureCleanFrame, getStats, dispose,
  };
}

