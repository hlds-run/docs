const editableTypes=new Set(['string','integer','float','choices','flags','color255','color1','target_source','target_destination']);
const restricted=new Set(['classname','model','origin','angles','angle','killtarget']);
const linkKeys=new Set(['target','targetname']);
const decimal=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const maxFields=64;

export function pointEditableFields(entity,definition) {
  if (!entity || entity.index===0 || entity.classname.toLowerCase()==='worldspawn' || definition?.kind!=='point' ||
      definition.name.toLowerCase()!==entity.classname.toLowerCase() ||
      entity.fields.some(([key,value])=>key.toLowerCase()==='model' && value.trim().startsWith('*'))) return [];
  const counts=new Map();
  for(const [key] of entity.fields)counts.set(key.toLowerCase(),(counts.get(key.toLowerCase())??0)+1);
  const fields=[];
  for(const [key,value] of entity.fields) {
    const name=key.toLowerCase(),descriptor=definition.keys.get(name);
    if(!descriptor||descriptor.io||descriptor.readOnly||counts.get(name)!==1||restricted.has(name)||!editableTypes.has(descriptor.type)||
       descriptor.alternateTypes?.length)continue;
    if((descriptor.type==='target_source'||descriptor.type==='target_destination')&&!linkKeys.has(name))continue;
    fields.push({key,value,type:descriptor.type,label:descriptor.displayName,options:descriptor.options,description:descriptor.description});
    if(fields.length>=maxFields)break;
  }
  return fields;
}
export const BSP_POINT_BATCH_LIMIT=32;

export function pointBatchFields(entities,classname,definition) {
  const members=[];
  let count=0;
  if(definition?.kind==='point' && classname) for(const row of entities) {
    if(row.classname!==classname)continue;
    count++;
    if(count<=BSP_POINT_BATCH_LIMIT)members.push(row);
  }
  if(count<2 || count>BSP_POINT_BATCH_LIMIT)return {count,fields:[]};
  const rows=members.map(row=>new Map(pointEditableFields(row,definition).map(field=>[field.key,field])));
  const fields=[];
  for(const [key,field] of rows[0]) {
    const candidates=rows.map(row=>row.get(key));
    if(candidates.some(other=>other?.type!==field.type))continue;
    fields.push({...field,mixed:candidates.some(other=>other.value!==field.value)});
  }
  return {count,fields};
}

export function normalizePointField(field,value) {
  if(typeof value!=='string' || value.length>1024 || /["\x00-\x1f\x7f]|[^\x20-\xff]/.test(value))
    throw Error('Use up to 1,024 single-line Latin-1 characters without quotes.');
  if(field.type==='string'||field.type==='target_source'||field.type==='target_destination')return value;
  if(field.type==='choices') {
    if(field.options.some(option=>option.value===value))return value;
    throw Error('Choose a value listed in the FGD.');
  }
  if(field.type==='integer'||field.type==='flags') {
    const n=Number(value);
    const min=-2147483648,max=field.type==='flags'?4294967295:2147483647;
    if(!/^-?\d{1,10}$/.test(value)||!Number.isInteger(n)||n<min||n>max)throw Error('Use a valid 32-bit whole number.');
    return String(n);
  }
  if(field.type==='float') {
    const n=Number(value);
    if(!decimal.test(value)||!Number.isFinite(n)||Math.abs(n)>1e8)throw Error('Use a finite number within ±100,000,000.');
    return value;
  }
  if(field.type==='color255'||field.type==='color1') {
    const parts=value.trim().split(/\s+/);
    const max=field.type==='color255'?255:1;
    const intensity=field.key==='_light'&&max===255&&parts.length===4?parts.pop():null;
    if(intensity!==null&&(!decimal.test(intensity)||Number(intensity)<0||Number(intensity)>65535))
      throw Error('Use a light intensity from 0 to 65,535.');
    if(parts.length!==3||!parts.every(part=>decimal.test(part)&&Number(part)>=0&&Number(part)<=max&&(max===1||Number.isInteger(Number(part)))))
      throw Error('Use three color channels from 0 to '+max+'.');
    return intensity===null?parts.join(' '):[...parts,intensity].join(' ');
  }
  throw Error('This FGD field type is read-only.');
}
function lastField(entity,key) {
  for(let i=entity.fields.length-1;i>=0;i--)if(entity.fields[i][0]===key)return entity.fields[i][1];
  return '';
}
export function bspLiteralTargetLinks(entities,selected,limit=24) {
  const target=lastField(selected,'target'), targetname=lastField(selected,'targetname');
  const outgoing={name:target,total:0,rows:[]},incoming={name:targetname,total:0,rows:[]};
  for(const row of entities) {
    const record=(bucket)=>{
      bucket.total++;
      if(bucket.rows.length<limit)bucket.rows.push({index:row.index,classname:row.classname,self:row.index===selected.index});
    };
    if(target&&lastField(row,'targetname')===target)record(outgoing);
    if(targetname&&lastField(row,'target')===targetname)record(incoming);
  }
  return {outgoing,incoming};
}
