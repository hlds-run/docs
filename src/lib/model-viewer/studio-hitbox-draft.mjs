export const HITBOX_AXES = ['X', 'Y', 'Z'];

export function hitboxBoneLabel(bones, index) {
  const name = bones?.[index]?.name?.trim();
  return name ? `${name} (bone ${index})` : `Bone ${index}`;
}

export function hitboxRecordLabel(bones, box, index) {
  return `${hitboxBoneLabel(bones, box.bone)} · group ${box.group} · #${index}`;
}

export function readHitboxDraft(draft, index, bones) {
  const number = (raw) => {
    if (typeof raw === 'number') return raw;
    return typeof raw === 'string' && raw.trim() ? Number(raw) : NaN;
  };
  const bone = number(draft.bone);
  const group = number(draft.group);
  if (!Number.isInteger(bone) || bone < 0 || bone > 2147483647 || (bones && bone >= bones.length))
    throw new RangeError('Choose a valid bone.');
  if (!Number.isInteger(group) || group < 0 || group > 2147483647)
    throw new RangeError('Hit group must be a non-negative integer (up to 2147483647).');
  const bound = (key, label) => HITBOX_AXES.map((axis, i) => {
    const value = number(draft[key]?.[i]);
    if (!Number.isFinite(value) || !Number.isFinite(Math.fround(value)))
      throw new RangeError(`${label} ${axis} must be a finite model coordinate.`);
    return value;
  });
  const min = bound('min', 'Minimum');
  const max = bound('max', 'Maximum');
  const reversed = min.findIndex((value, i) => value > max[i]);
  if (reversed >= 0)
    throw new RangeError(`Minimum ${HITBOX_AXES[reversed]} cannot exceed maximum ${HITBOX_AXES[reversed]}.`);
  return { index, bone, group, min: min.map(Math.fround), max: max.map(Math.fround) };
}
