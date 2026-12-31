import * as T from 'three'
const {sin,cos,PI,abs,hypot,max,min}=Math

// Clearance discs follow the lower bout, waist, neck and machine heads.
// Use the release position if it fits. Only divert the fall when the predicted
// resting position would bury part of the instrument or put it off screen.
const shape=[[.018,.028],[.045,.041],[.079,.031],[.105,.016],[.132,.01],[.16,.01],[.19,.01],[.218,.009],[.24,.017],[.255,.009]]
const probe=new T.Vector3(),ray=new T.Ray(),crossing=new T.Vector3()
function obstacles(scene,own) {
  const list=[]
  for(const place of scene){
    const p=place.stand.position
    if(p.y<.01)list.push([p.x,p.z,.044*place.scale])
    if(place===own)continue
    const t=place.instrument
    if(t.position.y>.10)continue
    for(const [y,r] of shape){
      const q=probe.set(0,y*place.scale,0).applyQuaternion(t.quaternion).add(t.position)
      list.push([q.x,q.z,r*place.scale])
    }
  }
  return list
}
export function rest(a,scene,own,point,velocity,yaw,floor,cabinet,safe){
  ray.origin.copy(a.camera?.position??a.pointer(0,0).ray.origin)
  const avoid=obstacles(scene,own),s=own.scale
  // A turned neck can sweep over the row of dropped media, even if
  // both bodies are well clear. Include their current table footprints.
  const tray=a.root?.getObjectByName('Carry_Assembly')
  for(const card of tray?.children??[]){
    if(!/^Carry_(?:SD|USB)\d+$/.test(card.name)||card.position.y>floor+.018)continue
    const box=new T.Box3().setFromObject(card)
    if(box.isEmpty())continue
    box.getCenter(probe)
    avoid.push([probe.x,probe.z,.5*hypot(box.max.x-box.min.x,box.max.z-box.min.z)])
  }
  const [w,h]=a.size??[Infinity,Infinity]
  const x0=T.MathUtils.clamp(point.x+velocity.x*.066,-.415,.67)
  const z0=T.MathUtils.clamp(point.z+velocity.z*.066,-.315,.307)
  const xz=new T.Vector3(x0,floor,z0)
  let score=Infinity,angle=yaw
  for(const d of [0,.018,.037,.062,.091,.13,.183,.25,.33]){
    if(d>score)break
    for(let k=0;k<(d?12:1);k++){
      const x=x0+d*sin(k*PI/6),z=z0+d*cos(k*PI/6)
      if(safe.containsPoint(probe.set(x,.01,z)))continue
      for(let i=0;i<16;i++){
        const change=(i%2?1:-1)*Math.ceil(i/2)*PI/8
        const dir=yaw+change,u=-sin(dir),v=-cos(dir)
        let cost=d+.055*s*abs(change)
        if(cost>=score)continue
        for(const [y,radius] of shape) {
          const r=s*radius,X=x+u*y*s,Z=z+v*y*s
          // Keep the screen, rack, headphones, stands and other bass clear.
          const dx=max(-.182-X,X-.409,0),dz=max(-.185-Z,Z-.002,0)
          let depth=max(0,r+.003-hypot(dx,dz),-.503-X,X-.731,-.435-Z,Z-.402)
          for(const [ox,oz,or] of avoid)depth=max(depth,or+r+.003-hypot(X-ox,Z-oz))
          if(depth>0)cost+=.25+depth*30
          if(cost>=score)break
          probe.set(X,floor+.006,Z)
          ray.direction.subVectors(probe,ray.origin).normalize()
          if(ray.intersectBox(cabinet,crossing)&&crossing.distanceToSquared(ray.origin)<probe.distanceToSquared(ray.origin)){
            cost+=y<.10?1.35:.38
            if(cost>=score)break
          }
          const [px,py]=a.project(probe)
          const rect=max(0,17-px,px-w+17,17-py,py-h+17)
          if(rect>0)cost+=(rect/min(w,h)*.84+.058)*(y<.1?5:1)
          else if(py>h-56&&abs(px-w/2)<360)cost+=y<.1 ? .073 : .018
          if(cost>=score)break
        }
        if(cost<score){score=cost;xz.set(x,floor,z);angle=dir}
      }
    }
  }
  return {xz,angle}
}
