import {Matrix3,Ray,Vector3} from 'three'
import {solidShape,contactSpan,supportRise,surfaceHit,sweepHit} from './solid-shape.mjs'

const floor=-.022, gap=.00012, epsilon=1e-7
const {min,max}=Math
const bySupport=(a,b)=>a.rank-b.rank||a.order-b.order
const between=(low,high,lo,hi,delta)=>min(low,low-delta)<hi+gap&&max(high,high-delta)>lo-gap
function crosses(p,q,d){
  return between(p.min.x,p.max.x,q.min.x,q.max.x,d.x)&&
         between(p.min.z,p.max.z,q.min.z,q.max.z,d.z)&&
         between(p.min.y,p.max.y,q.min.y,q.max.y,d.y)
}

// Keep joint targets, throw trajectories and grab coordinates in their own
// local frames. Only apply a contact correction once, to the displayed pose.
// An input event may already have replaced the pose between animation frames.
export function deskContacts(lead,desk){
  const cache=new WeakMap(),queue=[],ordered=[],near=[]
  const direction=new Vector3(),inverse=new Matrix3()
  const plumb=new Ray(new Vector3(),new Vector3(0,-1,0)),test=new Vector3()
  let latest=0,frame=0
  function body(entry){
    let s=cache.get(entry.object)
    if(!s){
      s={entry,shape:solidShape(entry.id,entry.object),raw:new Vector3(),display:new Vector3(),
         current:new Vector3(),last:new Vector3(),bias:new Vector3(),offset:new Vector3(),
         corrected:false,supported:false,vy:0,frame:-1,order:0}
      cache.set(entry.object,s)
    }
    const {object,held,moving,fixed,id}=entry
    s.entry=entry
    const active=held||moving
    s.wasActive=s.active;s.wasFixed=s.constrained
    s.recent=s.frame===frame-1
    // The lead solves both endpoints along with the tension of the cord.
    // Moving their visual meshes separately would disconnect the plug.
    s.constrained=fixed||id==='jack'||id==='headset'
    if(!s.recent||s.constrained!==s.wasFixed||active&&!s.active){
      if(!s.order||active)s.order=++latest
      s.bias.setScalar(0);s.vy=0;s.slide=0;s.supported=false
    }
    if(s.wasActive&&!active)s.order=++latest
    if(held||s.constrained)s.base=null
    s.active=active
    s.rank=s.constrained?0:held?3:moving?2:1
    s.frame=frame
    s.shape.sync()
    s.raw.copy(object.position)
    s.current.setFromMatrixPosition(object.matrixWorld)
    queue.push(s)
  }
  // Normally the piece being handled yields to the pieces on the table.
  // When it is the support itself, resolve it before the load it carries.
  function order(s){
    if(s.visited===frame)return
    s.visited=frame
    if(!s.active&&s.base?.frame===frame)order(s.base)
    ordered.push(s)
  }
  function before(){
    for(const s of queue){
      const o=s.entry.object
      if(s.corrected&&o.position.equals(s.display)){
        o.position.copy(s.raw)
        o.updateMatrix()
      }
    }
  }
  function shift(s,x,y,z){
    s.offset.x+=x;s.offset.y+=y;s.offset.z+=z
    s.shape.shift(x,y,z)
  }
  // A ray that reaches a desk object can determine the depth of a pickup.
  // Do not drag an item towards the floor when the pointer crosses the rack.
  function surface(ray,object){
    if(ray.direction.y>-.07)return Infinity
    let d=Infinity
    for(const b of queue){
      if(b.entry.object===object||b.entry.held||b.entry.moving||b.constrained||b.shape.bounds.max.y>.16)continue
      if(ray.intersectsBox(b.shape.bounds))d=min(d,surfaceHit(b.shape,ray))
    }
    return d
  }
  // Thin pieces can be only a few CSS pixels wide in the phone overview.
  // Only expand a touch target when the piece is on another object, and
  // only for a real, exposed material surface of that piece.
  function raised(ray){
    let nearest=null,d=Infinity
    for(const b of queue){
      if(b.constrained||b.active||!ray.intersectsBox(b.shape.bounds))continue
      const t=surfaceHit(b.shape,ray)
      if(t<d){nearest=b;d=t}
    }
    return nearest?.supported?{id:nearest.entry.id,d,object:nearest.entry.object}:null
  }
  function clearance(a,b){
    return a.entry.id.startsWith('paper')&&b.entry.id.startsWith('paper')?0:gap
  }
  function sweep(s,i){
    const {shape}=s
    shift(s,-direction.x,-direction.y,-direction.z)
    for(let k=0;k<4;k++){
      let nearest=null,base
      for(let j=0;j<i;j++){
        const b=queue[j]
        if(!k&&!near.includes(b))continue
        const hit=sweepHit(shape,b.shape,direction,clearance(s,b))
        if(hit&&(!nearest||hit.time<nearest.time)){nearest=hit;base=b}
      }
      if(!nearest){
        shift(s,direction.x,direction.y,direction.z)
        return
      }
      // Resolve the normal component, preserving motion along the tangent.
      const {normal,time}=nearest
      if(normal.y>.55&&!s.entry.held)s.base=base
      shift(s,direction.x*time,direction.y*time,direction.z*time)
      direction.multiplyScalar(1-time)
      direction.addScaledVector(normal,-direction.dot(normal))
      if(direction.lengthSq()<1e-14)return
    }
  }
  function overhang(s,i,dt){
    // A small edge can catch a falling record but cannot hold its full
    // weight. Slip towards the nearest free edge, then resume the fall.
    const {shape,entry}=s,p=shape.bounds
    if(s.active||p.min.y<floor+.004||entry.id==='pad'||entry.id==='finder')return false
    p.getCenter(plumb.origin)
    if(entry.id==='bass'||entry.id==='sugi'){
      plumb.origin.set(0,.060,0).applyMatrix4(entry.object.matrixWorld).add(s.offset)
    }
    plumb.origin.y=p.max.y+.003
    let edge,minimum=Infinity
    for(let j=0;j<i;j++){
      const b=queue[j],q=b.shape.bounds
      if(q.max.y<p.min.y-.0005||q.min.y>p.max.y)continue
      const hit=contactSpan(shape,b.shape,gap+.00012)
      if(!hit)continue
      if(Number.isFinite(surfaceHit(b.shape,plumb)))return false
      const d=min(hit.left,hit.right,hit.front,hit.back)
      if(d<minimum){edge=hit;minimum=d}
    }
    if(!edge||minimum>.065)return false
    const dx=edge.left===minimum?-1:edge.right===minimum?1:0
    const dz=dx?0:edge.back===minimum?-1:1
    // Do not let gravity hide the object inside the housing or off screen.
    const x=dx*minimum,z=dz*minimum
    if(p.max.x+x>-.007&&p.min.x+x<.407&&p.min.z+z<.002&&p.max.z+z>-.156)return false
    if(desk){
      const [u,v]=desk.project(test.copy(plumb.origin).setY(floor).add(direction.set(x,0,z)))
      const [w,h]=desk.size
      const follow=!desk.touch&&!desk.reduced&&desk.settings.lens.follow
      const inset=follow?Math.max(24,w*.07):24
      if(u<inset||v<20||u>w-inset||v>h-(follow?Math.max(42,h*.115):42))return false
    }
    s.slide=min(.21,s.slide+dt*1.9)
    const next=min(minimum,dt*s.slide)
    if(!next)return false
    shift(s,dx*next,0,dz*next)
    for(let j=0;j<i;j++){
      if(contactSpan(shape,queue[j].shape,0)){
        shift(s,-dx*next,0,-dz*next)
        return false
      }
    }
    return true
  }
  function solve(s,i,dt){
    const {entry,shape,current,last,bias,offset}=s
    const p=shape.bounds,free=!s.active
    if(free&&s.recent){
      if(s.base?.frame===frame){
        // The first lift travels along the camera ray. It should not
        // slide the book out from under a stationary finger. After that,
        // friction can carry a slow load but a quick pull leaves it behind.
        const {dx,dz,lifting}=s.base
        const friction=lifting?1:min(.22,.05*dt/max(1e-8,Math.hypot(dx,dz)))
        bias.x+=dx*friction;bias.z+=dz*friction
      }
      if(bias.x||bias.z)shift(s,bias.x,0,bias.z)
      // Removing the support leaves the upper piece in free fall.
      if(s.supported){
        s.vy-=9.81*dt
        const coast=last.y+s.vy*dt-current.y
        if(coast>epsilon)shift(s,0,coast,0)
      }
    }
    if(p.min.y<floor)shift(s,0,floor-p.min.y,0)
    if(entry.id!=='pad'&&entry.id!=='finder'&&p.min.y<floor+.007){
      const lift=lead.support(entry.object)
      if(lift>offset.y)shift(s,0,lift-offset.y,0)
    }
    if(free&&s.base?.frame===frame){
      const rise=supportRise(shape,s.base.shape,clearance(s,s.base))
      if(rise===-Infinity)s.base=null
      else if(rise>epsilon)shift(s,0,rise+epsilon,0)
    }
    direction.copy(current).add(offset).sub(last)
    // The support already moved to its new pose. Sweeping its passenger
    // upward from below that pose would mistake the underside for a ceiling.
    const carriedUp=free&&s.base&&direction.y>0
    if(!s.recent||s.wasFixed||carriedUp||dt===1||(free&&!s.wasActive&&!s.supported))direction.setScalar(0)
    near.length=0
    for(let j=0;j<i;j++)if(crosses(p,queue[j].shape.bounds,direction))near.push(queue[j])
    const dy=direction.y
    if(near.length&&direction.lengthSq()>1e-12)sweep(s,i)
    if(p.min.y<floor)shift(s,0,floor-p.min.y,0)
    // Correct contacts created by a change in orientation, not just a
    // translated centre. A push out of one piece may reach a neighbour.
    for(let pass=0;near.length&&pass<6;pass++){
      let adjusted=false
      for(let j=0;j<i;j++){
        const other=queue[j],q=other.shape.bounds
        const margin=clearance(s,other),hit=contactSpan(shape,other.shape,margin)
        if(!hit)continue
        const low=q.max.y<floor+.028
        const side=min(hit.left,hit.right,hit.front,hit.back)
        const top=dy<=epsilon&&hit.up<=max(.003,side*1.24,-dy+.0004)
        if(top||free&&low||hit.up<=.0012||pass>=3){
          const rise=free&&low?supportRise(shape,other.shape,margin):hit.up
          shift(s,0,rise+epsilon,0)
          if(!entry.held)s.base=other
        }else if(hit.down<side&&p.min.y>floor+hit.down&&dy>0){
          shift(s,0,-hit.down-epsilon,0)
        }else if(side===hit.left||side===hit.right){
          shift(s,side===hit.left?-side-epsilon:side+epsilon,0,0)
        }else{
          shift(s,0,0,side===hit.front?side+epsilon:-side-epsilon)
        }
        adjusted=true
      }
      if(!adjusted)break
    }
    // A book rises on hover by more than the full thickness of an SD.
    // A supported card must follow that surface even when a frame skips
    // directly from above the cover to below the lifted underside.
    if(free&&p.min.y<floor+.05&&entry.id!=='pad'&&entry.id!=='finder'){
      for(let j=0;j<i;j++){
        const other=queue[j],q=other.shape.bounds
        if(other.constrained||q.max.y>floor+.05||p.max.y>q.min.y||(!other.supported&&q.min.y>floor+.01))continue
        const rise=supportRise(shape,other.shape,gap)
        if(rise>0){shift(s,0,rise+epsilon,0);s.base=other}
      }
    }
    if(!overhang(s,i,dt))s.slide=0
    if(!entry.held)bias.set(offset.x,0,offset.z)
    const high=current.y+offset.y
    if(!free||offset.y<=epsilon||high>last.y+s.vy*dt+epsilon)s.vy=0
    s.supported=!entry.held&&offset.y>epsilon
    if(!s.supported)s.base=null
  }
  function step(entries,dt,reduced=false){
    queue.length=0;frame++
    for(const entry of entries)body(entry)
    queue.sort(bySupport)
    ordered.length=0
    for(const s of queue)order(s)
    for(let i=0;i<ordered.length;i++)queue[i]=ordered[i]
    let changed=false
    for(let i=0;i<queue.length;i++){
      const s=queue[i],o=s.entry.object
      const was=s.corrected
      s.offset.setScalar(0)
      if(!s.constrained)solve(s,i,reduced?1:min(.09,max(dt,0)))
      s.corrected=s.offset.lengthSq()>1e-16
      if(s.corrected){
        if(o.parent){
          inverse.setFromMatrix4(o.parent.matrixWorld).invert()
          direction.copy(s.offset).applyMatrix3(inverse)
        }else direction.copy(s.offset)
        o.position.add(direction)
      }
      if(was||s.corrected){
        if(!s.display.equals(o.position)||was!==s.corrected)changed=true
        o.updateWorldMatrix(true,true)
        s.entry.project?.()
      }
      s.display.copy(o.position)
      s.lifting=s.entry.lifting||(!s.active&&s.base?.frame===frame&&s.base.lifting)
      s.dx=s.recent?s.current.x+s.offset.x-s.last.x:0
      s.dz=s.recent?s.current.z+s.offset.z-s.last.z:0
      s.last.copy(s.current).add(s.offset)
    }
    return changed
  }
  return {before,step,surface,raised}
}
