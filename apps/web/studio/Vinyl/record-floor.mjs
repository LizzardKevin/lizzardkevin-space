import {Quaternion,Vector3} from 'three'
import {viewport} from '../Web/throw.mjs'

const floor=-.022,up=new Vector3(0,1,0),axis=new Vector3(1,0,0)

// An oriented cylinder rests on its outer rim until one face is horizontal.
export function support(normal,radius,half){
  return radius*Math.hypot(normal.x,normal.z)+half*Math.abs(normal.y)
}

// Integrate the original mesh in metres and seconds. Friction at the rim
// tips a standing record, then damps the smaller wobbles and the last slide.
export function fallingRecord(disc,spec,{velocity,spin},impact,constrain){
  const p=disc.position,q=disc.quaternion,radius=spec.diameter/2,half=spec.thickness/2
  const v=velocity.clone(),w=spin.clone(),normal=new Vector3(),turn=new Quaternion()
  const tangent=new Vector3(),tip=new Vector3(),previous=new Vector3()
  let face=0,age=0,flat=false
  function advance(h){
    previous.copy(p)
    const speed=w.length()
    if(speed>1e-6)q.premultiply(turn.setFromAxisAngle(tangent.copy(w).divideScalar(speed),speed*h)).normalize()
    normal.copy(axis).applyQuaternion(q)
    v.y-=9.81*h
    p.addScaledVector(v,h)
    const bottom=floor+support(normal,radius,half)
    if(p.y<=bottom){
      const force=Math.max(0,-v.y)
      p.y=bottom
      if(!face){
        face=Math.sign(normal.y)||1
        v.y=force*.21
        v.x*=.77;v.z*=.77
        w.multiplyScalar(.58)
        impact(force)
      }else v.y=force>.46&&!flat?force*.14:0
      const speed=Math.hypot(v.x,v.z)
      if(speed){
        const friction=Math.max(0,1-(1.96/speed+2.4)*h)
        v.x*=friction;v.z*=friction
      }
    }
    if(face){
      age+=h
      const yaw=w.y*Math.exp(-5.6*h)
      if(!flat){
        // Keep the residual spin about the vertical. The weight acts
        // through the centre, with the point of contact as the pivot.
        const horizontal=Math.hypot(normal.x,normal.z)
        tip.crossVectors(normal,up).multiplyScalar(face)
        const angle=Math.atan2(horizontal,face*normal.y)
        const pull=9.81/(1.25*radius)*Math.sin(angle)+340*angle
        w.multiplyScalar(Math.exp(-29*h))
        if(horizontal>1e-7)w.addScaledVector(tip,h*pull/horizontal)
        if(angle<.0015&&Math.hypot(w.x,w.z)<.06||age>.72){
          q.premultiply(turn.setFromUnitVectors(normal,tip.copy(up).multiplyScalar(face))).normalize()
          w.set(0,0,0);flat=true
          p.y=floor+half;v.y=0
        }
      }
      w.y=yaw
    }
    constrain(p,v,previous,!!face,h)
    return flat&&Math.abs(w.y)<.025&&Math.hypot(v.x,v.z)<.001
  }
  return dt=>{
    const count=Math.ceil(dt*240)
    for(let n=0;n<count;n++)if(advance(dt/count))return true
    return false
  }
}

function repel(p,v,x,z,gap){
  const dx=p.x-x,dz=p.z-z,d=Math.hypot(dx,dz)
  if(d>=gap)return
  const nx=d?dx/d:0,nz=d?dz/d:1
  p.x=x+nx*gap;p.z=z+nz*gap
  const inward=Math.min(0,v.x*nx+v.z*nz)
  v.x-=1.28*inward*nx;v.z-=1.28*inward*nz
}

// A pinch crops the view, not the physical desk. Apply the viewport walls
// at the overview scale, even when the current shot shows no ground at all.
function deskView(a){
  const lens=a.settings.lens
  if(!lens)return a
  return {
    camera:a.camera,get size(){return a.size},
    project(p){
      const xy=a.project(p),[w,h]=a.size,{zoom=1,panX=0,panY=0}=lens
      xy[0]=(xy[0]-w*(.5+panX))/zoom+w*.5
      xy[1]=(xy[1]-h*(.5+panY))/zoom+h*.5
      return xy
    },
    pointer(x,y){
      const [w,h]=a.size,{zoom=1,panX=0,panY=0}=lens
      return a.pointer((x-w*.5)*zoom+w*(.5+panX),(y-h*.5)*zoom+h*(.5+panY))
    }
  }
}

export function recordFloor(a,slots,spec,shadow,onImpact){
  const view=deskView(a),records=new Map(),edge=viewport(view,()=>{}),radius=spec.diameter/2
  const hitPoint=new Vector3(),normal=new Vector3()
  function face(i){
    const item=records.get(i)
    if(!item)return 'A'
    // The model's local +X normal is the A label.
    normal.copy(axis).applyQuaternion(item.disc.quaternion)
    const facing=item.fall?normal.dot(a.camera.position)-normal.dot(item.disc.position):normal.y
    return facing<0?'B':'A'
  }
  function hit(ray){
    let nearest=null
    for(const [index,{disc}] of records){
      const p=disc.position
      normal.copy(axis).applyQuaternion(disc.quaternion)
      const denom=ray.direction.dot(normal)
      if(Math.abs(denom)<1e-6)continue
      const d=hitPoint.subVectors(p,ray.origin).dot(normal)/denom
      if(d>0&&(!nearest||d<nearest.d)&&ray.at(d,hitPoint).distanceToSquared(p)<(radius+.002)**2)
        nearest={index,d,floor:true}
    }
    return nearest
  }
  // At a shallow angle the visible disc can be only a few pixels tall.
  // A long press on empty ground may still reach the closest resting centre.
  function nearby(x,y){
    let pick=null,range=18
    for(const [index,{disc,fall}] of records){
      if(fall)continue
      const [u,v]=a.project(disc.position),distance=Math.hypot(x-u,y-v)
      if(distance<range){pick=index;range=distance}
    }
    return pick
  }
  function take(index){
    const item=records.get(index)
    if(!item)return null
    records.delete(index)
    item.shade(item.disc.position,0,1,0)
    return {position:item.disc.position.clone(),rotation:item.disc.quaternion.clone(),item}
  }
  function restore(index,{item,position,rotation}){
    item.disc.position.copy(position)
    item.disc.quaternion.copy(rotation)
    records.set(index,item)
  }
  // A line of touching discs can pin the next one between a neighbour and
  // the cabinet. Find the nearest reachable space rather than pushing an
  // earlier record underneath the machine or off the bottom of the shot.
  function freeSpot(index,p){
    const [width,height]=a.size,point=new Vector3(),step=radius/6
    // On desktop, moving the cursor down to pick up a record also lowers
    // the lens. Keep the centre reachable through that change of view.
    const follow=!a.touch&&!a.reduced&&a.settings.lens?.follow
    const reach=follow?height*.115:0,inset=follow?Math.max(32,width*.07):32
    function clear(x,z){
      if(x<.409+radius&&z<.008+radius)return false
      for(const [key,other] of records){
        if(key===index)continue
        const q=other.spot||other.disc.position
        if(Math.hypot(x-q.x,z-q.z)<2*radius+.001)return false
      }
      point.set(x,floor+spec.thickness/2,z)
      const [u,v]=view.project(point)
      const bottom=height-Math.max(reach,u>width*.18&&u<width*.82?70:30)
      if(u<inset||u>width-inset||v<24||v>bottom)return false
      for(let i=0;i<8;i++){
        const angle=i*Math.PI/4
        const [left,top]=view.project(point.set(x+radius*Math.cos(angle),point.y,z+radius*Math.sin(angle)))
        if(left<6||left>width-6||top<6||top>height-8)return false
      }
      point.set(x,floor+spec.thickness/2,z)
      return true
    }
    if(clear(p.x,p.z))return point
    for(let d=step;d<.95;d+=step){
      const count=Math.ceil(2*Math.PI*d/step)
      for(let j=0;j<count;j++){
        const angle=2*Math.PI*j/count
        if(clear(p.x+d*Math.cos(angle),p.z+d*Math.sin(angle)))return point
      }
    }
    // A close-up can exclude the whole desk. Keep the world-space contact
    // height even if the first impact happened on the rim.
    return p.clone().setY(floor+spec.thickness/2)
  }
  function drop(index,momentum){
    const disc=slots[index].disc
    const shade=shadow(index)
    const item={disc,shade,spot:null}
    const constrain=(p,v,previous,grounded,h)=>{
      if(grounded&&Math.hypot(v.x,v.z)<.04){
        item.spot??=freeSpot(index,p)
        const k=1-Math.exp(-21*h)
        p.x+=(item.spot.x-p.x)*k
        p.z+=(item.spot.z-p.z)*k
        return
      }
      // Never convert vertical speed into a sideways launch at the edge.
      edge.contain(p,v,.012,true)
      if(p.y<floor+radius+.016)for(const [key,other] of records){
        if(key!==index)repel(p,v,other.disc.position.x,other.disc.position.z,2*radius+.001)
      }
      if(p.x<.409+radius&&p.z<.008+radius){
        if(previous.x>=.409+radius){
          p.x=.409+radius;v.x=Math.abs(v.x)*.35
        }else{
          p.z=.008+radius;v.z=Math.abs(v.z)*.35
        }
      }
    }
    item.fall=fallingRecord(disc,spec,momentum,speed=>onImpact(index,speed),constrain)
    records.set(index,item)
  }
  function frame(dt){
    let changed=false
    for(const item of records.values()){
      if(!item.fall)continue
      // Reduced motion displays the outcome in one draw, with identical
      // contact, overlap and picking rules.
      if(item.fall(a.reduced?1.6:dt)){
        if(item.spot)item.disc.position.copy(item.spot)
        item.spot=null
        item.fall=null
      }
      changed=true
    }
    return changed
  }
  function bodies(){
    return Array.from(records,([index,{disc,fall}])=>({index,disc,falling:!!fall}))
  }
  // A support can slide or lift even a settled record. Draw its shadow
  // after the desk has resolved all contacts for this frame.
  function shadows(){
    for(const {disc,shade} of records.values()){
      const p=disc.position
      shade(p,0,Math.max(0,p.y-floor-spec.thickness/2),a.settings.active.shadow*.52)
    }
  }
  return {face,hit,nearby,take,restore,drop,frame,bodies,shadows,has:i=>records.has(i)}
}
