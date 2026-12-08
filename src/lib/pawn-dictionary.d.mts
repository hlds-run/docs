export const PAWN_DICTIONARY_MAX_BYTES: number;
export interface PawnDictionaryResult {
  source: string;
  dictionary: string;
  filename: string;
  changes: number;
  entries: { key: string; value: string; line: number }[];
  skipped: { line: number; message: string }[];
}
export function dictionaryFilename(sourceName?: string): string;
export function extractPawnDictionary(source: string, options?: { file?: string; language?: string; includeOtherFunctions?: boolean }): PawnDictionaryResult;
