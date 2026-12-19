const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const vec = (v) => v?.length === 3 && Array.from(v).every(Number.isFinite);
const unit = (v) => {
  const d = Math.hypot(...v);
  return d > 1e-6 ? Array.from(v,x=>x/d) : null;
};
function affine(out, i, a, j, b, k) {
  for (let c=0;c<4;c++) {
    for(let r=0;r<3;r++) {
      out[i+4*c+r] = a[j+r]*b[k+4*c]+a[j+4+r]*b[k+4*c+1]+a[j+8+r]*b[k+4*c+2]+(c===3?a[j+12+r]:0);
    }
    out[i+4*c+3] = c===3?1:0;
  }
}
function basis(v) {
  if(v?.length!==3 || !v.every(vec)) return null;
  const x = unit(v[0]);
  if(!x) return null;
  const y = unit(Array.from(v[1],(n,i)=>n-dot(x,v[1])*x[i]));
  const zHint = unit(v[2]);
  if(!y || !zHint) return null;
  const z = cross(x,y);
  // Invalid, near-degenerate, or mirrored axes cannot be a rigid orientation.
  return dot(z,zHint)>0.5 ? [x,y,z] : null;
}
const fileFrame = (anchor) => {
  const origin = vec(anchor?.origin) ? anchor.origin : [0,0,0];
  const [x,y,z] = basis(anchor?.vectors) ?? [[1,0,0],[0,1,0],[0,0,1]];
  return new Float32Array([...x,0,...y,0,...z,0,...origin,1]);
};
const rigidInverse = (m) => {
  const x=[m[0],m[1],m[2]],y=[m[4],m[5],m[6]],z=[m[8],m[9],m[10]],p=[m[12],m[13],m[14]];
  return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,p),-dot(y,p),-dot(z,p),1]);
};
function worldFrame(model, pose, selection) {
  const {kind,index} = selection ?? {};
  const anchor = kind==='attachment' ? model.attachments?.[index] : null;
  const bone = kind==='bone' ? index : anchor?.bone;
  if(!Number.isSafeInteger(bone) || bone<0 || bone>=model.bones.length || !(pose instanceof Float32Array) || pose.length<(bone+1)*16) {
    throw new RangeError('Select a valid posed bone or attachment.');
  }
  const out = new Float32Array(16);
  affine(out,0,pose,bone*16,fileFrame(anchor),0);
  return out;
}
/**
 * A rigid editor preview, not GoldSrc's separate bone-name merge used by
 * stock player held models. The host frame follows the sampled Studio pose.
 * An optional prop-side anchor aligns its frame with the host frame.
 */
export function createStudioPropMount(prop, propPose, propAnchor = null) {
  if (!(propPose instanceof Float32Array) || propPose.length !== prop.bones.length*16) {
    throw new TypeError('Expected sampled prop pose.');
  }
  const inverse = propAnchor ? rigidInverse(worldFrame(prop,propPose,propAnchor)) : null;
  const matrices = new Float32Array(propPose.length);
  const alignment = new Float32Array(16);
  return {
    update(host,hostPose,hostAnchor) {
      const frame = worldFrame(host,hostPose,hostAnchor);
      if(inverse) affine(alignment,0,frame,0,inverse,0);
      for(let i=0;i<propPose.length;i+=16) affine(matrices,i,inverse?alignment:frame,0,propPose,i);
      return {frame,matrices};
    },
  };
}
