export type PawnLintSeverity = 'off' | 'info' | 'warning' | 'error';
export type PawnToolFile = { path: string; source: string };
export type PawnToolPosition = { offset: number; line: number; column: number };
export type PawnLintFinding = {
  path: string;
  rule: string;
  severity: Exclude<PawnLintSeverity, 'off'>;
  start: PawnToolPosition;
  end: PawnToolPosition;
  message: string;
};
type Context = { base?: string; signal?: AbortSignal };
export type PawnFormatOptions = {
  style?: 'default' | 'stock-tabs';
  indent?: 'spaces' | 'tabs';
  width?: number;
  braces?: 'preserve' | 'space';
};
export function formatPawn(
  params: PawnToolFile & Context & { options?: PawnFormatOptions }, signal?: AbortSignal,
): Promise<{ source: string; changed: boolean }>;
export function lintPawn(
  params: Context & { files: readonly PawnToolFile[]; rules?: Record<string, PawnLintSeverity> },
  signal?: AbortSignal,
): Promise<{ findings: PawnLintFinding[] }>;
export { pawnLintRules as PAWN_LINT_RULES, pawnToolchainRevision as PAWN_TOOLCHAIN_REVISION } from './playground-pawn-tools-manifest.mjs';
