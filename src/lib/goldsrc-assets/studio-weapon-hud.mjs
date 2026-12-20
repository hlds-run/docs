export const HUD_LIST_LIMITS = Object.freeze({ bytes: 64 * 1024, rows: 256, token: 63 });
export const HUD_ROLES = ['weapon', 'weapon_s', 'ammo', 'ammo2', 'crosshair', 'autoaim', 'zoom', 'zoom_autoaim'];
const simpleToken = /^[a-z0-9_-]+$/i;
const spriteToken = /^[a-z0-9_{}!+@~=-]+$/i;
const safeInteger = (n, min) => typeof n === 'number' && Number.isInteger(n) && n >= min && n <= 32767;
const fields = ['role', 'resolution', 'sprite', 'x', 'y', 'width', 'height'];

export function validateWeaponHud(rows) {
  const keys = new Set();
  return rows.map(row => {
    if (typeof row.role !== 'string' || !simpleToken.test(row.role) || row.role.length > HUD_LIST_LIMITS.token) return 'Enter a valid HUD role.';
    if (!safeInteger(row.resolution, 1)) return 'Resolution must be a positive whole number.';
    if (typeof row.sprite !== 'string' || !spriteToken.test(row.sprite) || row.sprite.length > HUD_LIST_LIMITS.token) return 'Use a sprite filename without a path or .spr extension.';
    if (!safeInteger(row.x, 0) || !safeInteger(row.y, 0) || !safeInteger(row.width, 1) || !safeInteger(row.height, 1)
      || row.x + row.width > 32767 || row.y + row.height > 32767) return 'Enter nonnegative X/Y and positive width/height within bounds.';
    const key = row.resolution + ':' + row.role.toLowerCase();
    if (keys.has(key)) return 'This role is already defined at this resolution.';
    keys.add(key);
    return '';
  });
}

export function parseWeaponHud(text) {
  if (new TextEncoder().encode(text).length > HUD_LIST_LIMITS.bytes) throw new Error('HUD sprite list exceeds 64 KiB.');
  const tokens = [];
  for (const [index, raw] of text.replace(/^\uFEFF/, '').split(/\r?\n|\r/).entries()) {
    // GoldSrc's token parser treats a leading // outside quotes as a line comment.
    const re = /[ \t\f\v]*(?:(\/\/.*)|"([^"\r\n]*)"|([^ \t\f\v"]+))/gy;
    const line = raw.trim();
    for (let cursor = 0; cursor < line.length;) {
      re.lastIndex = cursor;
      const match = re.exec(line);
      if (!match) throw new Error('Invalid token on line ' + (index + 1) + '.');
      if (match[1]) break;
      if (tokens.length >= HUD_LIST_LIMITS.rows * fields.length + 1) throw new Error('HUD sprite list exceeds 256 entries.');
      tokens.push({ value: match[2] ?? match[3], line: index + 1 });
      cursor = re.lastIndex;
    }
  }
  const count = tokens.shift()?.value;
  if (!/^\d+$/.test(count ?? '') || Number(count) > HUD_LIST_LIMITS.rows) throw new Error('Expected a valid sprite count on the first line (0–256).');
  if (tokens.length !== Number(count) * fields.length) throw new Error('Declared entry count does not match the seven-column sprite rows.');
  const rows = [];
  for (let i = 0; i < tokens.length; i += fields.length) {
    const row = Object.fromEntries(fields.map((key, index) => {
      const token = tokens[i + index].value;
      return [key, index === 0 || index === 2 ? token : /^\d+$/.test(token) ? Number(token) : NaN];
    }));
    rows.push(row);
  }
  const errors = validateWeaponHud(rows);
  const bad = errors.findIndex(Boolean);
  if (bad >= 0) throw new Error('Line ' + tokens[bad * fields.length].line + ': ' + errors[bad]);
  return rows;
}

export function writeWeaponHud(rows) {
  if (!Array.isArray(rows) || rows.length > HUD_LIST_LIMITS.rows) throw new Error('HUD sprite list supports at most 256 entries.');
  const bad = validateWeaponHud(rows).find(Boolean);
  if (bad) throw new Error(bad);
  return [String(rows.length), ...rows.map(row => fields.map(key => row[key]).join('\t')), ''].join('\r\n');
}

export function weaponHudFileName(name) {
  const stem = String(name).trim().replace(/\.txt$/i, '');
  return /^weapon_[a-z0-9_-]{1,56}$/i.test(stem) ? stem + '.txt' : null;
}

export function weaponHudCrop(row, frame) {
  return !!frame && safeInteger(row.x, 0) && safeInteger(row.y, 0)
    && safeInteger(row.width, 1) && safeInteger(row.height, 1)
    && row.x + row.width <= frame.width && row.y + row.height <= frame.height;
}
