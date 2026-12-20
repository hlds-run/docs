const files = {
  'xash.wasm':'xash.wasm',
  'filesystem_stdio.wasm':'filesystem_stdio.wasm',
  '/rodir/filesystem_stdio.wasm':'filesystem_stdio.wasm',
  'libref_webgl2.wasm':'libref_webgl2.wasm',
  'cl_dlls/client_emscripten_wasm32.wasm':'client_emscripten_wasm32.wasm',
  'cl_dlls/menu_emscripten_wasm32.wasm':'menu_emscripten_wasm32.wasm',
  'dlls/cs_emscripten_wasm32.so':'cs_emscripten_wasm32.wasm',
};
let runtime;
let bridge;
let xash;
let locked=false;
const report=text=>bridge.postMessage({kind:'status',text});
const paths=Object.keys(files).filter(path=>path!=='xash.wasm');
const canvas=document.querySelector('#canvas');
let signedIn=false, enteredServer=false, playerSpawned=false;
const EDITOR_CSP_FILES=new Set(['xash.js',...Object.values(files)]);

window.addEventListener('error',e=>console.log('window.error',e.message));
let module;
const exec=command=>module.Module.ccall('Cmd_ExecuteString', null, ['string'], [command]);
const output=log=>{
  const line=String(log).slice(0,512);
  signedIn ||= line.includes('CL_SignonReply: 2');
  enteredServer ||= line.includes('(game_playerjoin)');
  playerSpawned ||= line.includes('(game_playerspawn)');
};
const allowed=/\.(bsp|wad|mdl|spr|wav|mp3|ogg|tga|bmp|png|dds|pal|res|txt|lst|kv|nav|dat|sc)$/i;
function assetPath(file) {
  const clean=file.webkitRelativePath.split('/');
  const i=clean.findIndex(c=>c.toLowerCase()==='valve'||c.toLowerCase()==='cstrike');
  if(i<0) return null;
  const target=clean.slice(i).join('/');
  if(!clean.slice(i).every(c=>/^[a-zA-Z0-9._ +!{}&()\[\]#-]{1,120}$/.test(c)&&c!=='.'&&c!=='..'))return null;
  const lowered=target.toLowerCase();
  if (lowered.endsWith('.sc') && !/^(valve|cstrike)\/events\//.test(lowered)) return null;
  return allowed.test(lowered)&&file.size<=128*1024*1024 ? lowered : null;
}
async function start(gameFiles, selectedFile, overrides) {
  const match=selectedFile && /^([a-z0-9_][a-z0-9_-]{0,62})\.bsp$/i.exec(selectedFile.name);
  if(!match || selectedFile.size<124 || selectedFile.size>128*1024*1024 || new DataView(await selectedFile.slice(0,4).arrayBuffer()).getInt32(0,true)!==30)
    throw new Error('The active map is not a named GoldSrc BSP v30 map.');
  const map=match[1].toLowerCase();
  const mapPath='cstrike/maps/'+map+'.bsp';
  const chosen=new Map();
  for(const file of gameFiles){
    const path=assetPath(file);
    if(path&&!path.endsWith('.bsp')&&!chosen.has(path))chosen.set(path,file);
  }
  for(const asset of overrides??[]){
    if(!asset||!(asset.file instanceof File)||typeof asset.path!=='string')continue;
    const target=asset.path.toLowerCase();
    if(!/^(?:[^/]+\.wad|(?:models|sprites|gfx\/env|sound)\/.+\.(?:mdl|spr|tga|wav|mp3|ogg))$/.test(target)||
      !target.split('/').every(part=>/^[a-z0-9._ +!{}&()\[\]#-]{1,120}$/.test(part)&&part!=='.'&&part!=='..'))continue;
    if(asset.file.size>0&&asset.file.size<=32*1024*1024)chosen.set('cstrike/'+target,asset.file);
  }
  chosen.set(mapPath,selectedFile);
  if(![...chosen.keys()].some(path=>path.startsWith('valve/'))||![...chosen.keys()].some(path=>path.startsWith('cstrike/models/')))throw new Error('Choose a root containing valve/ and cstrike/ with the selected map.');
  const totalBytes=[...chosen.values()].reduce((n,file)=>n+file.size,0);
  if(chosen.size>12000||totalBytes>550*1024*1024)throw new Error('Choose a smaller game folder (up to 12,000 assets and 550 MiB).');
  report('Starting Xash…');
  module=await xash({canvas,arguments:['-ref','webgl2','-windowed','-game','cstrike','-nosound','-nojoy','-noip','-nomaster','+maxplayers','2','+sv_lan','1'],dynamicLibraries:paths,
    locateFile:path=>files[path]?runtime(files[path]):path, print:output, printErr:output, onAbort:output});
  const fs=module.FS;
  fs.mkdirTree('/rodir/valve');
  fs.mkdirTree('/rodir/cstrike');
  fs.mkdirTree('/rwdir');
  let stagedBytes=0, nextStatus=0;
  for(const [path,file] of chosen) {
    fs.mkdirTree('/rodir/'+path.slice(0,path.lastIndexOf('/')));
    fs.writeFile('/rodir/'+path,new Uint8Array(await file.arrayBuffer()),{canOwn:true});
    stagedBytes+=file.size;
    const now=performance.now();
    if(now>=nextStatus){
      nextStatus=now+180;
      report('Preparing local game files… '+Math.floor(100*stagedBytes/totalBytes)+'%');
    }
  }
  fs.writeFile('/rodir/cstrike/liblist.gam','game "Counter-Strike"\nversion "1.6"\ngamedll "dlls/cs.dll"\ngamedll_linux "dlls/cs.so"\ntype "multiplayer_only"\n');
  fs.chdir('/rodir');
  module.start();
  report('Engine booted; opening '+map+'…');
  // Each Cmd_ExecuteString dispatch is one command, not a semicolon batch.
  const commands=['developer 2','sv_lan 1','touch_enable 0','setinfo _vgui_menus 0','mp_freezetime 0','mp_autoteambalance 0','mp_limitteams 0','maxplayers 2','map '+map];
  for(const command of commands)exec(command);
  const started=performance.now();
  function complete(){
    exec('developer 0');
    for(const command of ['bind w +forward','bind a +moveleft','bind s +back','bind d +moveright','bind SPACE +jump','bind CTRL +duck','bind e +use','bind MOUSE1 +attack'])exec(command);
    bridge.postMessage({kind:'playing',map});
    report('Playing '+map);
  }
  function joinWhenReady(){
    if(signedIn && enteredServer){
      // Signing on can precede the game team/class menus. A bounded retry
      // tolerates slow map loads without claiming gameplay before a spawn.
      const joinedAt=performance.now();
      let nextAttempt=joinedAt+350;
      let attempts=0;
      const signal=setInterval(()=>{
        const now=performance.now();
        if(playerSpawned){
          clearInterval(signal);
          complete();
        }else if(now-joinedAt>12000){
          clearInterval(signal);
          bridge.postMessage({kind:'error',text:map+' did not reach a player spawn.'});
        }else if(now>=nextAttempt && attempts<5){
          nextAttempt=now+1650;
          attempts++;
          exec('jointeam 1');
          setTimeout(()=>{if(!playerSpawned)exec('joinclass 1');},600);
        }
      },100);
    }else if(performance.now()-started>22000)bridge.postMessage({kind:'error',text:map+' did not reach a local connection.'});
    else setTimeout(joinWhenReady,100);
  }
  joinWhenReady();

}

function exit(){bridge?.postMessage({kind:'exit'});}
document.querySelector('#return').onclick=exit;
document.querySelector('#capture').onclick=()=>{
  canvas.focus({preventScroll:true});
  canvas.requestPointerLock()?.catch(error=>report(String(error)));
};
window.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();exit();}},true);
document.addEventListener('pointerlockchange',()=>{
  if(document.pointerLockElement===canvas)locked=true;
  else if(locked)exit();
});
window.addEventListener('message', async function boot(event){
  if(event.source!==window.parent || event.data?.kind!=='playtest' || !event.ports[0] || bridge)return;
  bridge=event.ports[0];
  const {binary,files,map,overrides}=event.data;
  try {
    if(!binary||Object.keys(binary).length!==EDITOR_CSP_FILES.size||[...EDITOR_CSP_FILES].some(name=>!(binary[name] instanceof ArrayBuffer)))throw new Error('Invalid runtime package.');
    const urls=Object.fromEntries(Object.entries(binary).map(([name,bytes])=>[name,URL.createObjectURL(new Blob([bytes],{type:name.endsWith('.mjs')||name.endsWith('.js')?'text/javascript':name.endsWith('.wasm')?'application/wasm':'application/octet-stream'}))]));
    runtime=path=>urls[path];
    xash=(await import(runtime('xash.js'))).default;
    await start(files,map,overrides);
  } catch(error){bridge.postMessage({kind:'error',text:String(error).slice(0,400)});output(error.stack??error);}
});
