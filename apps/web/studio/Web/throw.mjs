import * as T from 'three'
const V=T.Vector3,clamp=T.MathUtils.clamp

// Estimate the user's last stroke from event times. The visible mesh trails the
// hand on a spring, so its velocity would still be nonzero after a deliberate stop.
export function stroke(x,y,at){
 const points=[{x,y,at}]
 function sample(x,y,t){
   const last=points.at(-1)
   if(last.x===x&&last.y===y)return
   const dt=t-last.at
   if(dt<1){Object.assign(last,{x,y,at:t});return}
   points.push({x,y,at:t})
   while(points.length>2&&points[1].at<t-112)points.shift()
 }
 function velocity(t){
   const p=points.at(-1)
   const delay=Math.max(0,t-p.at)
   if(points.length<2||delay>=108)return null
   let dx=0,dy=0,total=0
   for(let n=points.length-1;n>0;n--){
      const b=points[n],a=points[n-1]
      if(b.at<=p.at-100)break
      const dt=b.at-a.at
      if(dt>265)break
      const weight=Math.exp((b.at-p.at)/56)*Math.min(1,(b.at-p.at+100)/dt)
      dx+=(b.x-a.x)*weight;dy+=(b.y-a.y)*weight;total+=dt*weight
   }
   const gain=1000/Math.max(total,13)*(1-T.MathUtils.smoothstep(delay,24,108))
   if(Math.hypot(dx,dy)<4||Math.hypot(dx,dy)*gain<125)return null
   return [dx*gain,dy*gain]
 }
 return {sample,velocity}
}

// Surface normals are reconstructed in world space from the same optical
// mapping as picking. Grounded pieces collide in XZ, so a side wall cannot
// launch a resting card upwards or bury it below the desk.
export function viewport(a,impact){
 const forward=new V(),right=new V(),up=new V(),normal=new V(),rel=new V(),edge=new V(),rebound=new V()
 let bounced=0
 function contain(p,v,r,grounded=false){
    const cam=a.camera
    const [W,h]=a.size
    const [x,y]=a.project(p)
    const left=5,top=5,bottom=h-(x>W*.18&&x<W*.82?62:8)
    forward.set(0,0,-1).applyQuaternion(cam.quaternion)
    right.set(1,0,0).applyQuaternion(cam.quaternion)
    up.set(0,1,0).applyQuaternion(cam.quaternion)
    const depth=rel.subVectors(p,cam.position).dot(forward)
    if(depth<.001)return
    // Moving circular support, including the far corners of a spinning card.
    const safe=Math.min(r+.002,depth*.115)
    function wall(xx,yy,tangent,sign){
       edge.copy(a.pointer(xx,yy).ray.direction)
       normal.copy(tangent).multiplyScalar(sign)
       normal.addScaledVector(forward,-normal.dot(edge)/forward.dot(edge)).normalize()
       const dist=rel.subVectors(p,cam.position).dot(normal)
       if(dist>=safe)return
       if(grounded||yy===bottom&&p.y<.038)normal.y=0
       const scale=normal.length()
       if(scale<.016)return
       normal.multiplyScalar(1/scale)
       p.addScaledVector(normal,(safe-dist+.00008)/scale)
       const incoming=-normal.dot(v)
       if(incoming<=0)return
       // Low-speed contacts settle instead of chattering against the border.
       const restore=incoming<.12?0:grounded?.49:.64
       // The border is a visual boundary. A mirror bounce in the slanting
       // frustum plane would add depth and hide thrown objects behind the cups.
       if(tangent===right){
          rebound.copy(right).multiplyScalar(sign)
          if(grounded)rebound.y=0
          const approach=rebound.dot(normal)
          if(approach>.28){
             const speed=v.length()
             v.addScaledVector(rebound,(1+restore)*incoming/approach)
             v.clampLength(0,speed)
          }else v.addScaledVector(normal,(1+restore)*incoming)
       }else v.addScaledVector(normal,(1+restore)*incoming)
       if(incoming>.20){bounced++;impact(incoming,2*xx/W-1)}
    }
    const xx=clamp(x,left,W-left),yy=clamp(y,top,bottom)
    if(x<W*.5)wall(left,yy,right,1)
    else wall(W-left,yy,right,-1)
    if(y<h*.5)wall(xx,top,up,-1)
    else wall(xx,bottom,up,1)
 }
 return {contain,get bounces(){return bounced}}
}
export function toss(a,rig,act,at){
 if(a.reduced||!act.stroke||!act.drag)return
 const gesture=act.stroke.velocity(at)
 if(!gesture)return
 const [vx,vy]=gesture
 const cable=act.id==='jack',paper=act.id==='paper'
 const origin=cable?rig.lead.grip():paper?rig.paper.grabbed?.sheet.position:rig.loose.node(rig.cardIndex(act.index)).position
 if(!origin)return
 const relative=origin.clone().sub(a.camera.position)
 const depth=relative.dot(a.camera.getWorldDirection(new V()))
 const metres=2*Math.tan(a.camera.fov*Math.PI/360)*Math.max(depth,.16)/a.size[1]
 const velocity=new V(vx,-vy,0).applyQuaternion(a.camera.quaternion)
    .multiplyScalar(metres*(cable?.90:paper?.64:.98))
 const speed=velocity.length()
 if(speed<.09)return
 // Lifting a key as it leaves the fingers gives even a horizontal toss a small arc.
 velocity.y+=Math.min(.34,speed*.14)
 velocity.clampLength(0,cable?2.55:paper?1.98:3.18)
 const cue=cable?'touch':paper?'paperDrop':act.index<13?'sdDrop':'usbDrop'
 const bounds=viewport(a,(strength,pan)=>rig.fx.play(cue,{pan,gain:clamp(strength*.47,.23,1),rate:1.14}))
 if(speed>.38)rig.fx.play('air',{pan:clamp(vx/3100,-.8,.8),gain:clamp(speed*.34,.2,.9),rate:cable?1.1:1.32})
 return Object.assign(bounds,{velocity})

}
