export const COMPILERS = [{
  id: 'amxx-1.10.0.5490',
  label: 'AMX Mod X 1.10.0.5490',
  version: '1.10.0.5490',
  warningPragmas: false,
}, {
  id: 'go-amxx-wasi-0.2.0',
  label: 'Go AMXX Compiler 0.2.0 (WASI)',
  version: '0.2.0 · AMXX 1.10 compatibility',
  warningPragmas: false,
  includePack: 'amxx-1.10.0.5490',
}, {
  id: 'nova',
  label: 'Nova 0.6.7 (preview)',
  version: '0.6.7 preview · 26a615b',
  warningPragmas: true,
  includePack: 'amxx-1.10.0.5490',
}, {
  id: 'amxx-1.8.2',
  label: 'AMX Mod X 1.8.2',
  version: '1.8.2',
  warningPragmas: false,
  supportsWarningsAsErrors: false,
}, {
  id: 'amxx-1.8.3-dev+5201',
  label: 'AMX Mod X 1.8.3-dev+5201 (snapshot)',
  version: '1.8.3-dev+5201',
  warningPragmas: false,
}, {
  id: 'amxx-1.9.0.5303',
  label: 'AMX Mod X 1.9.0.5303',
  version: '1.9.0.5303',
  warningPragmas: false,
}];
export const DEFAULT_COMPILER = COMPILERS[0].id;
