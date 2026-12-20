import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {resolve} from 'node:path';
import {PINNED_CS_RUNTIME} from '../src/lib/goldsrc-assets/studio-cs-playtest-runtime.mjs';

// Run before building any deployment with PUBLIC_STUDIO_CS_LOCAL_RUNTIME=true.
// License and corresponding-source signoff are separate requirements.
const root=resolve(process.argv[2]??'public/studio-cs-runtime');
for(const [name,expected] of Object.entries(PINNED_CS_RUNTIME)){
  const path=resolve(root,name);
  const stats=await stat(path);
  if(!stats.isFile()||stats.size<1||stats.size>32*1024*1024)throw new Error('Invalid runtime file: '+name);
  const hash=createHash('sha256');
  for await(const chunk of createReadStream(path))hash.update(chunk);
  if(hash.digest('hex')!==expected)throw new Error('Runtime hash mismatch: '+name);
}
console.log('All pinned local Counter-Strike runtime files verified.');
