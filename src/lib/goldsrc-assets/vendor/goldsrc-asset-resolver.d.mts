// Studio's type boundary for the pinned, dependency-free shared ESM module.
// Keep this declaration aligned with the immutable source recorded in resolver-pin.json.
export type ResolverProgress = { phase: 'cache'|'search'|'download'|'extract'|'verify'; detail: string };
export type ResolverSource = { provider: string; url?: string; archiveUrl?: string };
export type ResolverEntry = { path: string; bytes: Uint8Array|ArrayBuffer };
export interface ResolverResult {
  files: Map<string,Uint8Array>;
  mapPath: string;
  crc: number;
  verification: 'matched'|'unverified';
  dependencies: string[];
  missing: string[];
  source: ResolverSource;
  warnings: string[];
  fromCache?: boolean;
}
export interface ResolvePackageOptions {
  game?: string;
  map: string;
  expectedCrc?: number;
  requiredPaths?: readonly string[];
  availablePaths?: readonly string[];
  source?: ResolverSource;
}
export interface ResolveMapOptions extends ResolvePackageOptions {
  extractArchive?: (bytes: Uint8Array, filename: string, options: {signal?: AbortSignal}) => Promise<Iterable<ResolverEntry>>;
  signal?: AbortSignal;
  onProgress?: (progress: ResolverProgress)=>void;
  fetchImpl?: typeof fetch;
}
export function normalizeGoldSrcPath(value: string): string|null;
export function goldsrcMapCrc(bytes: Uint8Array|ArrayBuffer, game?: string): number;
export function resolveMapPackage(entries: Iterable<ResolverEntry>, options:ResolvePackageOptions):ResolverResult|null;
export function resolveMapAssets(options:ResolveMapOptions):Promise<ResolverResult|null>;
