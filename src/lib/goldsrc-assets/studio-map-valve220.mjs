import { intersectBrush } from './map-workshop-geometry.mjs'

// Valve 220 source, not a BSP decompiler or a compiler. The byte-backed CST
// owns the original input; gaps between node spans include all trivia.
export const VALVE220_LIMITS = Object.freeze({
  bytes: 8 * 1024 * 1024, tokens: 775_000, tokenBytes: 4095,
  entities: 8192, brushes: 8192, faces: 32_768, facesPerBrush: 256,
  propertiesPerEntity: 512, edits: 4096, geometryEdits: 16, geometryFaces: 256,
})

const L = VALVE220_LIMITS
const documents = new WeakMap()
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
const encoder = new TextEncoder()
const same = (a,b) => a.length === b.length && a.every((byte,i)=>byte === b[i])
const span = (start,end) => Object.freeze([start,end])
const space = byte => byte === 9 || byte === 10 || byte === 13 || byte === 32
const punctuation = byte => byte === 123 || byte === 125 || byte === 40 ||
  byte === 41 || byte === 91 || byte === 93
const delimiter = byte => byte === undefined || space(byte) || punctuation(byte) || byte === 34 || byte === 59
const lineComment = (bytes,at) => bytes[at] === 59 || bytes[at] === 35 || bytes[at] === 47 && bytes[at+1] === 47
const scalar = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i
const mipName = /^(?=.{1,15}$)\{?[A-Za-z0-9_!+~.-]+$/
const legacy = new Set(['windows-1251','windows-1252'])

class Valve220SyntaxError extends SyntaxError {
  constructor(bytes,offset,message) {
    let line=1, column=1
    for(let i=0;i<offset;i++){
      if(bytes[i]===13){line++;column=1}
      else if(bytes[i]===10){if(bytes[i-1]!==13)line++;column=1}
      else column++
    }
    super(`${message} (line ${line}, byte column ${column}).`)
    this.name='Valve220SyntaxError'
    this.offset=offset
    this.line=line
    this.column=column
  }
}

/**
 * Parse a bounded Valve 220 MAP. All spans are half-open byte offsets, never
 * JS string offsets. The explicit legacy encoding is for display/editing
 * only; the original bytes are not transcoded. Without one, prefer valid
 * UTF-8, falling back to windows-1252 (callers may reparse as windows-1251).
 */
export function parseValve220Map(input,{encoding='auto'}={}) {
  if(!(input instanceof Uint8Array))throw new TypeError('Expected MAP bytes')
  if(input.byteLength>L.bytes)throw new RangeError('MAP exceeds the input size limit')
  if(encoding!=='auto'&&encoding!=='utf-8'&&!legacy.has(encoding))throw new RangeError('Unsupported MAP text encoding')
  const bytes=new Uint8Array(input)
  const fail=(at,message)=>{throw new Valve220SyntaxError(bytes,at,message)}
  const bom=bytes[0]===0xef&&bytes[1]===0xbb&&bytes[2]===0xbf
  if(bom&&legacy.has(encoding))fail(0,'The MAP has a UTF-8 BOM')
  const nul=bytes.indexOf(0)
  if(nul!==-1)fail(nul,'NUL is not supported in MAP source')
  if(encoding==='auto'||encoding==='utf-8'){
    try{utf8.decode(bytes);encoding='utf-8'}
    catch{
      if(bom||encoding==='utf-8')fail(0,'Invalid UTF-8 MAP source')
      encoding='windows-1252'
    }
  }
  const decoder=encoding==='utf-8'?utf8:new TextDecoder(encoding)
  const decode=(a,b)=>decoder.decode(bytes.subarray(a,b))
  let offset=bom?3:0, tokenCount=0, brushCount=0, faceCount=0
  let pending=null
  function scan(){
    while(offset<bytes.length){
      if(space(bytes[offset]))offset++
      else if(lineComment(bytes,offset)){
        while(offset<bytes.length&&bytes[offset]!==10&&bytes[offset]!==13)offset++
      }else break
    }
    if(offset===bytes.length)return {kind:'eof',start:offset,end:offset}
    const start=offset, byte=bytes[offset++]
    if(++tokenCount>L.tokens)fail(start,'Too many MAP tokens')
    let kind='atom', value
    if(byte===34){
      kind='quoted'
      while(offset<bytes.length&&bytes[offset]!==34){
        if(bytes[offset]===10||bytes[offset]===13)fail(start,'Unterminated quoted MAP field')
        if(offset-start>L.tokenBytes)fail(start,'MAP field is too long')
        offset++
      }
      if(offset===bytes.length)fail(start,'Unterminated quoted MAP field')
      value=decode(start+1,offset++)
    }else if(punctuation(byte)&&(byte!==123||delimiter(bytes[offset]))){
      kind=String.fromCharCode(byte)
    }else{
      // A mask name such as {FENCE is one atom, not a brush opener.
      while(!delimiter(bytes[offset])){
        if(offset-start>=L.tokenBytes)fail(start,'MAP field is too long')
        offset++
      }
      value=decode(start,offset)
    }
    if(value==='$include')fail(start,'External MAP includes are not supported')
    return {kind,value,start,end:offset}
  }
  const peek=()=>pending??(pending=scan())
  function take(kind,message){
    const t=peek()
    if(t.kind!==kind)fail(t.start,message??`Expected ${kind}`)
    pending=null
    return t
  }
  function num(name){
    const t=take('atom',`Expected numeric ${name}`)
    const value=Number(t.value)
    if(!scalar.test(t.value)||!Number.isFinite(value)||Math.abs(value)>1e8)fail(t.start,`Invalid numeric ${name}`)
    return {value,span:span(t.start,t.end)}
  }
  function vector(open,close,n,name){
    const a=take(open)
    const parts=Array.from({length:n},()=>num(name))
    const b=take(close)
    return {value:Object.freeze(parts.map(p=>p.value)),componentSpans:Object.freeze(parts.map(p=>p.span)),span:span(a.start,b.end)}
  }
  function face(){
    const at=peek().start
    if(++faceCount>L.faces)fail(at,'Too many MAP faces')
    const pts=Array.from({length:3},()=>vector('(',')',3,'plane coordinate'))
    const points=Object.freeze(pts.map(p=>p.value))
    const [a,b,c]=points
    const u=b.map((x,i)=>x-a[i]),v=c.map((x,i)=>x-a[i])
    if(!Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]))fail(at,'Collinear face points')
    const material=take(peek().kind==='quoted'?'quoted':'atom','Expected a brush material')
    if(!material.value||/[\u0000-\u0020\u007f]/u.test(material.value))fail(material.start,'Invalid brush material')
    const uAxis=vector('[',']',4,'texture U axis').value,vAxis=vector('[',']',4,'texture V axis').value
    // Rotation is retained even though GoldSrc takes the axes from the file.
    const rotation=num('texture rotation').value, sx=num('texture U scale').value,sy=num('texture V scale').value
    return Object.freeze({points,pointSpans:Object.freeze(pts.map(p=>p.span)),
      pointNumberSpans:Object.freeze(pts.map(p=>p.componentSpans)),material:material.value,
      materialSpan:span(material.start,material.end),materialQuoted:material.kind==='quoted',
      uAxis,vAxis,rotation,scale:Object.freeze([sx,sy]),span:span(at,offset)})
  }
  function brush(){
    const a=take('{')
    if(++brushCount>L.brushes)fail(a.start,'Too many MAP brushes')
    const faces=[]
    while(peek().kind!=='}'){
      if(faces.length>=L.facesPerBrush)fail(peek().start,'Too many faces in one MAP brush')
      faces.push(face())
    }
    const b=take('}')
    if(faces.length<4)fail(a.start,'A MAP brush needs at least four faces')
    return Object.freeze({faces:Object.freeze(faces),span:span(a.start,b.end)})
  }
  const entities=[]
  while(peek().kind!=='eof'){
    const a=take('{','Expected a Valve 220 entity')
    if(entities.length>=L.entities)fail(a.start,'Too many MAP entities')
    const properties=[],brushes=[]
    while(peek().kind!=='}'){
      if(peek().kind==='{'){brushes.push(brush());continue}
      const key=take('quoted','Expected a quoted entity key, a brush, or an entity close')
      if(properties.length>=L.propertiesPerEntity)fail(key.start,'Too many properties in one MAP entity')
      if(!key.value)fail(key.start,'Empty MAP entity key')
      const val=take('quoted','Expected a quoted entity value')
      properties.push(Object.freeze({key:key.value,value:val.value,keySpan:span(key.start+1,key.end-1),
        valueSpan:span(val.start+1,val.end-1),span:span(key.start,val.end)}))
    }
    const b=take('}')
    entities.push(Object.freeze({properties:Object.freeze(properties),brushes:Object.freeze(brushes),span:span(a.start,b.end)}))
  }
  const classname=entity=>entity.properties.findLast(p=>p.key==='classname')?.value
  if(!entities[0]||classname(entities[0])!=='worldspawn')fail(entities[0]?.span[0]??offset,'First MAP entity must be worldspawn')
  const versions=entities[0].properties.filter(p=>p.key==='mapversion')
  if(!versions.length||versions.some(p=>p.value!=='220'||p.span[0]>(entities[0].brushes[0]?.span[0]??Infinity)))
    fail(versions[0]?.span[0]??entities[0].span[0],'Expected worldspawn mapversion 220 before its brushes')
  for(const entity of entities.slice(1)){
    if(classname(entity)==='worldspawn')fail(entity.span[0],'Only the first entity can be worldspawn')
    const version=entity.properties.find(p=>p.key==='mapversion')
    if(version)fail(version.span[0],'MAP version is only supported in worldspawn')
  }
  const doc=Object.freeze({format:'valve220',encoding,hasUtf8Bom:bom,byteLength:bytes.length,entities:Object.freeze(entities)})
  documents.set(doc,bytes)
  return doc
}

function index(array,value) {
  if(!Number.isInteger(value)||value<0||value>=array.length)throw new RangeError('Invalid MAP node index')
  return array[value]
}
function valueBytes(doc,value){
  let bytes
  if(typeof value==='string'){
    if(value.length>L.tokenBytes)throw new RangeError('MAP property exceeds the field limit')
    if(/[\uD800-\uDFFF]/u.test(value))throw new TypeError('Ill-formed MAP text')
    if(doc.encoding!=='utf-8'&&/[^\x00-\x7f]/u.test(value))
      throw new TypeError('A non-ASCII legacy MAP edit requires explicitly encoded bytes')
    bytes=encoder.encode(value)
  }else if(value instanceof Uint8Array){
    if(value.length>L.tokenBytes)throw new RangeError('MAP property exceeds the field limit')
    bytes=new Uint8Array(value)
    if(doc.encoding==='utf-8')utf8.decode(bytes)
  }else throw new TypeError('Expected text or encoded MAP property bytes')
  if(bytes.length>L.tokenBytes)throw new RangeError('MAP property exceeds the field limit')
  if(bytes.some(b=>b===34||b<32&&b!==9||b===127)||same(bytes,encoder.encode('$include')))
    throw new TypeError('MAP property contains a quote, control byte or external include')
  return bytes
}

const checkMipName=name=>{
  if(typeof name!=='string'||!mipName.test(name))throw new TypeError('Expected a GoldSrc WAD texture name (up to 15 bytes)')
}
function validTuple(tuple,length){
  return Array.isArray(tuple)&&tuple.length===length&&Array.from(tuple).every(x=>Number.isFinite(x)&&Math.abs(x)<=1e8)
}
const encodedNumber=value=>encoder.encode(String(value))
function sourceBrush(brush,eol){
  const faces=brush.faces.map(face=>{
    checkMipName(face.material)
    if(!validTuple(face.uAxis,4)||!validTuple(face.vAxis,4)||!validTuple(face.scale,2)||
      !Number.isFinite(face.rotation)||Math.abs(face.rotation)>1e8)throw new TypeError('Invalid Valve 220 texture projection')
    const pts=face.points.map(point=>`( ${point.join(' ')} )`).join(' ')
    return `${pts} ${face.material} [ ${face.uAxis.join(' ')} ] [ ${face.vAxis.join(' ')} ] ${face.rotation} ${face.scale.join(' ')}`
  })
  return ['{',...faces,'}'].join(eol)
}
function appendLocation(bytes,entity){
  const close=entity.span[1]-1
  let start=close
  while(start>entity.span[0]&&(bytes[start-1]===9||bytes[start-1]===32))start--
  const afterNewline=bytes[start-1]===10||bytes[start-1]===13
  // Leave the closing brace's existing indentation in place. Inline closes
  // keep their spaces, with one new line inserted before the new block.
  const at=afterNewline?start:close
  let line=at-1
  while(line>=entity.span[0]&&bytes[line]!==10&&bytes[line]!==13)line--
  if(line<entity.span[0])line=bytes.findIndex(b=>b===10||b===13)
  const eol=(bytes[line]===10&&bytes[line-1]===13)||(bytes[line]===13&&bytes[line+1]===10)
    ? '\r\n':bytes[line]===13?'\r':'\n'
  return {at,eol,prefix:afterNewline?'':eol}
}

/**
 * Export the original bytes or change specific indexed nodes. Property edits
 * address individual occurrences so duplicate keys are never collapsed.
 * Edits: {kind:'property',entity,property,value} or
 *        {kind:'material',entity,brush,face,material},
 *        {kind:'brush-points',entity,brush,points:[facePoints,...]},
 *        {kind:'append-brush',entity,brush:newBrush}.
 * For a moved/resized brush, only changed source coordinate numbers are
 * replaced (no UV or trivia changes). Added brushes are canonical Valve 220.
 * Appending is supported on worldspawn or an existing brush entity.
 * Offsets are deliberately not accepted as edit input.
 */
export function writeValve220Map(doc,edits=[]) {
  const bytes=documents.get(doc)
  if(!bytes)throw new TypeError('Expected a parsed Valve 220 MAP')
  if(!Array.isArray(edits)||edits.length>L.edits)throw new RangeError('Too many MAP edits')
  const patches=[]
  const seen=new Set()
  const brushEdits=new Set(), appends=new Map()
  let size=bytes.length,geometryEdits=0,geometryFaces=0
  function patch(target,data){
    const [start,end]=target
    if(seen.has(start))throw new TypeError('A MAP node cannot be edited twice in one export')
    seen.add(start)
    if(same(data,bytes.subarray(start,end)))return
    size+=data.length-end+start
    patches.push({start,end,data})
  }
  function checkGeometry(faces) {
    if(!Array.isArray(faces)||faces.length<4||faces.length>64)throw new RangeError('Invalid MAP geometry face count')
    geometryFaces+=faces.length
    if(++geometryEdits>L.geometryEdits||geometryFaces>L.geometryFaces)throw new RangeError('Too many MAP geometry edits')
    intersectBrush({faces:Array.from(faces)})
  }
  for(const edit of edits){
    const entity=index(doc.entities,edit.entity)
    let target,data
    if(edit.kind==='property'){
      const property=index(entity.properties,edit.property)
      if(property.key==='mapversion'||property.key==='classname'&&edit.entity===0)throw new TypeError('Cannot change MAP format or the worldspawn class')
      target=property.valueSpan
      data=valueBytes(doc,edit.value)
      if(property.key==='classname'&&same(data,encoder.encode('worldspawn')))throw new TypeError('Only the first entity can be worldspawn')
    }else if(edit.kind==='material'){
      const face=index(index(entity.brushes,edit.brush).faces,edit.face)
      const name=edit.material
      checkMipName(name)
      target=face.materialSpan
      data=encoder.encode(face.materialQuoted?`"${name}"`:name)
    }else if(edit.kind==='brush-points'){
      const brush=index(entity.brushes,edit.brush)
      if(brushEdits.has(brush))throw new TypeError('A MAP brush cannot be edited twice in one export')
      brushEdits.add(brush)
      const points=edit.points
      if(!Array.isArray(points)||points.length!==brush.faces.length)throw new TypeError('Face count must match the source brush')
      checkGeometry(Array.from(points,facePoints=>({points:facePoints})))
      brush.faces.forEach((face,i)=>{
        for(let j=0;j<3;j++)for(let k=0;k<3;k++){
          const value=points[i][j][k]
          if(value!==face.points[j][k])patch(face.pointNumberSpans[j][k],encodedNumber(value))
        }
      })
      continue
    }else if(edit.kind==='append-brush'){
      if(edit.entity!==0&&!entity.brushes.length)throw new TypeError('Cannot append a brush to a point entity')
      checkGeometry(edit.brush?.faces)
      if(!appends.has(entity))appends.set(entity,{...appendLocation(bytes,entity),blocks:[]})
      const location=appends.get(entity)
      location.blocks.push(sourceBrush(edit.brush,location.eol))
      continue
    }else throw new TypeError('Unknown MAP edit kind')
    patch(target,data)
  }
  for(const {at,prefix,eol,blocks} of appends.values())
    patch([at,at],encoder.encode(prefix+blocks.join(eol)+eol))
  if(size>L.bytes)throw new RangeError('Edited MAP exceeds the output size limit')
  if(!patches.length)return bytes.slice()
  patches.sort((a,b)=>a.start-b.start)
  const result=new Uint8Array(size)
  let src=0,dst=0
  for(const p of patches){
    result.set(bytes.subarray(src,p.start),dst)
    dst+=p.start-src
    result.set(p.data,dst)
    dst+=p.data.length
    src=p.end
  }
  result.set(bytes.subarray(src),dst)
  // New structural tokens may cross aggregate parser limits. Never emit a
  // partially applicable addition or a document this importer cannot reopen.
  if(appends.size)parseValve220Map(result,{encoding:doc.encoding})
  return result
}
