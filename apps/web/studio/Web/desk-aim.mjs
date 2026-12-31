import {MathUtils,Vector3} from 'three'

// Orbit about a loose piece as the mouse approaches it. The viewing angle
// keeps following the pointer. Only the optical centre shifts, without
// moving a mesh, enlarging the click area or targeting its old position.
export function deskAim(camera){
  const point=new Vector3(),candidates=[]
  let read,previous=-Infinity,anchor=null,weight=0
  let dx=0,dy=0,settling=false
  function reset(){
    previous=-Infinity;anchor=null;weight=0;candidates.length=0
  }
  function aim(e,rect){
    if(!read||e.buttons||e.type!=='pointermove'||e.pointerType!=='mouse'){
      reset()
      return
    }
    if(e.timeStamp-previous>170){
      candidates.length=0
      for(const entry of read()){
        if(entry.fixed||entry.moving||entry.held||!entry.media)continue
        const at=entry.object.getWorldPosition(new Vector3())
        const p=at.clone().project(camera)
        if(Math.abs(p.x)<1.02&&Math.abs(p.y)<1.02)candidates.push({entry,at,p})
      }
    }
    previous=e.timeStamp
    const x=e.clientX-rect.left,y=e.clientY-rect.top
    const radius=Math.min(210,.24*rect.height,.19*rect.width)
    let nearest=radius
    anchor=null
    for(const item of candidates){
      const distance=Math.hypot(x-(item.p.x+1)*rect.width/2,y-(1-item.p.y)*rect.height/2)
      if(distance<nearest){nearest=distance;anchor=item}
    }
    weight=1-MathUtils.smoothstep(nearest,20,radius)
    settling=!!anchor||!!dx||!!dy
  }
  function track(dt,enabled){
    if(!enabled)return
    let x=0,y=0
    if(anchor){
      const {entry,p,at}=anchor
      if(entry.fixed||entry.held||entry.moving)reset()
      else{
        point.copy(at).project(camera)
        x=MathUtils.clamp((point.x-p.x)*.5,-.09,.09)*weight
        y=MathUtils.clamp((p.y-point.y)*.5,-.09,.09)*weight
      }
    }
    const blend=1-Math.exp(-dt*(anchor?24:11))
    dx+=(x-dx)*blend;dy+=(y-dy)*blend
    settling=Math.abs(x-dx)+Math.abs(y-dy)>.00003
    if(!settling){dx=x;dy=y}
  }
  return {bind(fn){read=fn},aim,track,reset,get x(){return dx},get y(){return dy},get settling(){return settling}}
}
