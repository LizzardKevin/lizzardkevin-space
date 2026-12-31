import {Vector3} from 'three'
import {profiles} from '../../Web/solid-shape.mjs'

// Use the same convex sections as the rigid solver. The cord needs the
// closest surface normal, including the radial normal at corners where
// projecting onto a single face would snag a moving strand.
function prism(axis,lo,hi,polygon,yaw){
  const c=Math.cos(yaw),s=Math.sin(yaw),mid=(lo+hi)/2,half=(hi-lo)/2
  const end=Math.max(Math.abs(lo),Math.abs(hi))
  const extent=Math.max(...polygon.map(([u,v])=>Math.hypot(u,v,end)))
  const next=i=>polygon[(i+1)%polygon.length]
  const sign=Math.sign(polygon.reduce((sum,[x,y],i)=>sum+x*next(i)[1]-y*next(i)[0],0))
  const edges=polygon.map(([u,v],i)=>{
    const [x,y]=next(i),a=x-u,b=y-v,l=Math.hypot(a,b)
    return {u,v,a,b,lengthSq:l*l,nx:sign*b/l,ny:-sign*a/l}
  }).filter(e=>e.lengthSq>0)
  function field(p,n,limit){
    const x=c*p.x-s*p.z,z=s*p.x+c*p.z
    const u=axis==='x'?p.y:x,v=axis==='z'?p.y:z
    const along=(axis==='x'?x:axis==='y'?p.y:z)-mid,cap=Math.abs(along)-half
    if(cap>=limit)return limit
    let side=-Infinity,nx=0,ny=0
    for(const e of edges){
      const d=(u-e.u)*e.nx+(v-e.v)*e.ny
      if(d>=limit)return limit
      if(d>side){side=d;nx=e.nx;ny=e.ny}
    }
    if(side>0){
      let best=limit*limit
      for(const e of edges){
        const a=u-e.u,b=v-e.v
        if(a*e.nx+b*e.ny<0)continue
        const t=Math.max(0,Math.min(1,(a*e.a+b*e.b)/e.lengthSq))
        const dx=a-t*e.a,dy=b-t*e.b,d=dx*dx+dy*dy
        if(d<best){best=d;nx=dx;ny=dy}
      }
      side=Math.sqrt(best)
      if(side>=limit)return limit
      if(side>1e-12){nx/=side;ny/=side}
    }
    const edge=side>0&&cap>0
    const gap=edge?Math.sqrt(side*side+cap*cap):Math.max(side,cap)
    if(gap>=limit)return limit
    const k=edge?side/gap:Number(side>cap)
    const h=(along<0?-1:1)*(edge?cap/gap:Number(side<=cap))
    const X=axis==='x'?h:nx*k,Y=axis==='z'?ny*k:axis==='y'?h:nx*k,Z=axis==='z'?h:ny*k
    n.set(c*X+s*Z,Y,c*Z-s*X)
    return gap
  }
  function top(up){
    const x=c*up.x-s*up.z,z=s*up.x+c*up.z
    const a=axis==='x'?up.y:x,b=axis==='z'?up.y:z
    const h=axis==='x'?x:axis==='y'?up.y:z
    let height=-Infinity
    for(const [u,v] of polygon)height=Math.max(height,a*u+b*v)
    return height+h*mid+Math.abs(h)*half
  }
  const normal=new Vector3(Number(axis==='x'),Number(axis==='y'),Number(axis==='z'))
    .applyAxisAngle(new Vector3(0,1,0),yaw)
  function face(p){
    const x=c*p.x-s*p.z,z=s*p.x+c*p.z
    const along=(axis==='x'?x:axis==='y'?p.y:z)-mid
    if(Math.abs(along)>half+24)return NaN
    const u=axis==='x'?p.y:x,v=axis==='z'?p.y:z
    for(const e of edges)if((u-e.u)*e.nx+(v-e.v)*e.ny>.1)return NaN
    return along
  }
  return {extent,field,top,face,normal,half}
}

export function propProfile(id,object){
  const groups=new Map()
  profiles(id,object,(axis,lo,hi,outline,node=object,yaw=0)=>{
    if(!groups.has(node))groups.set(node,[])
    groups.get(node).push(prism(axis,lo,hi,outline,yaw))
  })
  return groups
}

// Contact samples rotate about the saddle, including both pads, the
// outer shells, yokes and strain relief. The gap between the cups is open.
export function headsetProfile(pivot,start){
  const front=start.clone().sub(pivot).setY(0).normalize()
  const probes=[]
  const add=(x,y,z,r)=>probes.push({
    offset:new Vector3(x*front.z+z*front.x,y,z*front.z-x*front.x).multiplyScalar(.001),
    center:new Vector3(),radius:r*.001
  })
  for(const side of [-1,1]){
    for(const [z,r] of [[46,14],[71,16]]){
      add(0,-141,z*side,r)
      for(let j=0;j<12;j++){
        const t=j*Math.PI/6
        add(34*Math.cos(t),-141+34*Math.sin(t),z*side,r)
      }
    }
    for(let j=0;j<11;j++){
      const t=j*Math.PI/10
      add(50*Math.cos(t),-141+55*Math.sin(t),73*side,5)
    }
    for(let j=0;j<9;j++){
      const t=j*Math.PI/16
      add(0,84*Math.cos(t)-72,87*side*Math.sin(t),8)
    }
  }
  for(let y=-190;y>=-215;y-=6)add(0,y,69.5,5.5)
  return probes
}
