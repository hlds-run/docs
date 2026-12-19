/**
 * One-layer GoldSrc spectator overview, authored from local data.
 * Valve HLSDK b1b5cf5892918535619b2937bb927e46cb097ba1:
 * cl_dll/hud_spectator.cpp (ParseOverviewFile, LoadMapSprites, DrawOverviewLayer)
 * and cl_dll/view.cpp (V_GetMapFreePosition). Dimensions and RGB key cross-checked
 * against the stock cstrike overview BMPs in the approved HLDS release archive.
 */
import { encodeIndexedBmp } from '../model-viewer/studio-edit.mjs'
import { createWadTexture } from './studio-wad-write.mjs'
import { createStudioSourceZip } from './studio-source-zip.mjs'

export const OVERVIEW_WIDTH=1024, OVERVIEW_HEIGHT=768
const ASPECT=OVERVIEW_WIDTH/OVERVIEW_HEIGHT, DIAMETER=8192, LIMIT=1e7
const namePattern=/^[a-zA-Z0-9_][a-zA-Z0-9_-]{0,62}$/
const real=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i
export const isOverviewGreen=(r,g,b)=>r===0&&g===255&&b===0
function num(value,name,min=-LIMIT,max=LIMIT) {
  if(typeof value==='string' && real.test(value.trim())) value=Number(value)
  if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max) throw Error('Invalid '+name+'.')
  return value
}
export function normalizeOverviewFrame(data) {
  const x=num(data?.x,'origin X'), y=num(data?.y,'origin Y'), z=num(data?.z,'camera origin Z')
  const zoom=num(data?.zoom,'zoom',.001,1000), height=num(data?.height,'layer height')
  if(typeof data.rotated!=='boolean') throw Error('Choose a rotation.')
  const inset=data.inset===undefined?undefined:Array.from(data.inset,(x,i)=>num(x,'inset '+(i+1)))
  if(inset && inset.length!==4) throw Error('Inset requires four coordinates.')
  let decals
  if(data.decals!==undefined) {
    if(!Array.isArray(data.decals)||data.decals.length>256) throw Error('Use up to 256 CUSTOM decal records.')
    decals=data.decals.map(entry=>{
      if(!Array.isArray(entry)||entry.length!==4) throw Error('CUSTOM decal requires four numeric values.')
      return entry.map((value,i)=>num(value,'decal value '+(i+1)))
    })
  }
  return {x,y,z,zoom,height,rotated:data.rotated,...(inset?{inset}:{}),...(decals?{decals}:{})}
}
/** In the Valve spectator renderer pixels run right/down, but their world axes depend on ROTATED. */
export function createOverviewProjection(data) {
  const {x,y,zoom,rotated}=normalizeOverviewFrame(data)
  const wide=DIAMETER/zoom, tall=wide/ASPECT
  const dx=rotated?wide:tall, dy=rotated?tall:wide
  return {
    min:[x-dx/2,y-dy/2], max:[x+dx/2,y+dy/2], unitsPerPixel:wide/OVERVIEW_WIDTH,
    toWorld(u,v) {return rotated?[x+(u-.5)*wide,y-(v-.5)*tall]:[x-(v-.5)*tall,y-(u-.5)*wide]},
    toUv(wx,wy) {return rotated?[(wx-x)/wide+.5,(y-wy)/tall+.5]:[(y-wy)/wide+.5,(x-wx)/tall+.5]},
  }
}

export function fitOverviewFrame(bounds,{rotated=true,margin=.08}={}) {
  if(!bounds?.min||!bounds?.max) throw Error('A BSP with nonempty world bounds is required.')
  const a=Array.from(bounds.min,(x,i)=>num(x,'world minimum '+i))
  const b=Array.from(bounds.max,(x,i)=>num(x,'world maximum '+i))
  if(a.length!==3||b.length!==3||a.some((n,i)=>n>b[i])||a[0]===b[0]||a[1]===b[1]) throw Error('A BSP with nonempty world bounds is required.')
  margin=num(margin,'margin',0,.4)
  const w=b[0]-a[0], h=b[1]-a[1]
  const wide=(rotated?Math.max(w,h*ASPECT):Math.max(h,w*ASPECT))/(1-2*margin)
  return normalizeOverviewFrame({x:(a[0]+b[0])/2,y:(a[1]+b[1])/2,z:a[2],height:a[2],rotated,zoom:DIAMETER/wide})
}

export function overviewMapName(input) {
  if(typeof input!=='string') throw Error('Use a map filename such as de_example.')
  const name=input.trim().replace(/\.(bsp|bmp|txt|png|jpg|jpeg|webp)$/i,'')
  if(!namePattern.test(name)) throw Error('Map name accepts up to 63 ASCII letters, numbers, underscores, and hyphens.')
  return name
}

export function writeOverviewDescriptor(name,data) {
  name=overviewMapName(name)
  const frame=normalizeOverviewFrame(data)
  const format=n=>Number(n.toFixed(8)).toString()
  const origin=[frame.x,frame.y,frame.z].map(format).join(' ')
  const inset=frame.inset?'\n  INSET '+frame.inset.map(format).join(' '):''
  const decals=frame.decals?.length?'\ndecals\n{\n'+frame.decals.map(row=>'  CUSTOM '+row.map(format).join(' ')).join('\n')+'\n}\n':''
  return 'global\n{\n  ZOOM '+format(frame.zoom)+'\n  ORIGIN '+origin+'\n  ROTATED '+Number(frame.rotated)+inset+
    '\n}\n\nlayer\n{\n  IMAGE "overviews/'+name+'.bmp"\n  HEIGHT '+format(frame.height)+'\n}\n'+decals
}

/** Read local Valve-style descriptor only; image path is returned as text, never fetched. */
export function parseOverviewDescriptor(text) {
  if(typeof text!=='string'||text.length>65536) throw Error('Overview text must be 64 KiB or less.')
  const lex=/\s+|\/\/[^\r\n]*|"[^"\r\n]*"|[{}]|[^\s{}"]+/gy
  const tokens=[]
  let offset=0,match
  while((match=lex.exec(text))) {
    offset=lex.lastIndex
    const token=match[0]
    if(!/^\s/.test(token)&&!token.startsWith('//')) tokens.push(token)
    if(tokens.length>1350) throw Error('This editor supports a single overview layer.')
  }
  if(offset!==text.length) throw Error('Malformed overview text.')
  let p=0, frame={x:0,y:0,z:0,zoom:1,rotated:false,height:0}, image
  function take() {
    if(p>=tokens.length) throw Error('Unexpected end of overview text.')
    return tokens[p++]
  }
  function block(name,handlers) {
    if(take().toLowerCase()!==name||take()!=='{') throw Error('Expected the '+name+' block.')
    const used=new Set()
    for(let key=take().toLowerCase();key!=='}';key=take().toLowerCase()) {
      if(!Object.hasOwn(handlers,key)||used.has(key)) throw Error('Unsupported or duplicate '+name+' field: '+key)
      used.add(key)
      handlers[key]()
    }
  }
  block('global',{
    zoom:()=>{frame.zoom=num(take(),'zoom',.001,1000)},
    origin:()=>{[frame.x,frame.y,frame.z]=[num(take(),'origin X'),num(take(),'origin Y'),num(take(),'origin Z')]},
    rotated:()=>{frame.rotated=Boolean(num(take(),'rotation',0,1)); if(!/^[01]$/.test(tokens[p-1])) throw Error('ROTATED requires 0 or 1.')},
    inset:()=>{frame.inset=Array.from({length:4},()=>num(take(),'inset'))},
  })
  block('layer',{
    image:()=>{
      const next=take().replace(/^"([^"]+)"$/,'$1')
      const safe=/^overviews\/([a-zA-Z0-9_][a-zA-Z0-9_-]{0,62})\.(?:bmp|tga|spr)$/i.exec(next)
      if(!safe) throw Error('Expected a local overviews/ image path.')
      image=next
    },
    height:()=>{frame.height=num(take(),'layer height')},
  })
  // Stock cs_office has a CS-specific decals block. Preserve numeric records,
  // without interpreting/rendering them or reading any additional resources.
  if(tokens[p]?.toLowerCase()==='decals') {
    take()
    if(take()!=='{') throw Error('Expected an opening brace for decals.')
    frame.decals=[]
    for(let key=take().toLowerCase();key!=='}';key=take().toLowerCase()) {
      if(key!=='custom'||frame.decals.length>=256) throw Error('Unsupported or excessive decals.')
      frame.decals.push(Array.from({length:4},()=>num(take(),'CUSTOM decal value')))
    }
  }
  if(!image||p!==tokens.length) throw Error('Expected exactly one layer with an image.')
  return {frame:normalizeOverviewFrame(frame),image}
}

/** Visible colors may be quantized; the transparency key is always exactly RGB 0,255,0. */
export function writeOverviewBitmap(rgba) {
  if(!(rgba instanceof Uint8Array || rgba instanceof Uint8ClampedArray)||rgba.length!==OVERVIEW_WIDTH*OVERVIEW_HEIGHT*4)
    throw Error('Overview bitmap must have 1024 × 768 decoded RGBA pixels.')
  const data=new Uint8Array(rgba)
  for(let i=0;i<data.length;i+=4) if(isOverviewGreen(data[i],data[i+1],data[i+2])) data[i+3]=0
  const indexed=createWadTexture({name:'overview',width:OVERVIEW_WIDTH,height:OVERVIEW_HEIGHT,rgba:data,alphaMode:'mask'})
  indexed.palette.set([0,255,0],255*3)
  return encodeIndexedBmp({width:OVERVIEW_WIDTH,height:OVERVIEW_HEIGHT,pixels:indexed.indexedMips[0],palette:indexed.palette})
}
export function createOverviewBundle(name,data,rgba) {
  name=overviewMapName(name)
  const txt=writeOverviewDescriptor(name,data), bmp=writeOverviewBitmap(rgba)
  const zip=createStudioSourceZip([{name:name+'.txt',source:txt},{name:name+'.bmp',source:bmp}])
  return {txt,bmp,zip}
}
