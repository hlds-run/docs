/**
 * Original, procedurally authored survey robot. Geometry, indexed textures, skeleton
 * and animations are constructed here; no game model, SDK art or HLAM assets.
 * The demo is a normal binary Studio v10 file and travels through the same parser.
 */
class Writer {
  data=new Uint8Array(64*1024); view=new DataView(this.data.buffer); used=0;
  alloc(n,align=4) {
    const at=Math.ceil(this.used/align)*align;this.used=at+n;
    if(this.used>this.data.length) {
      const buf=new Uint8Array(Math.max(this.used,this.data.length*2));buf.set(this.data);this.data=buf;this.view=new DataView(buf.buffer);
    }
    return at;
  }
  int(p,v){this.view.setInt32(p,v,true);}
  short(p,v){this.view.setInt16(p,v,true);}
  ushort(p,v){this.view.setUint16(p,v,true);}
  float(p,v){this.view.setFloat32(p,v,true);}
  vec(p,a){a.forEach((v,i)=>this.float(p+4*i,v));}
  str(p,s){for(let i=0;i<s.length;i++)this.data[p+i]=s.charCodeAt(i);}
  table(header,n,size){const p=this.alloc(n*size);this.int(header,n);this.int(header+4,p);return p;}
}
const edges=[
  [[0,4,6,2],[-1,0,0]],[[1,3,7,5],[1,0,0]],[[0,1,5,4],[0,-1,0]],
  [[2,6,7,3],[0,1,0]],[[0,2,3,1],[0,0,-1]],[[4,5,7,6],[0,0,1]]
];
function parts() {return {vs:[],ns:[],faces:new Map()};}
function face(g,material,indices,normal,bone) {
  const ni=g.ns.push({v:normal,b:bone})-1;
  if(!g.faces.has(material))g.faces.set(material,[]);
  g.faces.get(material).push({indices,ni});
}
function box(g,lo,hi,bone,material) {
  const start=g.vs.length;
  for(let i=0;i<8;i++)g.vs.push({v:lo.map((x,j)=>i&(1<<j)?hi[j]:x),b:bone});
  for(const [corners,n] of edges) face(g,material,corners.map(i=>start+i),n,bone);
}
function ring(g,cx,cy,zmin,zmax,radius,bone,material,steps=8) {
  const start=g.vs.length;
  for(const z of [zmin,zmax])for(let i=0;i<steps;i++){
    const a=2*Math.PI*i/steps;g.vs.push({v:[cx+radius*Math.cos(a),cy+radius*Math.sin(a),z],b:bone});
  }
  for(let i=0;i<steps;i++){
    const j=(i+1)%steps,a=2*Math.PI*(i+0.5)/steps;
    face(g,material,[start+i,start+j,start+steps+j,start+steps+i],[Math.cos(a),Math.sin(a),0],bone);
  }
  const cap=Array.from({length:steps},(_,i)=>start+i);
  face(g,material,cap.slice().reverse(),[0,0,-1],bone);face(g,material,cap.map(i=>i+steps),[0,0,1],bone);
}
function writeGeom(w,p,name,g) {
  w.str(p,name);w.float(p+68,45);
  const items=[...g.faces].sort(([a],[b])=>a-b);
  const meshes=w.table(p+72,items.length,20);
  for(const [at,list] of [[80,g.vs],[92,g.ns]]) {
    w.int(p+at,list.length);const bones=w.alloc(list.length),points=w.alloc(list.length*12);
    w.int(p+at+4,bones);w.int(p+at+8,points);
    list.forEach((item,i)=>{w.data[bones+i]=item.b;w.vec(points+i*12,item.v);});
  }
  let firstNormal=0;
  items.forEach(([skin,list],i)=>{
    const m=meshes+i*20,tri=list.reduce((n,f)=>n+f.indices.length-2,0),words=list.reduce((n,f)=>n+2+8*f.indices.length,2);
    const cmd=w.alloc(words);w.int(m,tri);w.int(m+4,cmd);w.int(m+8,skin);w.int(m+12,list.length);w.int(m+16,firstNormal);firstNormal+=list.length;
    let at=cmd;
    list.forEach(({indices,ni},k)=>{
      const strip=indices.length===4 && k%2===0;
      // Encode native Studio (clockwise) winding, preserving each corner's UV.
      const reversed=indices.map((_,j)=>(indices.length-j)%indices.length);
      const order=strip?[reversed[0],reversed[1],reversed[3],reversed[2]]:reversed;
      w.short(at,strip?indices.length:-indices.length);at+=2;
      for(const j of order) {
        const st=indices.length===4?[[1,1],[15,1],[15,15],[1,15]][j]:
          [Math.round(8+7*Math.cos(j*2*Math.PI/indices.length)),Math.round(8+7*Math.sin(j*2*Math.PI/indices.length))];
        w.short(at,indices[j]);w.short(at+2,ni);w.short(at+4,st[0]);w.short(at+6,st[1]);at+=8;
      }
    });
    w.short(at,0);
  });
}
function texture(w,o,name,kind) {
  w.str(o,name);w.int(o+68,16);w.int(o+72,16);const data=w.alloc(256+768);w.int(o+76,data);
  const paint=(i,c)=>c.forEach((v,k)=>w.data[data+256+3*i+k]=v);
  for(let i=0;i<256;i++)paint(i,[i,i,i]);
  if(kind===0 || kind===3) {
    const a=kind===0?[24,117,127]:[131,116,94],b=kind===0?[32,64,77]:[68,77,83];
    for(let i=0;i<32;i++) { const scale=0.68+i/42;paint(160+i,a.map(c=>Math.round(c*scale)));paint(192+i,b.map(c=>Math.round(c*scale))); }
  } else if(kind===1) {paint(1,[50,54,57]);paint(2,[226,158,56]);paint(3,[255,190,84]);}
  else {paint(1,[14,35,42]);paint(2,[69,223,203]);paint(3,[162,253,228]);}
  for(let y=0;y<16;y++)for(let x=0;x<16;x++) {
    const border=(x<2||y<2||x>13||y>13),pattern=(x+y)%11===0;
    w.data[data+y*16+x]=kind===0||kind===3?(border?207:173+(pattern?8:0)):
      kind===1?(border?1:((x+y)%8<2?3:2)):(border?1:(y===7||x===4||x===11?3:2));
  }
}
function writeMotion(w,seq,{name,frames,fps,blends,channels,events}) {
  w.str(seq,name);w.float(seq+32,fps);w.int(seq+36,frames>1?1:0);w.int(seq+56,frames);
  w.vec(seq+96,[-12,-15,0]);w.vec(seq+108,[14,22,39]);
  w.int(seq+120,blends);w.int(seq+128,blends>1?32:0);w.float(seq+136,-50);w.float(seq+144,50);
  const ev=w.table(seq+48,events.length,76);
  events.forEach(([frame,id,option],i)=>{const a=ev+76*i;w.int(a,frame);w.int(a+4,id);w.str(a+12,option);});
  const base=w.alloc(blends*5*12);w.int(seq+124,base);
  for(let blend=0;blend<blends;blend++)for(const [bone,axis,fn] of channels) {
    const rec=base+12*(blend*5+bone),track=w.alloc(2+2*frames,2);
    w.ushort(rec+axis*2,track-rec);w.data[track]=frames;w.data[track+1]=frames;
    for(let f=0;f<frames;f++)w.short(track+2+f*2,Math.round(fn(f,blend)/0.001));
  }
}
export function createStudioDemo() {
  const w=new Writer(),h=w.alloc(244);w.str(h,'IDST');w.int(4,10);w.str(8,'survey-bot.mdl');
  w.vec(76,[0,0,25]);for(const at of [88,112]) {w.vec(at,[-12,-15,0]);w.vec(at+12,[14,22,39]);}
  const defs=[['base',-1,[0,0,0]],['scanner',0,[0,0,18]],['antenna',1,[-2,0,8]],['arm',0,[0,8,14]],['probe',3,[0,8,0]]];
  const bones=w.table(140,defs.length,112);
  defs.forEach(([name,parent,pos],i)=>{
    const p=bones+i*112;w.str(p,name);w.int(p+32,parent);for(let j=0;j<6;j++){w.int(p+40+j*4,-1);w.float(p+88+j*4,0.001);}w.vec(p+64,pos);
  });
  const control=w.table(148,1,24);w.int(control,2);w.int(control+4,32);w.float(control+8,-50);w.float(control+12,50);w.int(control+16,128);
  w.int(bones+2*112+40+5*4,0);
  const hb=w.table(156,3,32);
  [[0,[-9,-9,0],[9,9,16]],[1,[-7,-9,-1],[9,9,7]],[4,[-3,-2,-4],[3,4,4]]].forEach(([b,lo,hi],i)=>{
    const p=hb+32*i;w.int(p,b);w.int(p+4,i+1);w.vec(p+8,lo);w.vec(p+20,hi);
  });
  const seq=w.table(164,3,176),groups=w.table(172,1,104);
  w.str(groups,'default');
  const cycle=(i,n)=>2*Math.PI*i/(n-1);
  writeMotion(w,seq,{name:'scan',frames:41,fps:20,blends:1,channels:[
    [1,5,f=>0.92*Math.sin(cycle(f,41))],[2,4,f=>0.25*Math.sin(cycle(f,41)*2)],
    [3,3,f=>0.40+0.40*Math.sin(cycle(f,41))],[4,3,f=>-0.18*Math.sin(cycle(f,41))]],events:[[10,1000,'scan_left'],[30,1001,'scan_right']]});
  writeMotion(w,seq+176,{name:'calibrate',frames:25,fps:16,blends:2,channels:[
    [1,5,(f,b)=>Math.sin(cycle(f,25))*0.25+(b?0.65:-0.65)],[2,3,f=>0.45*Math.sin(cycle(f,25))],[3,3,f=>0.75*Math.sin(cycle(f,25))]],events:[]});
  writeMotion(w,seq+2*176,{name:'rest',frames:1,fps:1,blends:1,channels:[],events:[]});
  const tx=w.table(180,4,80);
  ['Remap1_160_191_223.bmp','hazard.bmp','glass.bmp','sand.bmp'].forEach((n,i)=>texture(w,tx+80*i,n,i));
  w.int(188,w.view.getInt32(tx+76,true));w.int(192,3);w.int(196,2);
  const sk=w.alloc(12);w.int(200,sk);[0,1,2,3,1,2].forEach((v,i)=>w.short(sk+i*2,v));
  const bp=w.table(204,2,76),body=parts();
  box(body,[-8,-7,4],[8,7,13],0,0);
  for(const y of [-7,7]){
    box(body,[-10,y-2,0],[10,y+2,4],0,0);
    for(const x of [-7,0,7])box(body,[x-1.6,y-2.25,0],[x+1.6,y+2.25,2.1],0,1);
  }
  ring(body,0,0,12,16,6.0,0,1);ring(body,0,0,16,18.3,4.6,0,0);
  box(body,[-6.5,-8,0],[6.5,8,7.2],1,0);
  box(body,[6.5,-7.2,0.8],[7.15,7.2,6.3],1,1);
  box(body,[7.14,-5.7,1.7],[7.5,-0.6,5.6],1,2);
  box(body,[7.14,0.6,1.7],[7.5,5.7,5.6],1,2);
  box(body,[-1.3,-1,-1.7],[1.3,8.5,1.7],3,1);
  box(body,[-2.2,-1.5,-3],[2.2,3.8,3],4,0);
  box(body,[2.2,0,-1.5],[2.45,3,1.5],4,2);
  const baseModels=w.alloc(112);w.str(bp,'chassis');w.int(bp+64,1);w.int(bp+68,1);w.int(bp+72,baseModels);
  writeGeom(w,baseModels,'survey-body',body);
  const opt=w.alloc(224);w.str(bp+76,'sensor array');w.int(bp+140,2);w.int(bp+144,1);w.int(bp+148,opt);
  const aerial=parts();ring(aerial,0,0,-1,1,3,2,1);ring(aerial,0,0,1,8,.75,2,0);
  box(aerial,[-1,-5.5,6.5],[1,5.5,9.1],2,0);
  for(const y of [-4,0,4])box(aerial,[1,y-.55,7],[1.2,y+.55,8.7],2,2);
  writeGeom(w,opt,'sweep-array',aerial);writeGeom(w,opt+112,'none',parts());
  const a=w.table(212,1,88);w.str(a,'lens');w.int(a+36,1);w.vec(a+40,[7.5,0,3.5]);
  w.vec(a+52,[1,0,0]);w.vec(a+64,[0,1,0]);w.vec(a+76,[0,0,1]);
  w.int(72,w.used);return w.data.slice(0,w.used);
}

