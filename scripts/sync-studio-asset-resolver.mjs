// Update the vendored, dependency-free resolver from an explicitly pinned,
// local Replay Lab Git checkout. CI never needs to fetch an upstream script.
// Usage: node scripts/sync-studio-asset-resolver.mjs /path/to/replay-lab <40-char commit>
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
const [, , checkout, revision]=process.argv;
if(!checkout||!/^[a-f0-9]{40}$/.test(revision??''))throw Error('Provide a Replay Lab checkout and a full immutable commit SHA.');
const repository='https://github.com/hlds-run/replay-lab',path='src/browser/assets/goldsrc-asset-resolver.js';
const input=execFileSync('git',['-C',resolve(checkout),'show',`${revision}:${path}`]);
const license=execFileSync('git',['-C',resolve(checkout),'show',`${revision}:LICENSE`]);
const output=fileURLToPath(new URL('../src/lib/goldsrc-assets/vendor/',import.meta.url));
writeFileSync(resolve(output,'goldsrc-asset-resolver.mjs'),input);
writeFileSync(resolve(output,'LICENSE.replay-lab'),license);
writeFileSync(fileURLToPath(new URL('../public/licenses/goldsrc-asset-resolver.txt',import.meta.url)),license);
writeFileSync(resolve(output,'resolver-pin.json'),JSON.stringify({repository,revision,path,sha256:createHash('sha256').update(input).digest('hex')},null,2)+'\n');
console.log('Pinned GoldSrc resolver at '+revision);
