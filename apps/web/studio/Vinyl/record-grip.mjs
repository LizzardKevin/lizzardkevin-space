import {Euler,MathUtils,Vector3} from 'three'

const clip=MathUtils.clamp

// The camera stops moving while a hand owns the pointer. Pick one working
// plane for the whole gesture, including the travel out of a case or off the desk.
export function recordPlane(eye,touch=false){
  const inward=new Vector3(.20,.227,-.075).sub(eye)
  const depth=Math.max(.08,inward.length()-.34)
  inward.normalize()
  const side=eye.x>.60&&eye.x-.135>1.38*(eye.z+.057)
  function point(ray,target,drop=0){
    // A portrait frame extends far beyond the old fixed desktop plane.
    // Keep the same point under the finger after orbiting to either side.
    if(touch){
      let distance=depth/Math.max(.12,ray.direction.dot(inward))
      if(ray.direction.y<-.001&&ray.origin.y>.044+drop)
        distance=Math.min(distance,(.044+drop-ray.origin.y)/ray.direction.y)
      // Pull the plane towards the eye along the same ray if it would
      // otherwise pass behind the cabinet at a wide left or right orbit.
      const front=ray.origin.z>.10&&ray.direction.z<0?(.10-ray.origin.z)/ray.direction.z:0
      const right=ray.origin.x>.50&&ray.direction.x<0?(.50-ray.origin.x)/ray.direction.x:0
      if(front||right)distance=Math.min(distance,Math.max(front,right))
      ray.at(distance,target)
      target.y=Math.max(.044,target.y-drop)
      return true
    }
    const t=side?(.60-ray.origin.x)/ray.direction.x:(.175-ray.origin.z)/ray.direction.z
    if(!(t>0&&Number.isFinite(t)))return false
    ray.at(t,target)
    target.y=clip(target.y-drop,.044,.591)
    if(side)target.z=clip(target.z,-.10,.38)
    else target.x=clip(target.x,-.203,.53)
    return true
  }
  return {point,side,touch}
}

// Pinch the upright record near its upper rim. Its local X is the spin axis.
// I/m = r²/2 around that axis and r²/4 around a diameter, plus the squared
// distance to the fingers. Project hand acceleration into the turned frame.
export function recordGrip(disc,{diameter},eye,reduced=false,plane=recordPlane(eye)){
  const radius=diameter/2,arm=.82*radius
  const spin=arm/(arm*arm+radius*radius/2)
  const lean=arm/(arm*arm+radius*radius/4)
  const hand=disc.position.clone(),pointer=hand.clone(),speed=new Vector3(),accel=new Vector3()
  const offset=new Vector3(),velocity=new Vector3(),omega=new Vector3()
  const {side}=plane
  // Solve wrist motion in one frame. Turning the vinyl over around its
  // vertical diameter leaves the grip point and inertia unchanged.
  const back=Math.cos(disc.rotation.y)<0
  const target=new Vector3(),p=disc.position,r=back?new Euler():disc.rotation
  function orient(turn=1){
    if(back)disc.rotation.set(-r.x,r.y+Math.PI*turn,-r.z,'YZX')
  }
  function drag(ray,dt,twist=0,atRack=false,surface=Infinity){
    // Keep the fingers at the upper rim so they don't cover the rising spine.
    if(!(dt>0&&plane.point(ray,target,atRack?arm:0)))return
    if(Number.isFinite(surface)){
      ray.at(surface,target)
      target.y+=radius+arm+.014
    }
    if(reduced){p.lerp(target,1-Math.exp(-24*dt));return}
    const wrist=Math.tanh(twist),span=Math.min(dt,.1),steps=Math.ceil(span*240),h=span/steps
    for(let i=1;i<=steps;i++){
      // Sample the whole stroke at low frame rates. Bound travel when pickup
      // finishes far from the pointer, without discarding the incoming speed.
      accel.lerpVectors(pointer,target,i/steps).sub(hand).clampLength(0,.105).multiplyScalar(42*42).addScaledVector(speed,-84)
      speed.addScaledVector(accel,h)
      hand.addScaledVector(speed,h)
      const ax=14*Math.tanh(accel.x/14),az=14*Math.tanh(accel.z/14),gravity=9.81+6*Math.tanh(accel.y/6)
      const lift=Math.tanh(speed.y),sweep=Math.tanh(side?-speed.z:speed.x)
      // Keep the selected label facing the viewer, even from the far left.
      const bearing=Math.atan2(eye.x-hand.x,eye.z-hand.z)
      const yaw=bearing-1.04-.45*wrist-.18*sweep+.19*lift
      const s=Math.sin(r.y),c=Math.cos(r.y)
      omega.x+=h*(spin*(ax*s+az*c-gravity*Math.sin(r.x))+65*lift+38*wrist-60*r.x-11*omega.x)
      omega.y+=h*(285*clip(yaw-r.y,-.85,.85)-23*omega.y)
      omega.z+=h*(-lean*(ax*c-az*s+gravity*Math.sin(r.z))-62*sweep-66*r.z-12*omega.z)
      r.set(r.x+h*omega.x,r.y+h*omega.y,r.z+h*omega.z,'YZX')
      orient()
      offset.set(0,arm,0).applyQuaternion(disc.quaternion)
      velocity.copy(p)
      p.copy(hand).sub(offset)
      p.y+=arm
      // Keep the full radius outside the front-right corner during pickup.
      if(side&&!plane.touch)p.z=Math.max(p.z,.52-p.x)
      velocity.subVectors(p,velocity).multiplyScalar(1/h)
    }
    pointer.copy(target)
  }
  // Both existing paths start at rest. Add the outgoing position and angular
  // tangents after sampling the path (seat resets rotation), fading them to
  // zero before the record reaches either the spindle or the sleeve.
  function handoff(seconds,path,returning=false){
    if(reduced)return path
    const {x,y,z}=r,settle=Math.min(.28,seconds*(back&&returning?.27:.9))
    return t=>{
      const time=seconds*t,u=Math.min(1,time/settle)
      if(u===1)disc.rotation.set(0,back&&!returning?Math.PI:0,0,'YXZ')
      path(t)
      if(u===1)return
      const k=(1-u)**2,pose=k*(1+2*u),turn=time*k*(1-u)
      r.set(x*pose+omega.x*turn,y*pose+omega.y*turn,z*pose+omega.z*turn,'YZX')
      orient(returning?pose:1)
      p.addScaledVector(velocity,time*k*Math.exp(-24*time))
      p.y=Math.max(.044,p.y)
    }
  }
  function momentum(){
    // YZX angles rotate around different axes. Transfer the derivative of
    // that pose in world coordinates, not three unrelated Euler speeds.
    const s=Math.sin(r.y),c=Math.cos(r.y),x=omega.x*Math.cos(r.z)
    return {velocity,spin:new Vector3(c*x+s*omega.z,omega.y+omega.x*Math.sin(r.z),c*omega.z-s*x)}
  }
  return {drag,handoff,momentum}
}
