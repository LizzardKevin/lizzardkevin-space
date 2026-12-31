import * as T from 'three'
import {saddle,pad} from './stand.mjs'
import {LEAN} from './placement.mjs'

const {abs,min,max,cos,sin,sqrt}=Math
const pitch=.0036

// Reduce the actual meshes once. The YZ hull gives support on the table for
// every falling angle. A coarser footprint retains both cutaways for shadows.
export function measure(instrument) {
  const bottom=[],yz=[],zmap=new Map(),temp=new T.Vector3()
  instrument.updateMatrixWorld(true)
  let tip=0,width=0
  instrument.traverseVisible(o=>{
    if(!o.isMesh)return
    const g=o.geometry,idx=g.index?.array,attr=g.attributes.position
    g.computeBoundingBox()
    const xyz=new Float32Array(attr.count*3)
    for(let i=0;i<attr.count;i++){
      const p=temp.fromBufferAttribute(attr,i).applyMatrix4(o.matrixWorld)
      p.toArray(xyz,3*i)
      tip=max(tip,p.y);width=max(width,abs(p.x))
      const k=Math.round(p.y*10000)
      const slot=yz[k]??=([])
      if(!slot[0]||p.z<slot[0].z)slot[0]=p.clone()
      if(!slot[1]||p.z>slot[1].z)slot[1]=p.clone()
      if(!slot[2]||p.y<slot[2].y)slot[2]=p.clone()
      if(p.y<.022)bottom.push(p.clone())
    }
    for(let i=0;i<(idx?.length??attr.count);i+=3) {
      const a=(idx?idx[i]:i)*3,b=(idx?idx[i+1]:i+1)*3,c=(idx?idx[i+2]:i+2)*3
      const ax=xyz[a],ay=xyz[a+1],bx=xyz[b],by=xyz[b+1],cx=xyz[c],cy=xyz[c+1]
      const den=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy)
      if(abs(den)<1e-13)continue
      const l=Math.ceil(min(ax,bx,cx)/pitch),r=Math.floor(max(ax,bx,cx)/pitch)
      const t=Math.ceil(min(ay,by,cy)/pitch),u=Math.floor(max(ay,by,cy)/pitch)
      for(let j=l;j<=r;j++)for(let k=t;k<=u;k++){
        const x=j*pitch,y=k*pitch
        const wa=((by-cy)*(x-cx)+(cx-bx)*(y-cy))/den
        if(wa<-.00002)continue
        const wb=((cy-ay)*(x-cx)+(ax-cx)*(y-cy))/den
        if(wb<-.00002||wa+wb>1.00002)continue
        const z=xyz[a+2]*wa+xyz[b+2]*wb+xyz[c+2]*(1-wa-wb),key=k*512+j
        if(!zmap.has(key)||z<zmap.get(key)[2])zmap.set(key,[x,y,z,pitch])
      }
    }
  })
  const samples=Array.from(zmap.values())
  const vertices=Object.values(yz).flat().sort((a,b)=>a.y-b.y||a.z-b.z)
  const chain=[]
  for(const p of vertices) {
    while(chain.length>=2) {
      const a=chain.at(-2), b=chain.at(-1)
      if((b.y-a.y)*(p.z-a.z)>(b.z-a.z)*(p.y-a.y))break
      chain.pop()
    }
    chain.push(p)
  }
  // The same footprint supplies the first and second moments of the wood.
  // The narrow maple neck is thinner than the body; the tuning machines add
  // mass at the far end. Use an estimate per instrument, in model metres.
  let mass=0,mx=0,my=0,second=0
  for(const [x,y] of samples){
    const m=y<.088?1:y>.218?.88:.51
    mass+=m;mx+=m*x;my+=m*y;second+=m*(x*x+y*y)
  }
  const centre=new T.Vector3(mx/mass,my/mass,0)
  const radius2=second/mass-centre.lengthSq()
  const lower=(pitch,roll=0)=>{
    const c=cos(pitch),s=sin(pitch)
    let h=Infinity
    const a=c*sin(roll),b=c*cos(roll)
    for(const p of chain)h=min(h,p.y*b+p.x*a-p.z*s)
    if(abs(a)>.0001)for(const p of bottom)h=min(h,p.y*b+p.x*a-p.z*s)
    return h
  }

  // At rest the rear hardware and lower bout share the load. Their common
  // tangent is slightly inclined because the tuners sit higher than the back.
  const j=chain.findIndex(p=>p.y>tip*.31)
  const flat=-Math.PI/2-Math.atan2(chain[j].z-chain[j-1].z,chain[j].y-chain[j-1].y)
  // Find a lateral centre where the rolled lower bout bears on both cradles.
  // Then solve the lean against the padded stop using the sampled back.
  let x=0,y=0,tilt=LEAN
  for(let pass=0;pass<3;pass++){
    const c=cos(tilt),s=sin(tilt)
    const support=dx=>{
      let h=-Infinity
      for(const p of bottom){
        const r=p.x-dx
        if(abs(r)>=saddle.r)continue
        const d=sqrt(saddle.r*saddle.r-r*r)
        h=max(h,saddle.y+d-p.y*c+p.z*s)
      }
      return h
    }
    let low=-.009,high=.009
    for(let k=0;k<11;k++){
      x=(low+high)/2
      const left=support(-saddle.x-x),right=support(saddle.x-x)
      y=max(left,right)
      if(left>right)low=x
      else high=x
    }
    let z=Infinity
    for(const [px,py,pz] of samples) {
      if(abs(x+px)>.0088||abs(y+py*c-pz*s-pad.y)>.003)continue
      z=min(z,saddle.z+py*s+pz*c)
    }
    if(isFinite(z))tilt+=T.MathUtils.clamp((pad.z-z)/(pad.y-y),-.042,.042)
  }
  return {tip,width,centre,radius2,lower,flat,samples,seat:new T.Vector3(x,y,saddle.z),tilt}
}
