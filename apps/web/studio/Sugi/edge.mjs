import * as T from 'three'
import {body,bodyUV} from './design.mjs'
const {PI,cos,sin,min,max,abs,hypot,ceil}=Math
const {clamp,smoothstep}=T.MathUtils
const V=T.Vector3

export function top(x,y){
  const arm=clamp((-x-.72*y+4)/104,0,1)
  const swell=clamp((abs(x)-46)/127,0,1)
  return 21.5-11.4*arm*arm-4.75*swell*swell-1.2*smoothstep(y,319,474)-.5*((y-184)/256)**2
}
export function bottom(x,y){
  const d=(y-260)/111
  return -21.5+15.8*smoothstep(-x-30*d*d,46,143)+6.8*smoothstep(y,308,401)*smoothstep(x,-67,6)
}

function sections(){
  const curve=new T.CatmullRomCurve3(body.map(([x,y])=>new V(x,y,0)),true)
  curve.arcLengthDivisions=body.length*16
  const count=ceil(curve.getLength()/3.4)
  const path=curve.getSpacedPoints(count).slice(0,-1)
  const edge=[]
  for(let j=0;j<count;j++){
    const p=path[j],a=path[(j+count-1)%count],b=path[(j+1)%count]
    // Concentrate samples at the two horn tips and the neck pocket.
    const samples=max(1,ceil(p.clone().sub(a).angleTo(b.clone().sub(p))/.111))
    for(let k=0;k<samples;k++)edge.push(k?curve.getPointAt((j+k/samples)/count):p)
  }
  const n=edge.length
  const pos=i=>edge[(i+n)%n]
  const rings=edge.map((p,i)=>{
    const tangent=pos(i+1).clone().sub(p).normalize().add(p.clone().sub(pos(i-1)).normalize()).normalize()
    const nx=tangent.y,ny=-tangent.x
    const {x,y}=p
    // A rolling disc may touch two parts of a cutaway. Limit it to the
    // nearest such contact to keep the inner contour simple even at the tips.
    let r=(top(x,y)-bottom(x,y))*.49
    for(const q of edge){
      const dx=x-q.x,dy=y-q.y,d=dx*nx+dy*ny
      if(d>1e-6)r=min(r,.88*(dx*dx+dy*dy)/(2*d))
    }
    const joint=smoothstep(y,268,300)*(1-smoothstep(y,388,427))*(1-smoothstep(abs(x),34,68))
    return {x,y,nx,ny,limit:min(r,21-14.8*joint)}
  })
  // Taper the width instead of clipping it abruptly on a tight radius.
  for(const p of rings){
    let r=p.limit
    for(const q of rings)r=min(r,q.limit+.36*hypot(q.x-p.x,q.y-p.y))
    p.available=r
  }
  return rings.map((p,i)=>{
    let sum=0,w=0
    for(let k=-8;k<=8;k++){
      const q=rings[(i+k+n)%n],d=hypot(p.x-q.x,p.y-q.y)
      const weight=Math.exp(-d*d/126)
      sum+=weight*q.available
      w+=weight
    }
    return {...p,r:min(p.limit*.998,sum/w)}
  })
}
function sampled(p,theta){
  const c=cos(theta),s=sin(theta),inset=p.r*(1-c)
  const x=p.x-p.nx*inset,y=p.y-p.ny*inset
  const a=top(x,y),b=bottom(x,y)
  return new V(x,y,.5*(a+b+(a-b)*s))
}

// The entire side follows a continuous half ellipse. The light purfling is
// set into that same surface and shares both tangents with the lacquer.
export function carve({varnish,rim}){
  const edge=sections(),n=edge.length
  const seam=.667
  const angles=[...Array.from({length:25},(_,i)=>-PI/2+(seam-.024+PI/2)*(i/24)),
    ...Array.from({length:11},(_,i)=>seam+.024+(PI/2-seam-.024)*(i/10))]
  const rings=angles.map(t=>edge.map(p=>sampled(p,t)))
  const normals=rings.map((ring,j)=>ring.map((p,i)=>{
    const t=angles[j]
    const along=ring[(i+1)%n].clone().sub(ring[(i+n-1)%n])
    const across=sampled(edge[i],t+.0001).sub(sampled(edge[i],t-.0001))
    return along.cross(across).normalize()
  }))
  const emit=(j,band=false)=>rings[j].map((p,i)=>{
    const v=normals[j][i]
    return band?rim.vertex(p.x,p.y,p.z,v.x,v.y,v.z,0xeadbbe)
      :varnish.vertex(p.x,p.y,p.z,v.x,v.y,v.z,null,j<25?[10,10]:bodyUV(p.x,p.y))
  })
  const rows=angles.map((_,j)=>emit(j))
  for(let j=1;j<angles.length;j++){
    if(j===25)rim.join(emit(j-1,true),emit(j,true))
    else varnish.join(rows[j-1],rows[j])
  }
  const contour=rings[0].map(p=>new T.Vector2(p.x,p.y))
  const cells=T.ShapeUtils.triangulateShape(contour,[])
  const front=rows.at(-1),back=rows[0],midpoint=new Map()
  // Subdivide the same edges on the top and back. The arm bevel and
  // scalloped back have different heights, but their XY supports coincide.
  for(let j=0;j<cells.length;j++){
    let [a,b,c]=cells[j]
    const ab=contour[a].distanceToSquared(contour[b]),bc=contour[b].distanceToSquared(contour[c]),ca=contour[c].distanceToSquared(contour[a])
    const largest=max(ab,bc,ca)
    if(largest>15*15){
      if(largest===bc)[a,b,c]=[b,c,a]
      else if(largest===ca)[a,b,c]=[c,a,b]
      const key=min(a,b)*65536+max(a,b)
      let m=midpoint.get(key)
      if(m===undefined){
        const p=contour[a].clone().lerp(contour[b],.5)
        m=contour.push(p)-1
        midpoint.set(key,m)
        const {x,y}=p
        for(const sign of [1,-1]){
          const f=sign>0?top:bottom,ids=sign>0?front:back
          const nx=sign*(f(x-.05,y)-f(x+.05,y))*10
          const ny=sign*(f(x,y-.05)-f(x,y+.05))*10
          ids.push(varnish.vertex(x,y,f(x,y),nx,ny,sign,null,sign>0?bodyUV(x,y):[10,10]))
        }
      }
      cells.push([a,m,c],[m,b,c])
    }else varnish.indices.push(front[a],front[b],front[c],back[c],back[b],back[a])
  }
}
