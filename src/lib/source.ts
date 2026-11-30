export type SourceKey = { sdk: string; version: string; path: string };
export type SourceReference = { first: number; last: number; href: string };

const sources = import.meta.glob<string>('/sdk/*/*/**/*.{inc,h}', {
  query: '?raw',
  import: 'default',
});

export async function loadSource({ sdk, version, path }: SourceKey): Promise<string> {
  const load = sources[`/sdk/${sdk}/${version}/${path}`];
  if (sdk.includes('/') || version.includes('/') || !load) {
    throw new Error('This source file is unavailable.');
  }
  return load();
}
