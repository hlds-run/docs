import { normalizeWorkspace } from './playground-share.mjs';

export const workspaceRecoveryKey = 'hlds-pawn-playground-recovery-v1';
export const maxRecoveryPayload = 1024 * 1024;
const encoder = new TextEncoder();
const format = 1;

/** A shared URL belongs to the link sender, not to the local recovery flow. */
export function recoveryBlockedByLink(fragment) {
  return typeof fragment === 'string' && fragment.startsWith('#workspace=');
}

function bounded(raw) {
  return raw.length <= maxRecoveryPayload && encoder.encode(raw).byteLength <= maxRecoveryPayload;
}

export function readWorkspaceRecovery(storage) {
  try {
    const raw = storage.getItem(workspaceRecoveryKey);
    if (raw === null) return { state: 'off', raw, draft: null, valid: true };
    if (bounded(raw)) {
      const record = JSON.parse(raw);
      if (record?.version === format && record.draft === null)
        return { state: 'on', raw, draft: null, valid: true };
      const date = record?.draft?.savedAt;
      if (record?.version === format && Number.isSafeInteger(date) && date > 0 && date <= 8_640_000_000_000_000) {
        const workspace = normalizeWorkspace(record.draft.workspace);
        return { state: 'on', raw, draft: { savedAt: date, workspace }, valid: true };
      }
    }
    return { state: 'invalid', raw, draft: null, valid: false };
  } catch {
    // Invalid JSON and private/quota-denied storage are not fatal to the IDE.
    try {
      const raw = storage.getItem(workspaceRecoveryKey);
      return { state: 'invalid', raw, draft: null, valid: false };
    } catch { return { state: 'unavailable', raw: null, draft: null, valid: false }; }
  }
}

/** Update only the version this tab last read. A changed browser copy is never
 * silently overwritten, including one created by a second Playground tab. */
export function writeWorkspaceRecovery(storage, expectedRaw, action, workspace = null, savedAt = Date.now()) {
  // A positive exact date gives the latest draft an explicit timestamp.
  let value = null;
  try {
    if (action !== 'disable') {
      let draft = null;
      if (workspace) {
        const normalized = normalizeWorkspace(workspace);
        if (!Number.isSafeInteger(savedAt) || savedAt < 1 || savedAt > 8_640_000_000_000_000) throw Error('Invalid recovery date.');
        draft = { savedAt, workspace: normalized };
      }
      value = JSON.stringify({ version: format, draft });
      if (!bounded(value)) return 'too-large';
    }
  } catch (error) {
    return error?.constructor?.name === 'WorkspaceTooLarge' ? 'too-large' : 'invalid';
  }
  try {
    if (storage.getItem(workspaceRecoveryKey) !== expectedRaw) return 'changed';
    if (value === null) storage.removeItem(workspaceRecoveryKey);
    else storage.setItem(workspaceRecoveryKey, value);
    return 'saved';
  } catch { return 'unavailable'; }
}
