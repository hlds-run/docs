export type PawnLintSeverity = 'off' | 'info' | 'warning' | 'error';
export const pawnLintShowcaseComplexity: Readonly<{ max: 3; variant: 'classic' }>;
export type PawnLintRule = { id: string; title: string; defaultSeverity: PawnLintSeverity };
export type PawnToolSettings = {
  lintSettingsVersion: 2;
  style: 'default' | 'stock-tabs' | 'strict';
  indent: '' | 'spaces' | 'tabs';
  width: string;
  braces: 'preserve' | 'space';
  rules: Record<string, PawnLintSeverity>;
  complexityMax: number;
  complexityVariant: 'classic' | 'modified';
  liveLint: boolean;
  scope: 'file' | 'workspace';
};
export const pawnToolSettingsKey: string;
export const pawnToolDefaults: Readonly<PawnToolSettings>;
export function loadPawnToolSettings(value: unknown, manifest?: readonly PawnLintRule[]): PawnToolSettings;
export function normalizePawnToolSettings(value: unknown, manifest?: readonly PawnLintRule[]): PawnToolSettings;
export function formatPawnOptions(settings: PawnToolSettings): {
  style: PawnToolSettings['style']; braces?: PawnToolSettings['braces'];
  indent?: 'spaces' | 'tabs'; width?: number;
};
export function pawnFormatChange(before: string, after: string): { from: number; to: number; insert: string } | null;
export function pawnToolColumn(line: string, column: number): number;
