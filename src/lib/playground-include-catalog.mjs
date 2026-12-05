const packages = [
  { id: 'reapi', entryFile: 'reapi.inc', runtimeNote: 'Requires the matching ReAPI module on the game server. Individual natives can also require ReHLDS or ReGameDLL_CS.' },
  { id: 'amxxeasyhttp', entryFile: 'easy_http.inc', runtimeNote: 'Requires the matching AmxxEasyHttp module on the game server.' },
  { id: 'weaponmod', entryFile: 'hl_wpnmod.inc', runtimeNote: 'Requires the Half-Life WeaponMod module and AMX Mod X 1.10+ on the game server.' },
  { id: 'addtofullpack-manager', entryFile: 'addtofullpack_manager.inc', runtimeNote: 'Requires the matching AddToFullPack Manager module on the game server.' },
  { id: 'environmentvariables', entryFile: 'EnvironmentVariables.inc', runtimeNote: 'Requires the matching EnvironmentVariables module on the game server.' },
];
const safeName = /^[a-z0-9_][a-z0-9_.-]{0,80}$/i;
const maxFiles = 24;
const maxBytes = 512 * 1024;

/** @param {{sdk:string, version:string, title:string, revision:string, language:string, sourcePublication?:string}[]} manifests
 * @param {string[]} sourceKeys
 * @param {string[]} [noticeKeys]
 */
export function createPlaygroundIncludeCatalog(manifests, sourceKeys, noticeKeys = []) {
  return packages.flatMap(spec => {
    const matches = manifests.filter(release => release.sdk === spec.id);
    if (matches.length !== 1) throw new Error(`Expected one pinned SDK snapshot for ${spec.id}.`);
    const release = matches[0];
    if (release.language !== 'pawn' || release.sourcePublication === 'upstream-only') return [];
    const keyPrefix = `${release.sdk}/${release.version}/`;
    const keys = sourceKeys.filter(key => key.startsWith(keyPrefix) && key.endsWith('.inc')).sort();
    const files = keys.map(key => ({ key, name: key.slice(key.lastIndexOf('/') + 1) }));
    if (files.length > maxFiles || files.some(({ name }) => !safeName.test(name) || name.includes('..'))
        || new Set(files.map(({ name }) => name.toLowerCase())).size !== files.length
        || !files.some(({ name }) => name === spec.entryFile)) {
      throw new Error(`Invalid Playground include selection for ${spec.id}.`);
    }
    const manifest = {
      ...spec,
      title: release.title,
      version: release.version,
      revision: release.revision,
      referencePath: `/reference/${spec.id}/`,
      bundlePath: `/playground-includes/${spec.id}.json`,
      files: files.map(({ name }) => name),
      licensePaths: noticeKeys.filter(key => key.startsWith(keyPrefix)).sort()
        .map(key => '/sdk-licenses/' + spec.id + '/' + key.slice(keyPrefix.length)),
    };
    return [{ manifest, files }];
  });
}

/** @param {ReturnType<typeof createPlaygroundIncludeCatalog>[number]} sdk
 * @param {(key:string) => string | Promise<string>} readSource
 */
export async function buildPlaygroundIncludeBundle(sdk, readSource) {
  let total = 0;
  const encoder = new TextEncoder();
  const files = await Promise.all(sdk.files.map(async ({ key, name }) => {
    const source = await readSource(key);
    if (typeof source !== 'string' || source.includes('\0')) throw new Error(`Invalid source text for ${key}.`);
    total += encoder.encode(source).length;
    return { name, source };
  }));
  if (total > maxBytes) throw new Error(`Playground include bundle exceeds 512 KiB: ${sdk.manifest.id}`);
  const { id, version } = sdk.manifest;
  return { id, version, files };
}
