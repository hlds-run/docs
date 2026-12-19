/**
 * Original GoldSrc Studio v10 to SMD v1 export. No compiler, file I/O, network,
 * source assets or guessed physical scale. Reference:
 * https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/utils/studiomdl/studiomdl.c#L1719-L2056
 * https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/utils/common/mathlib.c#L149-L177
 */
import { sampleStudioPose } from './studio-model.mjs';

export const STUDIO_SMD_LIMITS = Object.freeze({
  frames: 8192, poseRows: 250_000, triangles: 140_000, textBytes: 32 * 1024 * 1024,
});
const TAU = Math.PI * 2;
const TYPE = 'SMD export: ';
const WINDOW_DEVICE = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;
const sanitize = (text) => String(text ?? '').replace(/[^\x20-\x7e]/g, '_');

function check(ok, message) {
  if (!ok) throw new RangeError(TYPE + message);
}

function int(value, lo, hi, label) {
  check(Number.isSafeInteger(value) && value >= lo && value <= hi,
    label + ' must be an integer from ' + lo + ' to ' + hi + '.');
  return value;
}

function number(value, label) {
  check(Number.isFinite(value) && Number.isFinite(Math.fround(value)), label + ' is not finite.');
  return value;
}

function unit(value, label) {
  check(Number.isFinite(value) && value >= 0 && value <= 1, label + ' must be from 0 to 1.');
  return value;
}

// Twelve significant decimal digits are comfortably above the source's
// float32 precision. Emit ordinary decimal tokens for older SMD importers.
function decimal(value) {
  number(value, 'Coordinate');
  if (value === 0) return '0';
  const sign = value < 0 ? '-' : '';
  const token = Math.abs(value).toPrecision(12);
  const [mantissa, power] = token.split('e');
  if (power === undefined) return sign + trimDecimals(mantissa);
  const [whole, fraction = ''] = mantissa.split('.');
  const digits = whole + fraction;
  const point = whole.length + Number(power);
  if (point <= 0) return sign + trimDecimals('0.' + '0'.repeat(-point) + digits);
  if (point >= digits.length) return sign + digits + '0'.repeat(point - digits.length);
  return sign + trimDecimals(digits.slice(0, point) + '.' + digits.slice(point));
}

function trimDecimals(token) {
  return token.includes('.') ? token.replace(/0+$/, '').replace(/\.$/, '') : token;
}

function writer() {
  const chunks = [];
  let lines = [];
  let size = 0;
  return {
    add(line) {
      size += line.length + 1;
      check(size <= STUDIO_SMD_LIMITS.textBytes, 'output exceeds 32 MiB; choose fewer bones, frames or body parts.');
      lines.push(line);
      if (lines.length === 1024) {
        chunks.push(lines.join('\n') + '\n');
        lines = [];
      }
    },
    finish() { return chunks.join('') + (lines.length ? lines.join('\n') + '\n' : ''); },
  };
}

function fileStem(source, fallback) {
  const last = String(source ?? '').split(/[\\/]/).at(-1).replace(/\.[A-Za-z0-9]{1,6}$/, '');
  let stem = sanitize(last).replace(/[^A-Za-z0-9_. -]/g, '_').replace(/^[. -]+|[. -]+$/g, '');
  if (!stem) stem = fallback;
  if (WINDOW_DEVICE.test(stem)) stem = '_' + stem;
  return stem.slice(0, 52).replace(/[. -]+$/g, '');
}

function uniqueName(preferred, used, limit) {
  const stem = preferred.slice(0, limit).trimEnd();
  let label = stem;
  let collision = 1;
  while (used.has(label.toLowerCase())) {
    const suffix = '_' + (++collision);
    label = stem.slice(0, limit - suffix.length).trimEnd() + suffix;
  }
  used.add(label.toLowerCase());
  return label;
}

function checkModel(model) {
  check(model?.version === 10 && Array.isArray(model.bones) && Array.isArray(model.sequences)
    && Array.isArray(model.bodyParts) && Array.isArray(model.textures)
    && Array.isArray(model.skinFamilies), 'expected a parsed Studio MDL v10.');
  int(model.bones.length, 1, 256, 'Bone count');
}

/** Preserve original node IDs when possible; order parents first for StudioMDL. */
function nodeLayout(model) {
  checkModel(model);
  const { bones } = model;
  const state = new Uint8Array(bones.length);
  const order = [];
  function visit(i) {
    if (state[i] === 2) return;
    check(state[i] !== 1, 'bone hierarchy is cyclic.');
    state[i] = 1;
    const parent = int(bones[i]?.parent, -1, bones.length - 1, 'Parent bone');
    if (parent >= 0) visit(parent);
    state[i] = 2;
    order.push(i);
  }
  for (let i = 0; i < bones.length; i++) visit(i);
  const used = new Set();
  const names = bones.map((bone, i) => uniqueName(
    sanitize(bone.name).replace(/["\\]/g, '_').trim() || 'bone_' + i, used, 31,
  ));
  const ids = new Uint16Array(bones.length);
  order.forEach((source, id) => { ids[source] = id; });
  return { order, ids, names };
}

function addNodes(out, model, nodes) {
  out.add('version 1');
  out.add('nodes');
  nodes.order.forEach((source, id) => {
    const parent = model.bones[source].parent;
    out.add(id + ' "' + nodes.names[source] + '" ' + (parent < 0 ? -1 : nodes.ids[parent]));
  });
  out.add('end');
}

function poseOptions(model, options, sequence, frame) {
  int(sequence, -1, model.sequences.length - 1, 'Sequence index');
  const selection = sequence >= 0 ? model.sequences[sequence] : null;
  if (selection) check(selection.available, 'selected sequence requires a missing animation group.');
  const sampleFrame = frame ?? 0;
  const frameCount = selection ? int(selection.frames, 1, 262144, 'Sequence frame count') : 1;
  check(Number.isFinite(sampleFrame) && sampleFrame >= 0 && sampleFrame < frameCount
    && sampleFrame <= frameCount - 1, 'pose frame is outside the selected sequence.');
  const blend = options.blend ?? [0, 0];
  check(blend.length === 2, 'blend requires two normalized axes.');
  const controllers = options.controllers ?? [];
  check((Array.isArray(controllers) || ArrayBuffer.isView(controllers)) && controllers.length <= 256,
    'expected a list of normalized controller values.');
  const supportedBlends = selection ? int(selection.blends, 1, 256, 'Sequence blend count') : 1;
  return {
    sequence, frame: sampleFrame,
    blend: [unit(blend[0], 'Blend X'), unit(blend[1], 'Blend Y')],
    blendIndex: options.blendIndex === undefined ? undefined
      : int(options.blendIndex, 0, supportedBlends - 1, 'Blend index'),
    controllers: Array.from(controllers, (v, i) => v === undefined ? undefined : unit(v, 'Controller ' + i)),
    mouth: options.mouth === undefined ? undefined : unit(options.mouth, 'Mouth'),
  };
}

const vec = (m, at) => [m[at], m[at + 1], m[at + 2]];
const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const cross = (a, b) => [
  a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0],
];
const scale = (v, n) => v.map((x) => x * n);
const minus = (a, b) => a.map((v, i) => v - b[i]);
function normalized(v) {
  const len = Math.hypot(...v);
  check(Number.isFinite(len) && len > 0.00001, 'pose contains a degenerate rotation.');
  return v.map((n) => n / len);
}

function localMatrix(m, source, parent) {
  const at = source * 16;
  const columns = [vec(m, at), vec(m, at + 4), vec(m, at + 8)];
  const position = vec(m, at + 12);
  if (parent < 0) return { columns, position };
  const pa = parent * 16;
  const A = vec(m, pa), B = vec(m, pa + 4), C = vec(m, pa + 8);
  const p = vec(m, pa + 12);
  // Invert the actual parent matrix, not a theoretically exact transpose:
  // deep transform chains have already been rounded to float32 by the sampler.
  const row = [cross(B, C), cross(C, A), cross(A, B)];
  const determinant = dot(A, row[0]);
  check(Number.isFinite(determinant) && determinant > 0.99 && determinant < 1.01,
    'pose contains a non-rigid parent transform.');
  const undoParent = (v) => row.map((r) => dot(r, v) / determinant);
  return { columns: columns.map(undoParent), position: undoParent(minus(position, p)) };
}

function near(value, other) {
  return value + TAU * Math.round((other - value) / TAU);
}

function eulerXYZ(columns, last) {
  const [a, b, c] = columns;
  // Remove tiny floating-point drift before extracting proper rotations.
  const X = normalized(a), Y = normalized(minus(b, scale(X, dot(X, b))));
  const Z = cross(X, Y), cc = dot(Z, c);
  check(cc > 0.99 && cc < 1.01, 'pose contains a non-rigid or reflected rotation.');
  const cosine = Math.hypot(X[0], X[1]);
  const ry = Math.atan2(-X[2], cosine);
  const singular = cosine < 1e-7;
  let rx, rz;
  if (singular) {
    rz = last?.[2] ?? 0;
    rx = Math.atan2(-Z[1], Y[1]) + (ry > 0 ? rz : -rz);
  } else {
    rx = Math.atan2(Y[2], Z[2]);
    rz = Math.atan2(X[1], X[0]);
  }
  if (!last) return [rx, ry, rz];
  // Equivalent Euler branches can be very far apart around a pitch limit.
  // Choose the branch nearest the preceding frame without changing the pose.
  const closest = (candidate) => candidate.map((n, i) => near(n, last[i]));
  const a1 = closest([rx, ry, rz]), a2 = closest([rx + Math.PI, Math.PI - ry, rz + Math.PI]);
  const cost = (v) => v.reduce((sum, n, i) => sum + (n - last[i]) ** 2, 0);
  return cost(a1) <= cost(a2) ? a1 : a2;
}

function addSkeletonFrame(out, model, nodes, matrices, time, previous = []) {
  check(matrices.length === model.bones.length * 16, 'pose does not cover every bone.');
  out.add('time ' + time);
  for (const source of nodes.order) {
    const local = localMatrix(matrices, source, model.bones[source].parent);
    const angles = eulerXYZ(local.columns, previous[source]);
    previous[source] = angles;
    out.add(nodes.ids[source] + ' ' + [...local.position, ...angles].map(decimal).join(' '));
  }
}

function referenceSelection(model, options) {
  const { bodyParts, textures, skinFamilies } = model;
  const choices = options.bodygroups ?? [];
  check((Array.isArray(choices) || ArrayBuffer.isView(choices)) && choices.length <= bodyParts.length,
    'bodygroups must provide at most one index per body part.');
  const skin = int(options.skin ?? 0, 0, Math.max(0, skinFamilies.length - 1), 'Skin index');
  const mapped = skinFamilies[skin];
  const textureNames = new Set();
  const materialNames = textures.map((tex, i) => uniqueName(fileStem(tex.name, 'texture_' + i), textureNames, 52) + '.bmp');
  const parts = [];
  const materials = new Map();
  let total = 0;
  let normalBoneMismatches = 0;
  for (let b = 0; b < bodyParts.length; b++) {
    const body = bodyParts[b];
    const choice = int(choices[b] ?? 0, 0, Math.max(body.models.length - 1, 0), 'Body group index');
    for (const mesh of body.models[choice]?.meshes ?? []) {
      const triangles = int(mesh.triangles, 0, STUDIO_SMD_LIMITS.triangles, 'Triangle count');
      if (!triangles) continue;
      total += triangles;
      check(total <= STUDIO_SMD_LIMITS.triangles, 'too many triangles; select fewer body parts.');
      const idx = mapped ? mapped[mesh.skinRef] : mesh.skinRef;
      const tex = textures[idx];
      check(!!tex, 'select the model texture companion; triangle material ' + mesh.skinRef + ' is missing.');
      const width = int(tex.width, 1, 8192, 'Texture width');
      const height = int(tex.height, 1, 8192, 'Texture height');
      const count = triangles * 3;
      check(mesh.positions.length === count * 3 && mesh.normals.length === count * 3 && mesh.uvs.length === count * 2
        && mesh.vertexBones.length === count && mesh.normalBones.length === count, 'mesh arrays disagree with triangle count.');
      for (let v = 0; v < count; v++) if (mesh.vertexBones[v] !== mesh.normalBones[v]) normalBoneMismatches++;
      const material = { textureIndex: idx, sourceName: tex.name, name: materialNames[idx], width, height };
      materials.set(idx, material);
      parts.push({ mesh, triangles, material });
    }
  }
  return { parts, materials: [...materials.values()], total, normalBoneMismatches };
}

/** BMP names and original texture indices to go with the selected reference mesh. */
export function studioSmdMaterials(model, options = {}) {
  checkModel(model);
  return referenceSelection(model, options).materials;
}

export function inspectStudioSmdReference(model, options = {}) {
  checkModel(model);
  const { total, materials, normalBoneMismatches } = referenceSelection(model, options);
  return { triangles: total, materials, normalBoneMismatches };
}

function transform(m, bone, x, y, z, point) {
  const i = bone * 16;
  return [0, 1, 2].map((r) => m[i + r] * x + m[i + r + 4] * y + m[i + r + 8] * z + (point ? m[i + r + 12] : 0));
}

/**
 * Write the selected rigid reference mesh in native model/world coordinates.
 * Material names in the SMD match studioSmdMaterials(). Compiled UVs are
 * already quantized, so the source artist's original UV mapping isn't recoverable.
 */
export function exportStudioReferenceSmd(model, options = {}) {
  const nodes = nodeLayout(model);
  const { parts, total } = referenceSelection(model, options);
  check(total > 0, 'selected body groups contain no triangles.');
  const matrices = sampleStudioPose(model, poseOptions(model, options, options.sequence ?? -1, options.frame));
  const out = writer();
  addNodes(out, model, nodes);
  out.add('skeleton');
  addSkeletonFrame(out, model, nodes, matrices, 0);
  out.add('end');
  out.add('triangles');
  for (const { mesh, triangles, material } of parts) {
    // StudioMDL scales the normalized SMD UV by (extent - 1), and flips T
    // when it packs textures. Model positions and winding already use native axes.
    const w = Math.max(1, material.width - 1), h = Math.max(1, material.height - 1);
    for (let t = 0, v = 0; t < triangles; t++) {
      out.add(material.name);
      for (let c = 0; c < 3; c++, v++) {
        const vb = int(mesh.vertexBones[v], 0, model.bones.length - 1, 'Vertex bone');
        const nb = int(mesh.normalBones[v], 0, model.bones.length - 1, 'Normal bone');
        const p = v * 3, u = v * 2;
        const pos = transform(matrices, vb, mesh.positions[p], mesh.positions[p + 1], mesh.positions[p + 2], true);
        const norm = transform(matrices, nb, mesh.normals[p], mesh.normals[p + 1], mesh.normals[p + 2], false);
        const uv = [mesh.uvs[u] / w, 1 - mesh.uvs[u + 1] / h];
        out.add(nodes.ids[vb] + ' ' + [...pos, ...norm, ...uv].map(decimal).join(' '));
      }
    }
  }
  out.add('end');
  return out.finish();
}

/**
 * Export the visible pose at each sampled integer frame (optionally a range).
 * Controller and blend state are baked. Tracks, root-motion metadata, events,
 * sequence linking and original interpolation rules are not SMD fields.
 */
export function exportStudioSequenceSmd(model, sequenceIndex, options = {}) {
  const nodes = nodeLayout(model);
  const index = int(sequenceIndex, 0, model.sequences.length - 1, 'Sequence index');
  const seq = model.sequences[index];
  const frames = int(seq.frames, 1, 262144, 'Sequence frame count');
  const start = int(options.startFrame ?? 0, 0, frames - 1, 'First export frame');
  const end = int(options.endFrame ?? frames - 1, start, frames - 1, 'Last export frame');
  const limit = int(options.maxFrames ?? STUDIO_SMD_LIMITS.frames, 1, STUDIO_SMD_LIMITS.frames, 'Export frame limit');
  const count = end - start + 1;
  check(count <= limit && count * nodes.order.length <= STUDIO_SMD_LIMITS.poseRows,
    'too many pose rows; choose a shorter frame range.');
  const pose = poseOptions(model, options, index, start);
  const out = writer();
  const previous = [];
  addNodes(out, model, nodes);
  out.add('skeleton');
  for (let frame = start; frame <= end; frame++) {
    const sampled = sampleStudioPose(model, { ...pose, frame });
    addSkeletonFrame(out, model, nodes, sampled, frame - start, previous);
  }
  out.add('end');
  return out.finish();
}

/**
 * Starter QC and the names it refers to. Pass only sequence indices for SMDs
 * you actually intend to export in the same folder. This is not a decompiler
 * or a reconstruction of the original QC, and does not run StudioMDL.
 */
export function studioSmdStarterQc(model, options = {}) {
  checkModel(model);
  const stem = fileStem(options.name ?? model.name, 'studio_model');
  const referenceFile = stem + '_reference.smd';
  const modelFile = stem + '.mdl';
  const indices = options.sequenceIndices ?? [];
  check(Array.isArray(indices) && indices.length <= model.sequences.length, 'expected sequence indices for the QC.');
  const names = new Set(), seen = new Set();
  const sequences = [];
  const out = writer();
  out.add('// Starter for the exported SMDs and BMPs, not the original QC.');
  out.add('// Put the named files beside this QC. Recreate other metadata manually.');
  out.add('// One selected rigid mesh and baked sequence poses; no preserved controllers,');
  out.add('// blends, events, bodygroups, skins or attachments are declared here.');
  out.add('$modelname "' + modelFile + '"');
  out.add('$scale 1');
  out.add('$origin 0 0 0 -90'); // Valve StudioMDL adds 90° to global sequence rotation.
  out.add('$body "reference" "' + referenceFile + '"');
  for (const value of indices) {
    const index = int(value, 0, model.sequences.length - 1, 'QC sequence index');
    check(!seen.has(index), 'duplicate QC sequence index.');
    seen.add(index);
    const seq = model.sequences[index];
    check(seq.available && Number.isFinite(seq.fps) && seq.fps > 0, 'QC needs an available sequence with positive FPS.');
    const safeSeed = sanitize(seq.name).replace(/[^A-Za-z0-9_. -]/g, '_').trim() || 'sequence_' + index;
    const name = uniqueName(safeSeed, names, 31), file = stem + '_seq_' + index + '.smd';
    out.add('$sequence "' + name + '" "' + file + '" fps ' + decimal(seq.fps) + (seq.flags & 1 ? ' loop' : ''));
    sequences.push({ index, name, file });
  }
  if (!sequences.length) out.add('// Add at least one sequence before compiling.');
  return { qc: out.finish(), referenceFile, modelFile, sequences };
}
