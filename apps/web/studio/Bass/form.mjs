import * as T from 'three'

export const V = T.Vector3
const Z = [0,0,1]
const colours = new Map()
const {PI, sin, cos, hypot} = Math

// Indexed batches keep the fittings together by finish, with independently
// authored normals on the machined edges. Coordinates are local to each part.
export function batch(parent, name, material, unit, offset=[0,0,0]) {
  const p=[], n=[], indices=[], coloursRGB=[], uv=[]
  function vertex(x,y,z,nx,ny,nz,colour,tex) {
    const i=p.length/3
    p.push((x+offset[0])*unit,(y+offset[1])*unit,(z+offset[2])*unit)
    const inv=1/(hypot(nx,ny,nz)||1)
    n.push(nx*inv,ny*inv,nz*inv)
    if(material.vertexColors) {
      if(!colours.has(colour)) colours.set(colour,new T.Color(colour))
      const c=colours.get(colour)
      coloursRGB.push(c.r,c.g,c.b)
    }
    if(tex) uv.push(tex[0]/2048,1-tex[1]/2048)
    return i
  }
  function join(a,b,flip=false,open=false) {
    if(flip) [a,b]=[b,a]
    for(let i=0;i<(open?a.length-1:a.length);i++) {
      const j=(i+1)%a.length
      if(a[i]!==a[j]) indices.push(a[i],a[j],b[j])
      if(b[j]!==b[i]) indices.push(a[i],b[j],b[i])
    }
  }
  function finish(){
    const g=new T.BufferGeometry()
    for(const [key,data,size] of [['position',p,3],['normal',n,3],['color',coloursRGB,3],['uv',uv,2]]) {
      if(data.length) g.setAttribute(key,new T.Float32BufferAttribute(data,size))
    }
    g.setIndex(indices)
    const mesh=new T.Mesh(g,material)
    mesh.name=name
    mesh.castShadow=mesh.receiveShadow=true
    parent.add(mesh)
    return mesh
  }
  return {vertex,join,indices,finish}
}

// Outline paths are in the face plane. Smooth through the measured landmarks,
// and use circular corners on manufactured parts.
export function contour(points, step=4) {
  const curve=new T.CatmullRomCurve3(points.map(p=>new V(...p,0)),true)
  return points.flatMap((p,i)=>{
    const q=points[(i+1)%points.length]
    const count=Math.ceil(hypot(q[0]-p[0],q[1]-p[1])/step)
    return Array.from({length:count},(_,k)=>{
      const v=curve.getPoint((i+k/count)/points.length)
      return [v.x,v.y]
    })
  })
}

export function rounded(x,y,w,h,r,steps=4,angle=0) {
  const pts=[]
  for(let i=0;i<4;i++){
    const u=(w/2-r)*[1,-1,-1,1][i], v=(h/2-r)*[1,1,-1,-1][i]
    for(let j=0;j<=steps;j++){
      const t=PI*.5*(i+j/steps)
      const a=u+r*cos(t),b=v+r*sin(t)
      pts.push([x+a*cos(angle)-b*sin(angle),y+a*sin(angle)+b*cos(angle)])
    }
  }
  return pts
}

function normals(pts) {
  const l=pts.length
  return pts.map(([x,y],i)=>{
    const [x0,y0]=pts[(i+l-1)%l], [x1,y1]=pts[(i+1)%l]
    const s=hypot(x-x0,y-y0),t=hypot(x1-x,y1-y)
    const nx=(y-y0)/s+(y1-y)/t, ny=(x0-x)/s+(x-x1)/t
    const len=hypot(nx,ny)
    return [nx/len,ny/len]
  })
}

// Split long interior edges. Each pair of triangles uses the same midpoint,
// including where the arm bevel crosses the curved edge of the body.
function cap(out,pts,ids,front,make,subdivide) {
  const poly=pts.map(p=>new T.Vector2(...p))
  const cells=T.ShapeUtils.triangulateShape(poly,[])
  const split=new Map()
  for(let i=0;i<cells.length;i++) {
    let [a,b,c]=cells[i]
    if(subdivide) {
      const ab=poly[a].distanceToSquared(poly[b]),bc=poly[b].distanceToSquared(poly[c]),ca=poly[c].distanceToSquared(poly[a])
      const d=Math.max(ab,bc,ca)
      if(d>14*14) {
        if(d===bc) [a,b,c]=[b,c,a]
        else if(d===ca) [a,b,c]=[c,a,b]
        const key=Math.min(a,b)*65536+Math.max(a,b)
        if(!split.has(key)){
          const pt=poly[a].clone().lerp(poly[b],.5)
          split.set(key,poly.length)
          poly.push(pt)
          ids.push(make(pt.x,pt.y))
        }
        const m=split.get(key)
        cells.push([a,m,c],[m,b,c])
        continue
      }
    }
    out.indices.push(ids[a],ids[front?b:c],ids[front?c:b])
  }
}

// Rolled perimeter, top and bottom. Both faces may be independently carved.
export function plate(out,outline,z0,z1,r,c,options={}) {
  const {steps=2,texture,relief,transform,subdivide=false}=options
  const pts=outline.slice()
  if(T.ShapeUtils.isClockWise(pts.map(p=>new T.Vector2(...p))))pts.reverse()
  const ns=normals(pts)
  let side
  for(const sign of [-1,1]){
    const z=sign===1?z1:z0
    function emit(x,y,nx=0,ny=0,nz=1,down=0) {
      const h=relief?relief(x,y,sign):0
      if(relief){
        nx-=nz*sign*(relief(x+.1,y,sign)-h)*10
        ny-=nz*sign*(relief(x,y+.1,sign)-h)*10
      }
      const pos=[x,y,z-sign*down+h,nx,ny,nz*sign]
      const [X,Y,Z,A,B,C]=transform?transform(...pos):pos
      return out.vertex(X,Y,Z,A,B,C,c,texture?.(x,y,sign,down,nx,ny))
    }
    let prev
    for(let j=0;j<=steps;j++) {
      const t=j/steps*PI/2, ring=[]
      const path=[]
      for(let i=0;i<pts.length;i++){
        const [nx,ny]=ns[i], inset=r*(1-sin(t))
        const x=pts[i][0]-nx*inset, y=pts[i][1]-ny*inset
        path.push([x,y])
        ring.push(emit(x,y,nx*sin(t),ny*sin(t),cos(t),r*(1-cos(t))))
      }
      if(j===0)cap(out,path,ring.slice(),sign===1,emit,subdivide)
      if(prev)out.join(ring,prev,sign<0)
      prev=ring
    }
    if(options.seam) {
      const mid=pts.map(([x,y],i)=>{
        const thickness=z1-z0+(relief?relief(x,y,1)-relief(x,y,-1):0)
        return emit(x,y,ns[i][0],ns[i][1],0,thickness/2)
      })
      out.join(mid,prev,sign<0)
    } else if(side)out.join(side,prev)
    side=prev
  }
}

export function block(out,x,y,z,w,h,t,r,c,angle=0,bevel=Math.min(.21*t,r*.42),steps=3) {
  plate(out,rounded(x,y,w,h,r,steps,angle),z-t/2,z+t/2,bevel,c,{steps:1})
}

// Sections of lathe work [radius, height along axis, normal angle]. The ends
// may be open, hollow or capped. This also models the bores in the jack.
export function lathe(out,centre,profile,c,segments=16,axis=Z,texture) {
  const p=new V(...centre), w=new V(...axis).normalize()
  const u=new V(Math.abs(w.y)<.9?0:1,Math.abs(w.y)<.9?1:0,0).cross(w).normalize()
  const v=w.clone().cross(u)
  const dirs=Array.from({length:segments},(_,i)=>{
    const a=2*PI*i/segments
    return u.clone().multiplyScalar(cos(a)).addScaledVector(v,sin(a))
  })
  let prev
  for(const [radius,h,normal=0,shade=c] of profile){
    const k=sin(normal*PI/180),l=cos(normal*PI/180)
    const row=[]
    for(let j=0;j<segments;j++){
      const d=dirs[j]
      if(radius===0&&j>0)row.push(row[0])
      else row.push(out.vertex(
        p.x+h*w.x+radius*d.x,p.y+h*w.y+radius*d.y,p.z+h*w.z+radius*d.z,
        l*d.x+k*w.x,l*d.y+k*w.y,l*d.z+k*w.z,shade,texture?.(d.x*radius,d.y*radius,h)))
    }
    if(prev)out.join(prev,row)
    prev=row
  }
}

export function disc(out,x,y,z,r,t,c,seg=14,b=.14,axis=Z) {
  lathe(out,[x,y,z],[[0,0,-90],[r-b,0,-90],[r,b],[r,t-b],[r-b,t,90],[0,t,90]],c,seg,axis)
}

export function tube(out,coords,r,c,segments=8) {
  const pts=coords.map(p=>new V(...p))
  let prev, u
  for(let i=0;i<pts.length;i++) {
    const p=pts[i], w=pts[Math.min(pts.length-1,i+1)].clone().sub(pts[Math.max(0,i-1)]).normalize()
    if(!u)u=new V(0,Math.abs(w.z)>.85?1:0,Math.abs(w.z)>.85?0:1)
    const v=w.clone().cross(u).normalize()
    u=v.clone().cross(w)
    const row=[]
    for(let j=0;j<segments;j++){
      const t=j*PI*2/segments
      const a=u.x*cos(t)+v.x*sin(t),b=u.y*cos(t)+v.y*sin(t),d=u.z*cos(t)+v.z*sin(t)
      row.push(out.vertex(p.x+r*a,p.y+r*b,p.z+r*d,a,b,d,typeof c==='function'?c(a,b,d):c))
    }
    if(prev)out.join(prev,row)
    prev=row
  }
}
