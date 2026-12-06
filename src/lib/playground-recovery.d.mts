import type { SharedWorkspace } from './playground-share.mjs';

export const workspaceRecoveryKey: string;
export const maxRecoveryPayload: number;
export type RecoveryDraft = { savedAt: number; workspace: SharedWorkspace };
export type RecoveryState = {
  state: 'off' | 'on' | 'invalid' | 'unavailable';
  raw: string | null;
  draft: RecoveryDraft | null;
  valid: boolean;
};
export function recoveryBlockedByLink(fragment: unknown): boolean;
export function readWorkspaceRecovery(storage: Storage): RecoveryState;
export function writeWorkspaceRecovery(storage: Storage, expectedRaw: string | null,
  action: 'save' | 'clear' | 'disable', workspace?: SharedWorkspace | null, savedAt?: number):
  'saved' | 'changed' | 'too-large' | 'invalid' | 'unavailable';
