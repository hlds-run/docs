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
export type PawnStockContext = {
  compiler: string;
  entry: string;
  workspacePaths: readonly string[];
  compilerOptions: {
    defines: string; debug?: number; warningsAsErrors?: boolean; warningOverrides?: string;
    tabSize?: number; verbosity?: number; stackCells?: number;
  };
};
type Context = { base?: string; signal?: AbortSignal; sdkContext?: PawnStockContext };
export type PawnFormatOptions = {
  style?: 'default' | 'stock-tabs' | 'strict';
  indent?: 'spaces' | 'tabs';
  width?: number;
  braces?: 'preserve' | 'space';
};
export function formatPawn(
  params: PawnToolFile & Context & { options?: PawnFormatOptions }, signal?: AbortSignal,
): Promise<{ source: string; changed: boolean }>;
export type PawnComplexityOptions = { max?: number; variant?: 'classic' | 'modified' };
export function lintPawn(
  params: Context & { files: readonly PawnToolFile[]; rules?: Record<string, PawnLintSeverity>; complexity?: PawnComplexityOptions },
  signal?: AbortSignal,
): Promise<{ findings: PawnLintFinding[] }>;
export { pawnLintRules as PAWN_LINT_RULES, pawnToolchainRevision as PAWN_TOOLCHAIN_REVISION } from './playground-pawn-tools-manifest.mjs';
