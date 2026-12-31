// Profiles are drawn in millimetres. Bake to metres once, including joint translations.
import * as T from 'three'
export const {sin,cos,PI,sqrt,abs,max,min}=Math, tau=2*PI, rad=PI/180
export const V=(...a)=>new T.Vector3(...a), top=[-PI/2,0,0], back=[0,PI,0], side=[0,PI/2,0]
export function frame(parent,x=0,y=0,z=0,rot=null){
 const g=new T.Group()
 g.position.set(x,y,z)
 if(rot) g.rotation.set(...rot)
 parent?.add(g)
 return g
}
export function joint(parent,id,x,y,z,kind,axis,range,rot,extra={}){
 const g=frame(parent,x,y,z,rot)
 g.name='A7_'+id
 g.userData.alpha={id,kind,axis,range,...extra}
 return g
}
export function press(p,id,x,y,z,travel=.64,rot,extra){
 return joint(p,id,x,y,z,'press',[0,0,-1],[0,travel*.001],rot,extra)
}
export function spin(p,id,x,y,z,range,rot,extra){
 return joint(p,id,x,y,z,'turn',[0,0,1],range||[-PI,PI],rot,extra)
}
export function mesh(p,g,mat,x=0,y=0,z=0,rot=null){
 const o=new T.Mesh(g,mat)
 if(rot)o.rotation.set(...rot)
 o.position.set(x,y,z)
 p.add(o)
 return o
}
export function geometry(v,i,uv,n){
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(v,3))
 if(uv)g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 if(i)g.setIndex(i)
 if(n)g.setAttribute('normal',new T.Float32BufferAttribute(n,3))
 else g.computeVertexNormals()
 return g
}
export function ball(p,m,x,y,z,a,b=a,c=a,res=16) {
 const g=new T.SphereGeometry(1,res,max(5,res>>1)).scale(a,b,c)
 return mesh(p,g,m,x,y,z)
}
export function tube(p,m,points,r=.25,sides=6,steps=0,loop=false){
 const pts=points.map(a=>V(...a))
 const path=pts.length===2 ? new T.LineCurve3(...pts):new T.CatmullRomCurve3(pts,loop)
 return mesh(p,new T.TubeGeometry(path,steps|| (pts.length===2?1:pts.length*3),r,sides,loop),m)
}
// CCW section, looking into +Z. Adjacent rails can have different centres and corner radii.
export function rect(w,h,r=0,n=5,x=0,y=0){
 if(r<.001)return [[x+w/2,y-h/2],[x+w/2,y+h/2],[x-w/2,y+h/2],[x-w/2,y-h/2]]
 r=min(w*.4999,h*.4999,r)
 const a=[]
 for(let j=0;j<4;j++){
  const u=x+(j===0||j===3?1:-1)*(w/2-r),v=y+(j<2?1:-1)*(h/2-r)
  for(let k=0;k<=n;k++){const t=(j+k/n)*PI/2;a.push([u+cos(t)*r,v+sin(t)*r])}
 }
 return a
}
export function contour(points,n=4){
 let a=new T.CatmullRomCurve3(points.map(([x,y])=>V(x,y,0)),true)
 let p=Array.from({length:points.length*n},(_,i)=>{let v=a.getPoint(i/(points.length*n));return [v.x,v.y]})
 return T.ShapeUtils.isClockWise(p.map(v=>new T.Vector2(...v)))?p.reverse():p
}
export function shell(p,m,sections,cap=true){
 const v=[],i=[],size=sections[0][1].length
 for(let t=0;t<sections.length;t++){
  const [z,pts]=sections[t]
  if(pts.length!==size)throw Error('截面顶点数不匹配')
  for(let j=0;j<size;j++){
   const [x,y]=pts[j]
   v.push(x,y,typeof z==='function'?z(x,y):z)
   const l=t*size+j,h=t*size+(j+1)%size
   if(t>0)i.push(l-size,h-size,h,l-size,h,l)
  }
 }
 if(cap)for(let k of [0,sections.length-1]){
  const base=v.length/3,pts=sections[k][1]
  for(let j=0;j<size;j++){let s=3*(k*size+j);v.push(v[s],v[s+1],v[s+2])}
  for(let [a,b,c] of T.ShapeUtils.triangulateShape(pts.map(a=>new T.Vector2(...a)),[]))i.push(base+a,base+(k?b:c),base+(k?c:b))
 }
 return mesh(p,geometry(v,i),m)
}
export function box(p,m,x,y,z,w,h,d,r=0,bevel=.12,rot=null,n=4){
 if(r===0)return mesh(p,new T.BoxGeometry(w,h,d),m,x,y,z,rot)
 let b=min(bevel,d*.485,w*.24,h*.24,r*.98)
 const rail=(t,k)=>[t,rect(w-k*2,h-k*2,max(r-k,.002),n)]
 const o=shell(p,m,b<.001?[rail(-d/2,0),rail(d/2,0)]:
  [rail(-d/2,b),rail(-d/2+.28*b,.25*b),rail(-d/2+b,0),rail(d/2-b,0),rail(d/2-b*.28,.25*b),rail(d/2,b)])
 o.position.set(x,y,z)
 if(rot)o.rotation.set(...rot)
 return o
}
export function rim(p,m,x,y,z,w,h,r,b,d,rot=null,n=7){
 const ring=(t,f)=>[z+t,rect(w-f*2,h-f*2,r-f,n,x,y)]
 const g=rot?frame(p,x,y,z,rot):p
 if(rot)x=y=z=0
 let q=min(.24,b*.27,d*.27)
 return shell(g,m,[ring(0,q),ring(q,0),ring(d-q,0),ring(d,q),ring(d,b-q),ring(d-q,b),ring(q,b),ring(0,b-q),ring(0,q)],false)
}
// Radial profile ordered from back rim towards front, then inwards. Hard edges use distinct normals.
export function lathe(p,m,profile,N=96,x=0,y=0,z=0,rot=null,start=0,end=tau) {
 let v=[],n=[],i=[]
 const units=profile.slice(1).map(([r,b],j)=>{const [s,a]=profile[j],l=Math.hypot(b-a,r-s)||1;return [(b-a)/l,(s-r)/l,l]})
 function bisect(a,b){
  if(!b||a[0]*b[0]+a[1]*b[1]<.3)return a
  const f=a[2]/(a[2]+b[2]),x=a[0]*f+b[0]*(1-f),y=a[1]*f+b[1]*(1-f),d=Math.hypot(x,y)||1
  return [x/d,y/d]
 }
 let prev=null,prevIdx=0
 for(let j=0;j<units.length;j++){
  const f=units[j],fl=bisect(f,units[j-1]),fr=bisect(f,units[j+1])
  const row=(k,normal)=>{
   let a=v.length/3,[r,e]=profile[k]
   for(let h=0;h<=N;h++){const u=start+(end-start)*h/N,cs=cos(u),sn=sin(u);v.push(r*cs,r*sn,e);n.push(normal[0]*cs,normal[0]*sn,normal[1])}
   return a
  }
  const a=prev&&abs(fl[0]-prev[0])+abs(fl[1]-prev[1])<.000001?prevIdx:row(j,fl)
  const b=row(j+1,fr)
  prev=fr;prevIdx=b
  for(let h=0;h<N;h++){
   if(profile[j][0])i.push(a+h,a+h+1,b+h+1)
   if(profile[j+1][0])i.push(a+h,b+h+1,b+h)
  }
 }
 return mesh(p,geometry(v,i,null,n),m,x,y,z,rot)
}
export function ring(p,m,r,a,b,inner=0,l=.09,N=96,x=0,y=0,rot=null){
 l=min(l,(b-a)*.42,(r-inner)*.4)
 const curve=l>0?[[r-l,a],[r,a+l],[r,b-l],[r-l,b]]:[[r,a],[r,b]]
 return lathe(p,m,[[inner,a],...curve,[inner,b],...(inner?[[inner,a]]:[])],N,x,y,0,rot)
}
export function roller(p,m,x,y,a,b,r,N=32,depth=.32,twist=0,t0=0,t1=tau){
 // Milled serrations, not a normal decal. A diagonal sweep is used on the C/Y adapter.
 const v=[],i=[]
 const slice=(t,d,h)=>[cos(t)*d,sin(t)*d,h]
 for(let j=0;j<N;j++){
  const dt=(t1-t0)/N
  let at=t0+j*dt
  function facet(k,r0,l,r1) {
   const h=v.length/3, u=at+dt*k,q=at+dt*l
   v.push(...slice(u,r0,a),...slice(q,r1,a),...slice(q+twist,r1,b),...slice(u+twist,r0,b))
   i.push(h,h+1,h+2,h,h+2,h+3)
  }
  facet(0,r-depth,.31,r);facet(.31,r,.57,r);facet(.57,r,1,r-depth)
  if(!twist&&t1-t0>6.27){
   for(let t of [a,b]){
    const j0=v.length/3
    for(let [k,r0] of [[0,r-depth],[.31,r],[.57,r],[1,r-depth]])v.push(...slice(at+dt*k,r0,t))
    if(t===a)i.push(j0,j0+1,j0+2,j0,j0+2,j0+3)
    else i.push(j0,j0+2,j0+1,j0,j0+3,j0+2)
   }
  }
 }
 return mesh(p,geometry(v,i),m,x,y)
}
export function knurl(p,m,r,a,b,cols,rows,d) {
 const v=[],i=[],n=[],c=[],step=tau/cols
 for(let k=0;k<cols;k++){
  const start=k*step, u=cos(start),w=sin(start)
  const pt=(t,q,h)=>V(cos(start+t*step)*q,sin(start+t*step)*q,a+(b-a)*h/rows)
  for(let j=0;j<rows;j++){
   const tip=pt(.5,r,j+.5),base=[pt(0,r-d,j),pt(1,r-d,j),pt(1,r-d,j+1),pt(0,r-d,j+1)]
   for(let h=0;h<4;h++){
    const l=base[h],s=base[(h+1)%4],k0=v.length/3
    const norm=s.clone().sub(l).cross(tip.clone().sub(l)).normalize()
    const h0=tip.clone().lerp(l,.105),h1=tip.clone().lerp(s,.105)
    for(let [a0,f] of [[l,.45],[s,.45],[h1,1.25],[h0,1.25]]){
     v.push(...a0.toArray());n.push(norm.x,norm.y,norm.z);c.push(f,f,f)
    }
    i.push(k0,k0+1,k0+2,k0,k0+2,k0+3)
   }
   const k0=v.length/3
   for(const pt of base){v.push(...tip.clone().lerp(pt,.105).toArray());n.push(u,w,0);c.push(1.35,1.35,1.35)}
   i.push(k0,k0+1,k0+2,k0,k0+2,k0+3)
  }
 }
 const g=geometry(v,i,null,n);g.setAttribute('color',new T.Float32BufferAttribute(c,3))
 return mesh(p,g,m)
}
export function screw(p,m,x,y,z,r=1.15,rot=null,angle=.38){
 const g=frame(p,x,y,z,rot)
 ring(g,m.seam,r*1.07,-.22,.01,0,.06,16)
 ring(g,m.screw,r*.85,.008,.11,0,.065,16)
 for(let k=0;k<2;k++)box(g,m.seam,0,0,.115,r*1.29,r*.25,.024,0,0,[0,0,angle+k*PI/2])
 return g
}
