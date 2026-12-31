import {MathUtils,Vector3} from 'three'

const clip=MathUtils.clamp

// The camera stops moving while a hand owns the pointer. Pick one working
// plane for the whole gesture, including the travel out of a case or off the desk.
export function recordPlane(eye){
  const side=eye.x>.60&&eye.x-.135>1.38*(eye.z+.057)
  function point(ray,target,drop=0){
    const t=side?(.60-ray.origin.x)/ray.direction.x:(.175-ray.origin.z)/ray.direction.z
    if(!(t>0&&Number.isFinite(t)))return false
    ray.at(t,target)
    target.y=clip(target.y-drop,.044,.591)
    if(side)target.z=clip(target.z,-.10,.38)
    else target.x=clip(target.x,-.203,.53)
    return true
  }
  return {point,side}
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
  const target=new Vector3(),p=disc.position,r=disc.rotation
  function drag(ray,dt,twist=0,atRack=false){
    // Keep the fingers at the upper rim so they don't cover the rising spine.
    if(!(dt>0&&plane.point(ray,target,atRack?arm:0)))return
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
      // A relaxed grip should show the A face, including from the far left.
      const bearing=Math.atan2(eye.x-hand.x,eye.z-hand.z)
      const yaw=bearing-1.04-.45*wrist-.18*sweep+.19*lift
      const s=Math.sin(r.y),c=Math.cos(r.y)
      omega.x+=h*(spin*(ax*s+az*c-gravity*Math.sin(r.x))+65*lift+38*wrist-60*r.x-11*omega.x)
      omega.y+=h*(285*clip(yaw-r.y,-.85,.85)-23*omega.y)
      omega.z+=h*(-lean*(ax*c-az*s+gravity*Math.sin(r.z))-62*sweep-66*r.z-12*omega.z)
      r.set(r.x+h*omega.x,r.y+h*omega.y,r.z+h*omega.z,'YZX')
      offset.set(0,arm,0).applyQuaternion(disc.quaternion)
      velocity.copy(p)
      p.copy(hand).sub(offset)
      p.y+=arm
      // Keep the full radius outside the front-right corner during pickup.
      if(side)p.z=Math.max(p.z,.52-p.x)
      velocity.subVectors(p,velocity).multiplyScalar(1/h)
    }
    pointer.copy(target)
  }
  // Both existing paths start at rest. Add the outgoing position and angular
  // tangents after sampling the path (seat resets rotation), fading them to
  // zero before the record reaches either the spindle or the sleeve.
  function handoff(seconds,path){
    if(reduced)return path
    const {x,y,z}=r,settle=Math.min(.28,seconds*.9)
    return t=>{
      path(t)
      const time=seconds*t,u=Math.min(1,time/settle)
      if(u===1){r.set(0,0,0,'YXZ');return}
      const k=(1-u)**2,pose=k*(1+2*u),turn=time*k*(1-u)
      r.set(x*pose+omega.x*turn,y*pose+omega.y*turn,z*pose+omega.z*turn,'YZX')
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
