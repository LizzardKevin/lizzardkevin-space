import * as T from 'three'

const {clamp,damp,smoothstep}=T.MathUtils
const V=T.Vector3
const floor=-.022
const cabinet=new T.Box3(new V(-.007,floor,-.158),new V(.409,.381,.001))

export function bindCarry(a,dock,journal,shadow){
 const startYaw=dock.rotation.y
 const body=new T.Box3(),span=new T.Box3()
 const cases=[{box:cabinet,safe:new T.Box3()}]
 // The journal meshes have their local transforms baked by makeObject.
 for(const mesh of journal.children){
    mesh.geometry.computeBoundingBox()
    body.union(mesh.geometry.boundingBox)
 }
 const origin=new V(),position=new V(),ground=new V(),arm=new V(),point=new V(),block=new V()
 const q=new T.Quaternion(),matrix=new T.Matrix4(),attitude=new T.Euler(0,0,0,'YXZ')
 const axis=new V(0,1,0),ray=new T.Ray(),shadeOffset=shadow.position.clone()
 let reach=1,narrow,lastProgress,placed=false,handle=null,fall=null,scale=1,tilt=0,bank=0,yaw=0
 function initial(){
    const mobile=a.size[0]/a.size[1]<.79
    if(mobile===narrow||handle||fall||placed)return false
    narrow=mobile
    scale=narrow?.82:1
    dock.position.set(narrow?.475:.499,floor,narrow?.031:-.176)
    dock.scale.setScalar(scale)
    dock.updateMatrixWorld(true)
    position.copy(dock.position)
    ground.copy(position)
    return true
 }
 function surroundings(){
    // Read only on pickup. The controller and camera can move between grabs.
    cases.length=1
    for(const object of a.scene.children){
       if(object.name!=='A7_IV'&&object.name!=='Pad_Assembly')continue
       const box=new T.Box3().setFromObject(object)
       if(!box.isEmpty())cases.push({box,safe:new T.Box3()})
    }
    const cups=a.chosen?.('HP_Headset')
    if(cups)cases.push({box:new T.Box3().setFromObject(cups),safe:new T.Box3()})
 }
 function orient(){
    q.setFromEuler(attitude.set(tilt,startYaw+yaw,bank))
    matrix.makeRotationFromQuaternion(q).scale(point.setScalar(scale))
    span.copy(body).applyMatrix4(matrix)
    for(const {box,safe} of cases){
       safe.min.copy(box.min).addScalar(-.003).sub(span.max)
       safe.max.copy(box.max).addScalar(.003).sub(span.min)
       if(box===cabinet)safe.max.y+=.165
    }
 }
 function display(progress){
    lastProgress=progress
    journal.scale.setScalar(reach)
    journal.position.copy(position).addScaledVector(arm,1-reach).sub(dock.position).applyAxisAngle(axis,-startYaw).divideScalar(scale)
    journal.rotation.set(tilt,yaw,bank,'YXZ')
    journal.updateMatrixWorld()
    contactShadow()
 }
 function contactShadow(){
    const lift=Math.max(0,journal.position.y+(dock.position.y-floor)/scale)
    const opacity=(1-clamp(lastProgress/.37,0,1))/(1+lift*70)
    shadow.visible=opacity>0
    shadow.material.opacity=opacity
    shadow.scale.setScalar(1+Math.min(.9,lift*3.1))
    shadow.position.copy(shadeOffset).applyAxisAngle(axis,yaw)
    shadow.position.x+=journal.position.x+lift*.13
    shadow.position.z+=journal.position.z-lift*.055
    shadow.rotation.set(-Math.PI/2,yaw,0,'YXZ')
 }
 function hit(picker){
    const direct=picker.intersectObject(journal,true)[0]
    const lift=position.y-floor
    if(direct||handle||fall||lift<=0)return direct
    // Also test the solid at rest, so lifting a thin edge does not turn
    // the hover off under a stationary pointer.
    const originY=picker.ray.origin.y
    picker.ray.origin.y+=lift
    try{
       const edge=picker.intersectObject(journal,true)[0]
       if(edge)edge.point.y-=lift
       return edge
    }finally{picker.ray.origin.y=originY}
 }
 function press(act,x,y){
    const normal=a.camera.getWorldDirection(new V())
    normal.y*=smoothstep(Math.abs(normal.y),.69,.97)
    normal.normalize()
    const catchIt=!!fall
    surroundings()
    handle={
       act,x,y,startX:x,startYaw:yaw,oldYaw:fall?.yaw??yaw,
       pivot:journal.worldToLocal(act.point.clone()),
       normal,depth:origin.subVectors(act.point,a.camera.position).dot(normal),
       distance:act.point.distanceTo(a.camera.position),held:catchIt||!!act.hold,age:0,lift:0,time:performance.now(),side:0
    }
    fall=null
    a.invalidate()
    return true
 }
 function move(act,x,y){
    const g=handle
    if(g?.act!==act)return false
    g.x=x;g.y=y
    if(act.drag)g.held=true
    a.invalidate()
    return true
 }
 function follow(g,dt){
    const [w,h]=a.size
    const dx=g.x-g.startX
    const fraction=a.reduced?1:smoothstep(g.lift+=dt,0,.16)
    const swing=clamp(dx/Math.min(w,h),-.6,.6)
    const move=clamp((swing-g.side)*2,-.15,.15)
    g.side=swing
    const turn=g.startYaw+(g.act.twist??swing*.68)
    yaw=a.reduced?turn:damp(yaw,turn,22,dt)
    bank=a.reduced?0:damp(bank,fraction*(g.pivot.x*2.15-move),19,dt)
    tilt=a.reduced?0:damp(tilt,-fraction*g.pivot.z*1.54,19,dt)
    orient()
    // Translate the ray by the rotated grip, so a bank never slides the
    // picked corner away from the pointer. Pull towards the eye at the desk.
    arm.copy(g.pivot).multiplyScalar(scale).applyQuaternion(q)
    ray.copy(a.pointer(clamp(g.x,0,w),clamp(g.y,0,h)).ray)
    ray.origin.sub(arm)
    let t=g.depth/Math.max(.18,g.normal.dot(ray.direction))
    const bottom=floor-span.min.y
    const raised=bottom+fraction*.043*scale
    if(ray.direction.y<-.01)t=Math.min(t,(raised-ray.origin.y)/ray.direction.y)
    // A grazing ray can cross the clearance envelope while the whole
    // object still fits next to the case. Only divert an actual collision.
    if(g.clipped&&!a.reduced)t=Math.min(t,g.distance+1.06*dt)
    ray.at(t,point)
    if(!g.clipped)g.clipped=cases.some(c=>c.safe.containsPoint(point))
    if(g.clipped)for(const {safe} of cases){
       if(ray.intersectBox(safe,block))t=Math.min(t,ray.origin.distanceTo(block)-.001)
    }
    t=Math.max(a.camera.near+.13,t)
    if(!a.reduced){
       // At an edge the near and far solutions need not be continuous.
       // Conserve the apparent size about the pivot through a depth change.
       if(t<g.distance-.035)reach=Math.max(.35,reach*t/g.distance)
       else reach=damp(reach,1,9,dt)
       if(1-reach<.0001)reach=1
    }
    g.distance=t
    ray.at(t,position)
    position.y=Math.max(position.y,bottom)
    clearCase()
 }
 function clearCase(){
    for(const {safe} of cases){
       if(!safe.containsPoint(position))continue
       const {min,max}=safe
       if(fall&&max.y-position.y<.035){
          position.y=max.y+.0001
          fall.vy=0
          continue
       }
       const d=Math.min(position.x-min.x,max.x-position.x,position.z-min.z,max.z-position.z)
       if(d===position.x-min.x)position.x=min.x-.0001
       else if(d===max.x-position.x)position.x=max.x+.0001
       else if(d===position.z-min.z)position.z=min.z-.0001
       else position.z=max.z+.0001
    }
 }
 function landing(){
    const [w,h]=a.size
    const x=clamp(position.x,-.38,.65),z=clamp(position.z,-.32,.32)
    const view=a.canvas.getBoundingClientRect()
    const controls=[]
    for(const node of a.canvas.parentElement.querySelectorAll('.views,#cameraLock')){
       const rect=node.getBoundingClientRect()
       if(!rect.width||!rect.height||getComputedStyle(node).visibility==='hidden')continue
       controls.push({x:rect.left-view.left,y:rect.top-view.top,r:rect.right-view.left,b:rect.bottom-view.top})
    }
    // Test projected corners of the resting model, including the binding
    // and bookmark. The bottom toolbar has a different width on each view.
    const corners=[]
    for(const x of [body.min.x,body.max.x])for(const y of [0,body.max.y])for(const z of [body.min.z,body.max.z]){
       corners.push(new V(x,y,z).applyMatrix4(matrix))
    }
    const margin=Math.max(4,Math.min(w,h)*.009)
    const candidate=new V()
    let best=Infinity
    const [aimX]=a.project(position)
    ray.origin.copy(a.camera.position)
    for(const r of [0,.016,.032,.052,.075,.103,.137,.175,.22,.27,.32,.36,.4,.45,.51,.58,.68,.84]){
       if(r>=best)break
       const n=r>.16?64:r?24:1
       for(let i=0;i<n;i++){
          const angle=i*Math.PI*2/n
          candidate.set(x+r*Math.cos(angle),floor,z+r*Math.sin(angle))
          if(candidate.x<-.4||candidate.x>.66||candidate.z<-.35||candidate.z>.34)continue
          if(cases.some(c=>c.safe.containsPoint(candidate)))continue
          point.copy(candidate);point.y+=.015*scale
          ray.direction.subVectors(point,ray.origin).normalize()
          if(cases.some(c=>ray.intersectBox(c.box,block)&&block.distanceToSquared(ray.origin)<point.distanceToSquared(ray.origin)))continue
          const [cx,cy]=a.project(point)
          if(cx<margin||cx>w-margin||cy<margin||cy>h-margin)continue
          if(controls.some(b=>cx>b.x&&cx<b.r&&cy>b.y&&cy<b.b))continue
          let left=w,right=0,top=h,bottom=0,hidden=0
          for(const corner of corners){
             const [u,v]=a.project(point.copy(candidate).add(corner))
             ray.direction.subVectors(point,ray.origin).normalize()
             if(ray.intersectBox(cabinet,block)&&block.distanceToSquared(ray.origin)<point.distanceToSquared(ray.origin))hidden++
             left=Math.min(left,u);right=Math.max(right,u)
             top=Math.min(top,v);bottom=Math.max(bottom,v)
          }
          let clip=Math.max(0,margin-left,right+margin-w,margin-top,bottom+margin-h)
          for(const b of controls){
             clip=Math.max(clip,margin+Math.min(bottom-b.y,b.b-top,right-b.x,b.r-left))
          }
          // A cramped close-up may have no fully visible landing. Even then
          // keep the largest possible portion and a clear grab point.
          const cost=r+Math.abs(cx-aimX)*.28/w+hidden*.09+(clip>0?1+clip*.02:0)
          if(cost<best){best=cost;ground.copy(candidate)}
       }
    }
 }
 // Direct drops are the common case. A release on the opposite side of
 // the cabinet needs a continuous path around its footprint, not a series
 // of independent pushes towards whichever wall is currently closest.
 function route(){
    const inside=(p,b)=>p.x>b.min.x&&p.x<b.max.x&&p.z>b.min.z&&p.z<b.max.z
    const obstacles=cases.map(c=>c.safe).filter(b=>b.min.y<=floor&&!inside(position,b))
    function clear(p,q){
       for(const {min,max} of obstacles){
          if(Math.max(p.x,q.x)<=min.x||Math.min(p.x,q.x)>=max.x||
             Math.max(p.z,q.z)<=min.z||Math.min(p.z,q.z)>=max.z)continue
          const dx=q.x-p.x,dz=q.z-p.z
          const det=dz*(2*p.x-min.x-max.x)-dx*(2*p.z-min.z-max.z)
          if(Math.abs(det)<Math.abs(dz)*(max.x-min.x)+Math.abs(dx)*(max.z-min.z))return false
       }
       return true
    }
    const length=(p,q)=>Math.hypot(p.x-q.x,p.z-q.z)
    if(clear(position,ground))return [ground]
    const nodes=[{p:position,d:0},{p:ground,d:Infinity}]
    for(const {min,max} of obstacles)for(const x of [min.x-.006,max.x+.006])for(const z of [min.z-.006,max.z+.006]){
       const p=new V(x,floor,z)
       if(!obstacles.some(b=>inside(p,b)))nodes.push({p,d:Infinity})
    }
    for(;;){
       let next=null
       for(const n of nodes)if(!n.done&&n.d<(next?.d??Infinity))next=n
       if(!next||next===nodes[1])break
       next.done=true
       for(const n of nodes){
          if(n.done)continue
          const d=next.d+length(next.p,n.p)
          if(d<n.d&&clear(next.p,n.p)){n.d=d;n.prev=next}
       }
    }
    const path=[]
    for(let n=nodes[1];n&&n!==nodes[0];n=n.prev)path.unshift(n.p)
    return path
 }
 function settle(){
    position.copy(ground);yaw=fall.yaw
    bank=tilt=0
    reach=1
    fall=null
 }
 function release(act,cancel){
    const g=handle
    if(g?.act!==act)return false
    handle=null
    if(!g.held&&!act.drag&&performance.now()-g.time<220)return !cancel
    const moved=act.drag&&!cancel
    if(moved){
       follow(g,1/120)
       const x=tilt,z=bank
       tilt=bank=0;orient()
       landing()
       tilt=x;bank=z
       placed=true
    }
    fall={returning:!moved,start:position.clone(),yaw:moved?yaw:g.oldYaw,age:0,vy:0,
       duration:Math.max(.14,Math.sqrt(2*Math.max(0,position.y-floor)/9.81))}
    if(a.reduced||cancel){settle();display(lastProgress)}
    else{
       fall.length=0
       let from=fall.start
       fall.path=(moved?route():[ground]).map(to=>{
          const d=Math.hypot(from.x-to.x,from.z-to.z)
          const leg={from,to,d}
          fall.length+=d
          from=to
          return leg
       })
       fall.duration=Math.max(fall.duration,fall.length/1.95)
    }
    a.invalidate()
    return false
 }
 function drop(dt){
    const f=fall
    reach=damp(reach,1,22,dt)
    const t=smoothstep(f.age+=dt,0,f.duration)
    tilt*=Math.exp(-dt*20);bank*=Math.exp(-dt*20)
    yaw=damp(yaw,f.yaw,20,dt)
    orient()
    let left=t*f.length
    for(const {from,to,d} of f.path){
       if(left<=d+1e-8){
          point.lerpVectors(from,to,d?left/d:1)
          position.x=point.x;position.z=point.z
          break
       }
       left-=d
    }
    f.vy-=9.81*dt;position.y+=f.vy*dt
    clearCase()
    if(position.y<=floor-span.min.y){
       position.y=floor-span.min.y
       if(f.vy<-.6)f.vy*=-.14
       else if(t===1)settle()
       else f.vy=0
    }
 }
 function tick(dt,hover,progress){
    let dirty=initial()
    const g=handle
    if(g&&!g.held&&((g.age+=dt)>=.22||performance.now()-g.time>=220))g.held=true
    if(g?.held){
       follow(g,dt);dirty=true
    }else if(fall){
       for(let t=dt;t>0&&fall;t-=1/120)drop(Math.min(t,1/120))
       dirty=true
    }else if(!g){
       const target=floor+(!a.reduced&&hover&&!progress ? .006*scale : 0)
       if(position.y!==target){
          position.y=damp(position.y,target,22,dt)
          if(Math.abs(position.y-target)<.000035*scale)position.y=target
          dirty=true
       }
    }
    if(!dirty&&progress===lastProgress)return false
    display(progress)
    return true
 }
 initial()
 display(0)
 return {hit,press,move,release,tick,contactShadow,get held(){return !!handle?.held},get placed(){return placed},get falling(){return !!fall},
   get lifting(){return !!(handle?.held&&!handle.act.drag||fall?.returning)},
   dispose(){handle=null;fall=null}}
}
