import * as T from 'three'

const {sin,cos,exp,sqrt,max,min,abs}=Math
const {clamp,smoothstep}=T.MathUtils
const V=T.Vector3
const delta=new V(),next=new V(),rot=new T.Quaternion()
const euler=new T.Euler(0,0,0,'YXZ')

// Closed-form damped oscillator, with the same loss/rate convention as the
// media on the tray. A change of target preserves velocity across frames.
export function spring(x,v,target,loss,rate,t){
  const s=sin(rate*t)/rate,c=cos(rate*t),f=exp(-loss*t),d=x-target
  return [target+f*(d*c+(v+loss*d)*s),f*(v*(c-loss*s)-(loss*loss+rate*rate)*d*s)]
}
export function pick(profile,part,point,ray,scale) {
  const lever=profile.centre.clone().sub(part)
  const inertia=profile.radius2+lever.x*lever.x+lever.y*lever.y
  const rate=clamp(sqrt(9.81*max(.04,abs(lever.y))/(scale*inertia)),9.4,16)
  return {part,lever,inertia,rate,age:0,rollSpeed:0,aim:point.clone(),
    drive:new V(),pointer:ray.clone(),axis:ray.direction.clone(),depth:ray.origin.distanceTo(point),
    last:point.clone(),momentum:new V(),lastTilt:0,guideAge:0}
}

// The point touched is the hinge. A transverse acceleration of the hand
// produces opposite torques above and below the centre of mass. Sampling on
// the original depth plane avoids treating the automatic lift as a flick.
export function swing(g,turn,roll,scale,t,reduced) {
  const ray=g.pointer
  const d=g.depth/max(.3,g.axis.dot(ray.direction))
  ray.at(d,next)
  const deltaV=delta.subVectors(next,g.aim).multiplyScalar(1/max(.004,t))
  g.aim.copy(next)
  deltaV.clampLength(0,1.32).sub(g.drive).multiplyScalar(1-exp(-t*21))
  g.drive.add(deltaV)
  deltaV.applyQuaternion(rot.setFromEuler(euler.set(-.22,turn,0,'YXZ')).invert())
  const {x,y}=g.lever
  const impulse=(y*deltaV.x-x*deltaV.y)/g.inertia
  g.rollSpeed=clamp(g.rollSpeed+1.32*impulse/sqrt(scale),-9.6,9.6)
  const rest=clamp(-x*.028/g.inertia,-.153,.153)
  const [q,w]=spring(roll,g.rollSpeed,rest,6.8,g.rate,t)
  g.rollSpeed=abs(q)>.47?w*.3:w
  return reduced?0:clamp(q,-.47,.47)
}

export function followPoint(g,rotation,scale,bottom,safe,desk,goal) {
  const arm=delta.copy(g.part).multiplyScalar(scale).applyEuler(rotation)
  const ray=g.pointer
  const pull=smoothstep(g.age,0,.21)
  let d=(g.depth-.068*scale*pull)/max(.3,ray.direction.dot(g.axis))
  if(g.reach!=null){
    const height=max(.012,arm.y-scale*bottom+.009)
    const seat=g.reach-height/max(.17,-ray.direction.y)
    d+=max(0,min(1,(g.reach-g.depth)/.05))*(seat-d)
  }
  const cross=ray.intersectBox(safe,next)
  if(cross&&!safe.containsPoint(ray.origin))d=min(d,ray.origin.distanceTo(cross)-.002)
  if(ray.direction.y<-.0001)d=min(d,(desk+scale*(.013*pull-bottom)+arm.y-ray.origin.y)/ray.direction.y)
  ray.at(max(.027,d),goal).sub(arm)
  goal.y=max(desk-scale*bottom,goal.y)
}
