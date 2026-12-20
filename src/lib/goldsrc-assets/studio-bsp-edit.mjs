import { BSP_MAX_BYTES,isBspPlayerSpawn } from './studio-bsp.mjs';
import { BSP_POINT_BATCH_LIMIT,normalizePointField,pointBatchFields,pointEditableFields } from './studio-bsp-point-fields.mjs';

export const BSP_ENTITY_EDIT_MAX=8*1024*1024;
const HEADER=4+15*8;
const fail=message=>{throw Error('BSP entity editor: '+message);};
function bounds(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length<HEADER || bytes.length>BSP_MAX_BYTES) fail('invalid BSP size');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if (view.getInt32(0,true)!==30) fail('only GoldSrc BSP v30 is supported');
  const ranges=Array.from({length:15},(_,i)=>{
    const start=view.getInt32(4+8*i,true),size=view.getInt32(8+8*i,true);
    if(start<0||size<0||start>bytes.length-size||size&&start<HEADER) fail('invalid lump range');
    return [start,size];
  });
  const [offset,length]=ranges[0];
  if (!length||length>BSP_ENTITY_EDIT_MAX) fail('invalid entity lump size');
  if (ranges.slice(1).some(([start,size])=>size&&start<offset+length&&offset<start+size))
    fail('entity lump overlaps another BSP lump');
  return [offset,length];
}
export function readEditableBspEntities(bytes) {
  const [offset,length]=bounds(bytes);
  const lump=bytes.subarray(offset,offset+length), zero=lump.indexOf(0);
  if (zero>=0 && lump.subarray(zero).some(byte=>byte!==0)) fail('unexpected bytes after entity text terminator');
  let raw='';
  const end=zero<0?length:zero;
  for(let i=0;i<end;i+=8192) raw+=String.fromCharCode(...lump.subarray(i,Math.min(end,i+8192)));
  readRows(raw);
  return raw;
}
function readRows(raw) {
  if(typeof raw!=='string'||raw.length>=BSP_ENTITY_EDIT_MAX||/[^\x01-\xff]/.test(raw)) fail('invalid entity text');
  const rows=[];let i=0,count=0;
  function token() {
    while(i<raw.length) {
      if(raw.charCodeAt(i)<=32) {i++;continue;}
      if(raw[i]==='/'&&raw[i+1]==='/') {const end=raw.indexOf('\n',i+2);i=end<0?raw.length:end+1;continue;}
      break;
    }
    if(i===raw.length)return null;
    const start=i++, first=raw[start];
    if(first==='{'||first==='}')return {br:first,start,end:i};
    if(first==='"') {
      const stop=raw.indexOf('"',i);
      if(stop<0||stop-i>65536)fail('invalid quoted value');
      const value=raw.slice(i,stop);i=stop+1;return {value,start,end:i};
    }
    while(i<raw.length&&raw.charCodeAt(i)>32&&raw[i]!=='{'&&raw[i]!=='}')i++;
    if(i-start>65536)fail('oversized entity field');
    return {value:raw.slice(start,i),start,end:i};
  }
  for(let begin;(begin=token());) {
    if(begin.br!=='{'||rows.length>=32768)fail('invalid entity record count or opening brace');
    let classname='',closing;
    const pairs=[];
    for(;;) {
      const key=token();
      if(key?.br==='}') {closing=key;break;}
      const val=token();
      if(key?.value==null||val?.value==null||++count>240000||pairs.length>=8192)fail('invalid entity fields');
      // Match the viewer/game's exact engine key casing for classname.
      if(key.value==='classname')classname=val.value;
      pairs.push([key,val]);
    }
    rows.push({start:begin.start,end:closing.end,close:closing.start,classname,pairs});
  }
  if(!rows.length||rows[0].classname.toLowerCase()!=='worldspawn') fail('first entity must be worldspawn');
  return rows;
}
function vec(value,max,label) {
  if(!Array.isArray(value)||value.length!==3||!value.every(v=>Number.isFinite(v)&&Math.abs(v)<=max))fail('invalid '+label);
  return value.map(v=>Number(v.toFixed(5))).join(' ');
}
function splice(raw,start,end,text) {return raw.slice(0,start)+text+raw.slice(end);}
function applyTransform(raw,row,origin,angles) {
  const replacements=[],add=[];
  function set(key,value,always) {
    const matches=row.pairs.filter(([field])=>field.value===key);
    if(always && !matches.some(([field])=>field.value===key))add.push('"'+key+'" "'+value+'"\n');
    for(const [,existing] of matches) replacements.push([existing.start,existing.end,'"'+value+'"']);
  }
  if(origin) set('origin',vec(origin,1048576,'origin'),true);
  if(angles) {
    set('angles',vec(angles,360000,'angles'),true);
    // A legacy angle can override the vector when key order differs.
    for(const [key,val] of row.pairs)if(key.value==='angle')replacements.push([key.start,val.end,'']);
  }
  if(add.length)replacements.push([row.close,row.close,'\n'+add.join('')]);
  replacements.sort((a,b)=>b[0]-a[0]);
  for(const [start,end,text] of replacements)raw=splice(raw,start,end,text);
  return raw;
}
export function changeBspSpawn(raw,action) {
  const rows=readRows(raw);
  const {type,index,origin,angles,classname}=action;
  let next, selection=index;
  if(type==='add') {
    if(typeof classname!=='string'||!isBspPlayerSpawn(classname))fail('not a supported player spawn class');
    next=raw+'\n{\n"classname" "'+classname+'"\n"origin" "'+vec(origin,1048576,'origin')+
      '"\n"angles" "'+vec(angles??[0,0,0],360000,'angles')+'"\n}\n';
    selection=rows.length;
  } else {
    const row=rows[index];
    if(!row||index===0||!isBspPlayerSpawn(row.classname))fail('select a player spawn');
    if(type==='delete'){next=splice(raw,row.start,row.end,'');selection=-1;}
    else if(type==='set')next=applyTransform(raw,row,origin,angles);
    else if(type==='clone') {
      // Preserve every original field and byte unrelated to an optional transform.
      next=raw+'\n'+raw.slice(row.start,row.end)+'\n';selection=rows.length;
      if(origin||angles)next=applyTransform(next,readRows(next).at(-1),origin,angles);
    } else fail('unknown edit');
  }
  readRows(next);
  return {raw:next,selection};
}
function pointRow(row,index) {
  return {index,classname:row.classname,fields:row.pairs.map(([k,v])=>[k.value,v.value])};
}
function pointReplacements(row,current,updates) {
  const replacements=[],touched=new Set();
  for(const [key,value] of updates) {
    const descriptor=current.get(key);
    if(!descriptor||touched.has(key))fail('select an existing editable FGD property');
    touched.add(key);
    if(value===descriptor.value)continue;
    const next=normalizePointField(descriptor,value);
    const [,token]=row.pairs.find(([field])=>field.value===key);
    replacements.push([token.start,token.end,'"'+next+'"']);
  }
  return replacements;
}
function replacePointValues(raw,replacements) {
  if(!replacements.length)return raw;
  replacements.sort((a,b)=>a[0]-b[0]);
  const parts=[];
  let previous=0;
  for(const [start,end,value] of replacements){
    parts.push(raw.slice(previous,start),value);
    previous=end;
  }
  parts.push(raw.slice(previous));
  const next=parts.join('');
  readRows(next);
  return next;
}
export function changeBspPointFields(raw,index,definition,updates) {
  const row=readRows(raw)[index];
  if(!row||!Array.isArray(updates)||!updates.length||updates.length>64)fail('invalid point-property edit');
  const current=new Map(pointEditableFields(pointRow(row,index),definition).map(field=>[field.key,field]));
  return {raw:replacePointValues(raw,pointReplacements(row,current,updates)),selection:index};
}
export function changeBspPointClassField(raw,index,definition,key,value,expectedCount) {
  const rows=readRows(raw), selected=rows[index];
  if(!selected || !Number.isInteger(expectedCount) || expectedCount<2 || expectedCount>BSP_POINT_BATCH_LIMIT)
    fail('select an exact point class with 2 to '+BSP_POINT_BATCH_LIMIT+' entities');
  const classname=selected.classname;
  const members=[];
  for(let i=0;i<rows.length;i++){
    if(rows[i].classname!==classname)continue;
    if(members.length===expectedCount)fail('the exact class size changed');
    members.push(pointRow(rows[i],i));
  }
  if(members.length!==expectedCount)fail('the exact class size changed');
  const overview=pointBatchFields(members,classname,definition);
  if(!overview.fields.some(field=>field.key===key))fail('choose a property editable on every matching entity');
  const replacements=[];
  for(const point of members){
    const current=new Map(pointEditableFields(point,definition).map(field=>[field.key,field]));
    replacements.push(...pointReplacements(rows[point.index],current,[[key,value]]));
  }
  return {raw:replacePointValues(raw,replacements),selection:index};
}
export function writeEditedBspEntities(original,raw) {
  const [offset,length]=bounds(original);
  readRows(raw);
  const size=raw.length+1;
  // Do not move any geometry, visibility, lighting, texture or extension
  // offset. Reuse the old interval if it fits; otherwise append aligned text.
  const reuse=size<=length, target=reuse?offset:(original.length+3)&~3;
  const total=reuse?original.length:target+size;
  if(total>BSP_MAX_BYTES)fail('edited BSP exceeds the file size limit');
  const copy=new Uint8Array(total);copy.set(original);
  if(reuse)copy.fill(0,offset,offset+length);
  for(let i=0;i<raw.length;i++)copy[target+i]=raw.charCodeAt(i);
  const view=new DataView(copy.buffer);
  view.setInt32(4,target,true);view.setInt32(8,size,true);
  return copy;
}
