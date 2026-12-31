// The entire rig lives in SPACE_Tree coordinates, in metres, +Y up.
// A damped pendulum is attached to a fixed saddle. A position-based strand
// carries a moving endpoint, with two tangent pins at the strain reliefs.
import {Vector3 as V, Quaternion, Group, DynamicDrawUsage, MathUtils} from 'three'
import {deskContact} from './desk-contact.mjs'
const {clamp,smoothstep}=MathUtils
const step=1/120
const down=new V(0,-1,0), inward=new V(0,0,-1), up=new V(0,1,0)
const smooth=x=>smoothstep(x,0,1)
const read=a=>new V().fromArray(a)
const dist=(a,b)=>a.distanceTo(b)
const X=new V(1,0,0), Z=new V(0,0,1)
const vec=()=>new V()

// The original tube has 16 vertices per station, plus separate hard cap
// normals. Refit its existing buffers by parallel transport (no Frenet flips).
function tubeUpdater(wire,base,points,ring,radius){
  const g=wire.geometry
  const {position:p,normal:n}=g.attributes
  const count=points.length
  if(p.count!==ring*count+2*(ring+1)) throw Error('HP_Flex 需要保留原始管线的顶点和端盖顺序')
  p.setUsage(DynamicDrawUsage)
  n.setUsage(DynamicDrawUsage)
  wire.frustumCulled=false
  const c=[],s=[]
  for(let i=0;i<ring;i++){c.push(Math.cos(i*2*Math.PI/ring));s.push(Math.sin(i*2*Math.PI/ring))}
  const axis=vec(),x=vec(),y=vec(),normal=vec(),q=vec()
  return function update(){
    x.set(0,0,1)
    for(let i=0;i<count;i++){
      axis.subVectors(points[Math.min(count-1,i+1)],points[Math.max(0,i-1)]).normalize()
      y.crossVectors(axis,x)
      if(y.lengthSq()<1e-8)y.crossVectors(axis,up)
      y.normalize()
      x.crossVectors(y,axis)
      const last=i===count-1,cap=count*ring+(last?ring+1:0),end=last?1:-1
      for(let j=0;j<ring;j++){
        normal.copy(x).multiplyScalar(c[j]).addScaledVector(y,s[j])
        q.subVectors(points[i],base).addScaledVector(normal,radius)
        p.setXYZ(i*ring+j,q.x,q.y,q.z)
        n.setXYZ(i*ring+j,normal.x,normal.y,normal.z)
        if(!i||last){
          p.setXYZ(cap+j,q.x,q.y,q.z)
          n.setXYZ(cap+j,end*axis.x,end*axis.y,end*axis.z)
        }
      }
      if(!i||last){
        q.subVectors(points[i],base)
        p.setXYZ(cap+ring,q.x,q.y,q.z)
        n.setXYZ(cap+ring,end*axis.x,end*axis.y,end*axis.z)
      }
    }
    p.needsUpdate=n.needsUpdate=true
    g.computeBoundingSphere()
  }
}

// Collision boundary at the chassis corner. Keep the strand on the exposed
// left or front face, never let it tunnel through the case on a fast drag.
const caseX=-.006328015,caseZ=-.00386867
function outside(v,r){
  const side=caseX-r, front=caseZ+r
  if(v.x>side && v.z<front){
    if(v.x-side<front-v.z)v.x=side
    else v.z=front
  }
}

// Re-sample the authored slack loop at equal arc intervals for simulation.
// Rendering keeps the original 155 rings, including the two end planes.
function strand(points,rad,floor){
  const length=[0]
  for(let i=1;i<points.length;i++)length.push(length[i-1]+dist(points[i-1],points[i]))
  const total=length.at(-1), N=54, rest=total/N
  const x=[],prev=[]
  for(let i=0,k=1;i<=N;i++){
    const u=i*rest
    while(k<length.length-1&&length[k]<u)k++
    x.push(vec().lerpVectors(points[k-1],points[k],(u-length[k-1])/(length[k]-length[k-1])))
    prev.push(x[i].clone())
  }
  // One fixed material station under the fingers, not a second plug.
  // The neighbouring stations remain free to exchange tension and sag.
  let held=-1
  const initial=vec(),target=vec(),bound=vec(),pull=vec()
  const movable=i=>i>1&&i<N-1&&i!==held
  function grip(index){
    held=clamp(Math.round(length[index]/rest),2,N-2)
    initial.copy(x[held])
    target.copy(initial)
  }
  function drag(delta){
    target.copy(initial).add(delta)
    target.y=Math.max(floorY,target.y)
    outside(target,rad+.002)
  }
  function letGo(){
    if(held<0)return
    prev[held].lerp(x[held],.45)
    held=-1
  }
  function pinGrip(){
    // Project the moving constraint into the intersection of the reachable
    // spheres of each free half of the cord. Ends and reliefs stay attached.
    bound.copy(target)
    for(let j=0;j<3;j++){
      for(const end of [1,N-1]){
        const p=x[end],reach=Math.abs(held-end)*rest
        if(bound.distanceToSquared(p)>reach*reach)bound.sub(p).setLength(reach).add(p)
      }
      bound.y=Math.max(floorY,bound.y)
      outside(bound,rad+.0006)
    }
    prev[held].copy(x[held])
    pull.subVectors(bound,x[held]).multiplyScalar(.29).clampLength(0,.005)
    x[held].add(pull)
  }
  const d=vec(),v=vec(),a=vec(),b=vec()
  const floorY=floor+rad
  function solve(i,j,limit,stiffness,bend){
    const u=x[i],w=x[j]
    d.subVectors(w,u)
    const l=d.length()
    if(l<1e-9||(bend&&l>=limit))return
    const left=movable(i),right=movable(j)
    const f=(l-limit)/l*stiffness*(left&&right ? .5 : 1)
    if(left)u.addScaledVector(d,f)
    if(right)w.addScaledVector(d,-f)
  }
  function collide(){
    const clearance=rad+.00045,side=caseX-clearance,front=caseZ+clearance
    for(let i=2;i<N-1;i++){
      const u=x[i]
      u.y=Math.max(floorY,u.y)
      outside(u,clearance)
    }
    // Two legal knots on adjacent walls can still cut across the corner.
    // Move that chord onto the supporting tangent before fitting the tube,
    // so intermediate rings do not jump between the two nearest walls.
    for(let i=1;i<N-1;i++){
      const p=x[i],q=x[i+1]
      if(!((p.x>side&&q.z<front)||(q.x>side&&p.z<front)))continue
      const dx=q.x-p.x,dz=q.z-p.z
      const l=Math.hypot(dx,dz)
      if(l<1e-9)continue
      const nx=-Math.abs(dz)/l,nz=Math.abs(dx)/l
      const correction=(side-p.x)*nx+(front-p.z)*nz
      if(correction<=0)continue
      const shift=movable(i)&&movable(i+1)?correction:2*correction
      if(movable(i)){p.x+=nx*shift;p.z+=nz*shift}
      if(movable(i+1)){q.x+=nx*shift;q.z+=nz*shift}
    }
  }
  // Prevent a loose loop from passing through itself where it crosses on
  // the floor. Closest segment parameters distribute lift to adjacent knots.
  function crossing(){
    const gap=rad*2+.00065, reach=rest*2.6
    for(let i=2;i<N-2;i++){
      const p=x[i]
      for(let j=i+3;j<N-1;j++){
        const q=x[j]
        if(Math.abs(p.x-q.x)>reach||Math.abs(p.z-q.z)>reach||Math.abs(p.y-q.y)>reach)continue
        a.subVectors(x[i+1],p)
        b.subVectors(x[j+1],q)
        const det=a.x*b.z-a.z*b.x
        if(Math.abs(det)<1e-9)continue
        const dx=q.x-p.x,dz=q.z-p.z
        const u=(dx*b.z-dz*b.x)/det, w=(dx*a.z-dz*a.x)/det
        if(u<0||u>1||w<0||w>1)continue
        const dy=q.y+w*b.y-p.y-u*a.y
        if(Math.abs(dy)>=gap)continue
        const higher=dy>=0?j:i, frac=dy>=0?w:u
        const lift=(gap-Math.abs(dy))/(frac*frac+(1-frac)**2)
        if(movable(higher))x[higher].y+=lift*(1-frac)
        if(movable(higher+1))x[higher+1].y+=lift*frac
      }
    }
  }
  function integrate(start,tangent,tail,axis,desk){
    x[0].copy(start)
    x[1].copy(start).addScaledVector(tangent,rest)
    x[N].copy(tail)
    x[N-1].copy(tail).addScaledVector(axis,-rest)
    if(held>=0)pinGrip()
    for(let i=2;i<N-1;i++){
      if(i===held)continue
      const p=x[i],old=prev[i]
      v.subVectors(p,old).multiplyScalar(p.y<=floorY+.00008 ? .72 : .984)
      old.copy(p)
      p.add(v.clampLength(0,.015))
      p.y-=9.81*step*step
    }
    if(desk)desk.links(x,prev,rad,true)
    // A long-range constraint prevents elastic stretching near full reach.
    const taut=dist(start,tail)/total
    for(let iter=0;iter<16;iter++){
      for(let k=0;k<N-1;k++){
        const i=iter%2?k:N-2-k
        solve(i,i+2,rest*1.936,.39,true)
      }
      for(let k=1;k<N-1;k++){
        const i=iter%2?k:N-1-k
        solve(i,i+1,rest,1.32,false)
      }
      if(taut>.65||iter%4===0){
        for(let i=2;i<N-1;i++){
          if(i===held)continue
          const p=x[i]
          for(let j=1;j<N;j+=N-2){
            const limit=rest*Math.abs(j-i)
            d.subVectors(p,x[j])
            if(d.lengthSq()>limit*limit)p.copy(x[j]).add(d.setLength(limit))
          }
        }
      }
      collide()
      if(iter===8||iter===15)crossing()
      if(desk)desk.links(x,prev,rad,false,iter%4===3)
    }
  }
  const spans=new Float64Array(N+1)
  function display(){
    // Redistribute samples by current arc length. A transient constraint
    // correction must not leave one overlong ring span beside the plug.
    for(let i=1;i<=N;i++)spans[i]=spans[i-1]+dist(x[i],x[i-1])
    let i=0
    // Hermite interpolation avoids polygonal elbows when the lead is taut.
    for(let k=0;k<points.length;k++){
      const u=spans[N]*length[k]/total
      while(i<N-1&&spans[i+1]<u)i++
      const s=(u-spans[i])/Math.max(1e-9,spans[i+1]-spans[i])
      const p=x[i],q=x[i+1]
      a.subVectors(q,x[Math.max(0,i-1)]).multiplyScalar(i ? .5 : 1)
      b.subVectors(x[Math.min(i+2,N)],p).multiplyScalar(i===N-1 ? 1 : .5)
      const f=s*s*(3-2*s)
      const out=points[k].lerpVectors(p,q,f).addScaledVector(a,s*(1-s)**2).addScaledVector(b,-s*s*(1-s))
      out.y=Math.max(out.y,floorY)
      outside(out,rad)
    }
    points[0].copy(x[0])
    points.at(-1).copy(x[N])
  }
  return {integrate,display,total,rest,x,prev,length,grip,drag,letGo,get held(){return held>=0}}
}


export function bindLead(root,spec,onImpact=()=>{}){
  const cable=spec.cable, a=spec.anchorsGLB
  const head=root.getObjectByName('HP_Headset')
  const jack=root.getObjectByName(cable.plug),wire=root.getObjectByName(cable.node)
  const hanger=root.getObjectByName('HP_Hanger')
  const restAxis=read(spec.directionsGLB.jackAxis)
  const start0=read(a.wireStart),pivot=read(a.headband),port0=read(a.jackPort)
  const radius=cable.radiusMM*.001, floor=cable.groundZMM*.001, floorJack=floor+.0048
  const long=cable.jackLengthMM*.001, depth=cable.seatDepthMM*.001
  const swivel=new Group()
  swivel.name='HP_Swivel'
  // Top of the fixed arm and bottom of the moving shoe share this plane.
  const shoeHeight=spec.parts.find(p=>p.name==='HP_Shoe').boundsMM[0][2]*.001
  swivel.position.copy(pivot).setY(shoeHeight).sub(hanger.position)
  hanger.add(swivel)
  for(const name of ['HP_Shoe','HP_Saddle','HP_Stop']){
    const part=root.getObjectByName(name)
    part.position.sub(swivel.position)
    swivel.add(part)
  }
  const points=cable.centerlineGLB.map(read), path0=points.map(p=>p.clone())
  const rope=strand(points,radius,floor)
  const axis=restAxis.clone(),goal=read(a.jackTip),pos=goal.clone()
  let desk,contactDelay=0,pressing=false,restingOnProp=false
  function collideWith(pad,finder,extras){
    desk=deskContact(root,pad,finder,floor,radius,extras,{pivot,start:start0,node:head,quaternion:head.quaternion})
    desk.sample(points,pos,true)
    desk.pose(1)
  }
  const support=object=>desk?.support(object,points)??0
  const updateTube=tubeUpdater(wire,start0,points,cable.ringVertices,radius)
  const start=start0.clone(),tangent=down.clone()
  const temp=vec(),drift=vec(),velocity=vec(),hand=vec(),dest=vec(),offset=vec(),lastTail=read(a.wireEnd)
  const headRest=head.quaternion.clone(),jackRest=jack.quaternion.clone()
  const swing=new Quaternion(),spin=new Quaternion(),roll=new Quaternion()
  const omega=vec(),theta=vec(),force=vec()
  const pin=port0.clone().addScaledVector(inward,depth)
  const exit=port0.clone().addScaledVector(inward,-.012)
  const approach=port0.clone().addScaledVector(inward,-.0045)
  let yaw=Math.atan2(axis.z,axis.x),pitch=0,targetYaw=yaw
  let gripYaw=yaw,twist
  let mode='loose',hovered=false,inserted=false,age=0,bank=0,still=0
  let untouched=true,awake=false,glow=0,hoverClock=0
  let cableLoad=0,afterPull='drag',gesture='none'
  const pushStart=approach.clone()
  let overProp=0
  const tip=(out=vec())=>out.copy(pos)
  const jackFixed=()=>inserted||mode==='guide'||mode==='withdraw'
  const prepare=()=>desk?.prepare(points,jackFixed()?port0:null)
  const grip=(out=vec())=>out.copy(pos).addScaledVector(axis,.018-long)
  const port=(out=vec())=>out.copy(port0)
  function pose(){
    jack.position.copy(pos).addScaledVector(axis,-long)
    jack.quaternion.setFromUnitVectors(restAxis,axis).multiply(jackRest)
    jack.updateMatrix()
  }
  function wake(){awake=true;still=0}
  function phase(next){mode=next;age=0}
  // Hand torque acts about the saddle. The opposing lip is 7 mm above it:
  // the padded bow may briefly unload, but cannot clear that lip.
  let lift=0,verticalSpeed=0,liftGoal=0,liftTime=0,slipped=false
  let holdingTurn=false,turnGoal=0,overTurn=false
  function liftStep(){
    if(liftGoal>0&&!slipped){
      verticalSpeed+=((liftGoal-lift)*640-44*verticalSpeed)*step
      if(lift>.0038)liftTime+=step
      if(liftTime>.16){slipped=true;liftGoal=0;aimHead.x=0}
    }else if(lift>0||verticalSpeed>0){
      verticalSpeed-=7.6*step
    }else return
    lift+=verticalSpeed*step
    if(lift<=0){
      const impact=-verticalSpeed
      lift=0
      verticalSpeed=impact>.17?impact*.22:0
      if(impact>.115){
        onImpact(clamp(impact*2.45,.24,.9))
        omega.x-=impact*.65
        omega.z-=impact*.29
      }
    }
  }
  const aimHead=vec()
  let holdingHead=false,overHead=false
  function hoverHead(on){
    if(overHead===!!on)return
    overHead=!!on
    if(holdingHead)return
    omega.x+=on?-.118:.046
    omega.z+=on?-.085:.038
    wake()
  }
  function pressHead(){
    if(holdingHead)return
    holdingHead=true
    liftTime=0
    slipped=false
    aimHead.set(-.021,.005,-.009)
    omega.x-=.32
    omega.z-=.17
    wake()
  }
  function dragHead(dx,dy=0,right=X){
    if(!holdingHead)return
    const norm=Math.hypot(right.x,right.z)||1
    const upward=Math.max(0,-dy-3)
    if(!slipped)liftGoal=.0058*Math.tanh(upward/42)
    // Vertical effort unloads the cushion, not a large sideways swing.
    const lean=dy<0?Math.max(-8,dy*.14):dy
    const lateral=(dx*right.x-lean*right.z)/norm
    const fore=(dx*right.z+lean*right.x)/norm
    const tug=Math.tanh(lateral/58)
    aimHead.set(-.013-.113*Math.tanh(fore/63),.095*tug,(tug<0 ? .076 : .048)*tug)
    if(untouched&&Math.hypot(dx,dy)>4){
      untouched=false
      glow=0
      lastTail.copy(jack.position)
    }
    wake()
  }
  function releaseHead(){
    if(!holdingHead)return
    holdingHead=false
    liftGoal=0
    // A short click still has a distinct return stroke, even if no fixed
    // simulation step occurred between press and release.
    if(aimHead.lengthSq()<.001)omega.x+=.17
    aimHead.setScalar(0)
    wake()
  }
  // Screen tolerance follows the lens, while depth still resolves a
  // crossing, the jack handle, the earcups and the case in front of it.
  const nearPoint=vec(),onCord=vec(),tangentHit=vec()
  function pick(raycaster,nearMask,camera,height){
    const ray=raycaster.ray
    let best=null
    swivel.updateWorldMatrix(true,true)
    const hook=raycaster.intersectObject(swivel,true)[0]
    if(hook&&hook.distance<nearMask){
      best={id:'swivel',d:hook.distance,point:hook.point}
    }
    const unit=2/(height*camera.projectionMatrix.elements[5])
    // Both cut ends belong to their respective rigid connector.
    for(let i=1;i<points.length;i++){
      if(rope.length[i]<.009||rope.total-rope.length[i]<.007)continue
      const gap2=ray.distanceSqToSegment(points[i-1],points[i],nearPoint,onCord)
      const depth=nearPoint.distanceTo(ray.origin)
      const px=unit*(camera.isPerspectiveCamera?depth:1)
      const reach=radius+clamp(px*5,.001,.009)
      if(gap2>reach*reach||depth>nearMask)continue
      const d=depth-radius+Math.sqrt(gap2)
      if(best&&d>=best.d)continue
      const index=onCord.distanceToSquared(points[i-1])<onCord.distanceToSquared(points[i])?i-1:i
      tangentHit.subVectors(points[i],points[i-1]).normalize()
      const side=vec().crossVectors(tangentHit,ray.direction)
      if(side.lengthSq()<.0001)side.copy(X)
      side.normalize()
      if(side.y<0)side.negate()
      best={id:'cable',index,point:onCord.clone(),d,side}
    }
    return best
  }

  // A brush launches a pair of damped transverse pulses along the material
  // coordinate. These are added to the solved strand, never to its history.
  const waves=[]
  let overAt=-1
  function pluck(hit,amount){
    const center=rope.length[hit.index]
    if(waves.length>=4)waves.shift()
    waves.push({center,amount,age:0,side:hit.side.clone()})
    wake()
  }
  function ripple(dt){
    for(let k=waves.length-1;k>=0;k--){
      const w=waves[k]
      w.age+=dt
      if(w.age>.72){waves.splice(k,1);continue}
      const strength=w.amount*Math.exp(-6.8*w.age)
      for(let i=1;i<points.length-1;i++){
        const s=rope.length[i],r=Math.abs(s-w.center)-.51*w.age
        if(Math.abs(r)>.068)continue
        const envelope=Math.sin(Math.min(w.age*47,Math.PI/2))*smooth(Math.min(s,rope.total-s)/.025)
        const wave=strength*envelope*Math.exp(-r*r/.00082)*Math.cos(r*95)
        const p=points[i].addScaledVector(w.side,wave)
        p.y=Math.max(floor+radius,p.y)
        outside(p,radius)
      }
    }
  }
  function over(hit){
    if(hit?.id==='cable'){
      const s=rope.length[hit.index]
      if(Math.abs(s-overAt)>.028&&!rope.held){
        pluck(hit,.0036)
        overAt=s
      }
    }else overAt=-1
    const on=hit?.id==='swivel'
    if(on!==overTurn){
      overTurn=on
      if(!holdingTurn){
        omega.y+=on ? .235 : -.09
        wake()
      }
    }
  }
  function press(act,camera){
    if(act.id==='swivel'){
      holdingTurn=true
      turnGoal=theta.y
      act.homeAngle=theta.y
      // Screen-space tangent to the stop's orbit for arbitrary camera yaw.
      const arm=vec().subVectors(act.point,pivot)
      const dir=arm.crossVectors(up,arm).normalize().applyQuaternion(camera.quaternion.clone().invert())
      const norm=Math.hypot(dir.x,dir.y)
      act.tx=norm>.1?dir.x/norm:1
      act.ty=norm>.1?-dir.y/norm:0
      omega.y+=.45
      onImpact(.22)
    }else if(act.id==='cable'){
      act.plane=camera.getWorldDirection(vec())
      act.contact=act.point.clone()
      pluck(act,.003)
      rope.grip(act.index)
    }else return false
    wake()
    return true
  }
  const dragPoint=vec()
  function move(act,raycaster,dx,dy){
    if(act.id==='swivel'){
      const arc=act.tx*dx+act.ty*dy
      turnGoal=clamp(act.homeAngle+arc*.0037,-.07,.23)
    }else if(act.id==='cable'){
      const ray=raycaster.ray
      const t=dragPoint.subVectors(act.contact,ray.origin).dot(act.plane)/ray.direction.dot(act.plane)
      ray.at(t,dragPoint).sub(act.contact)
      rope.drag(dragPoint)
    }else return false
    if(untouched&&Math.hypot(dx,dy)>1.5){
      untouched=false
      glow=0
      lastTail.copy(jack.position)
    }
    wake()
    return true
  }
  function end(act){
    if(act.id==='swivel'){
      holdingTurn=false
      turnGoal=0
    }else if(act.id==='cable'){
      rope.letGo()
    }else return false
    wake()
    return true
  }
  function tapBoot(amount){
    // The plug stays locked. Only the soft lead next to the boot responds.
    for(let k=2;k<=6;k++)rope.x[rope.x.length-1-k].y+=amount*(1-Math.abs(4-k)/3)
    wake()
  }
  function hover(on){
    if(hovered===!!on)return
    hovered=!!on
    hoverClock=0
    if(mode==='loose')wake()
    else if(mode==='seated'&&hovered)tapBoot(.00047)
  }
  function begin(){
    // A capture made by this press stays latched until pointerup. In
    // particular a second move event cannot act like another pointerdown.
    if(gesture!=='none')return
    restingOnProp=false
    gripYaw=yaw
    twist=undefined
    bounds=null
    if(inserted){
      gesture=mode==='seated'?'held':'latched'
      if(gesture==='held')tapBoot(.0011)
      return
    }
    wake()
    untouched=false
    glow=0
    velocity.setScalar(0)
    lastTail.copy(jack.position)
    afterPull='drag'
    if(mode==='withdraw'){
      gesture='pull'
      return
    }
    gesture='free'
    goal.copy(pos)
    hand.copy(pos)
    phase('drag')
  }
  // Finish axial withdrawal even if the pointer is back over the hole
  // before the next physics step. Only the latest uncommitted target wins.
  function steer(next){
    if(mode==='withdraw')afterPull=next
    else if(mode!==next)phase(next)
    wake()
  }
  function align(commit){
    if(commit)inserted=true
    // Drop hand momentum once when acquiring the guide. Subsequent pointer
    // movement in the capture zone cannot steer the tip past the bore.
    if(mode!=='guide'){
      overProp=mode==='withdraw'?0:desk?.guideHeight(pos,approach)||0
      if(mode!=='withdraw')hand.copy(pos)
    }
    goal.copy(approach)
    velocity.setScalar(0)
    glow=0
    steer(commit?'align':'guide')
  }
  function snap(){
    if(gesture!=='free'&&gesture!=='pull')return
    gesture='latched'
    align(true)
  }
  function drag(pt,screen={}){
    twist=screen.twist
    const justPulled=gesture==='held'
    if(justPulled){
      // CSS-pixel travel from the press, independent of camera and zoom.
      // Require a deliberate lower-left diagonal, not axial hand tremor.
      const {dx=0,dy=0}=screen
      if(!(dx<=-8&&dy>=8&&dy>=-.42*dx&&-dx>=.42*dy))return
      gesture='pull'
      inserted=false
      afterPull='drag'
      hand.copy(exit)
      lastTail.copy(jack.position)
      velocity.setScalar(0)
      wake()
      phase('withdraw')
    }
    if(gesture!=='free'&&gesture!=='pull')return
    // With explicit hit information only the screen controller decides
    // re-entry. Keep point-only calls working for free, unattached drags.
    // The outward threshold event itself cannot also be a return trip.
    if(!justPulled&&screen.snap===true)return snap()
    if(!justPulled&&screen.guide===true)return align(false)
    if(gesture==='free'&&screen.guide==null&&screen.snap==null&&
       Math.hypot(pt.x-port0.x,pt.y-port0.y)<.008&&Math.abs(pt.z-port0.z)<.015)return snap()
    steer('drag')
    goal.copy(pt)
    goal.y=Math.max(floorJack,goal.y)
    goal.sub(start0).clampLength(0,rope.total-.03).add(start0)
    if(goal.x>caseX-long-.005)goal.z=Math.max(goal.z,port0.z+.002)
  }
  const half=long*.5,center=vec(),radial=vec(),before=vec(),fixed=vec()
  const previousTip=vec(),previousAxis=vec()
  let bounds=null,spinRate=0,rolling=false,impactCooldown=0
  function release(hit=false,flight){
    const action=gesture
    gesture='none'
    if(action!=='free'&&action!=='pull')return
    if(hit)return align(true)
    // The actual stroke is measured by input events. Never turn the lag
    // of the hand-follow spring into a throw after the pointer has stopped.
    velocity.setScalar(0)
    if(flight?.velocity)velocity.copy(flight.velocity).clampLength(0,2.55)
    bounds=flight?.contain
    spinRate=1.45*(velocity.z*axis.x-velocity.x*axis.z)
    impactCooldown=0
    rolling=false
    steer('drop')
  }
  // Both strain-relief tangents consume one link. Project the movable
  // endpoint into the remaining free span, reflecting outward momentum.
  function tether(){
    fixed.copy(start).addScaledVector(tangent,rope.rest).addScaledVector(axis,half+rope.rest)
    radial.subVectors(center,fixed)
    let reach=rope.total-2*rope.rest-.008
    if(rolling){
      reach=Math.sqrt(Math.max(0,reach*reach-radial.y*radial.y))
      radial.y=0
    }
    const distance=radial.length()
    if(distance<=reach)return
    radial.multiplyScalar(1/distance)
    center.addScaledVector(radial,reach-distance)
    const outward=velocity.dot(radial)
    if(outward<=0)return
    velocity.addScaledVector(radial,-outward*1.31)
    omega.z+=radial.x*outward*.19
    omega.x-=radial.z*outward*.19
  }
  // Resolve the plug's swept extent against the near corner, including
  // the projecting controls. A shallow graze only loses normal velocity.
  function obstacle(x0,x1,y0,z){
    const ex=Math.abs(axis.x)*half+.005,ez=Math.abs(axis.z)*half+.005
    const ey=Math.abs(axis.y)*half+.005
    if(center.x<=x0-ex||center.x>=x1+ex||center.y<=y0-ey||center.z>=z+ez)return
    const left=center.x-x0+ex,right=x1+ex-center.x,front=z+ez-center.z
    if(front<=left&&front<=right){
      center.z+=front
      if(velocity.z<0)velocity.z*=-.38
    }else if(left<right){
      center.x-=left
      if(velocity.x>0)velocity.x*=-.38
    }else{
      center.x+=right
      if(velocity.x<0)velocity.x*=-.38
    }
  }
  function floorHit(){
    if(center.y>=floorJack+half*Math.abs(axis.y)&&!rolling)return
    const incoming=Math.max(0,-velocity.y)
    center.y=floorJack
    pitch=0
    axis.set(Math.cos(yaw),0,Math.sin(yaw))
    if(incoming>.4&&impactCooldown<=0){
      onImpact(clamp(incoming*.42,.18,1),'jack')
      impactCooldown=.1
    }
    if(!rolling){
      velocity.x*=.82
      velocity.z*=.82
      spinRate*=.6
    }
    rolling=incoming<.56
    velocity.y=rolling?0:incoming*.28
  }
  function fly(){
    center.copy(pos).addScaledVector(axis,-half)
    impactCooldown-=step
    if(rolling){
      const speed=velocity.length()
      if(speed>0)velocity.multiplyScalar(Math.max(0,1-step*(3.55/speed+1.85)))
    }else{
      velocity.y-=9.81*step
      velocity.multiplyScalar(Math.exp(-.88*step))
    }
    center.addScaledVector(velocity,step)
    yaw+=spinRate*step
    spinRate*=rolling ? .86 : .972
    pitch*=.89
    axis.set(Math.cos(yaw)*Math.cos(pitch),Math.sin(pitch),Math.sin(yaw)*Math.cos(pitch))
    // Project into the joint feasible region. Screen reflection can push
    // the centre back toward the desk or the case, so recheck on contact.
    let supported=false
    for(let pass=0;pass<4;pass++){
      floorHit()
      tether()
      obstacle(caseX,Infinity,-Infinity,caseZ)
      obstacle(caseX,.08,.10,.025)
      if(center.y<.07)obstacle(.026,.087,-Infinity,.052)
      obstacle(.28,.404,-Infinity,.047)
      if(desk){
        temp.copy(center).addScaledVector(axis,half)
        const hit=pass?desk.plug(temp,axis,velocity):desk.sweepPlug(previousTip,previousAxis,temp,axis,velocity)
        if(hit){
          supported=temp.y>center.y+half*axis.y
          center.copy(temp).addScaledVector(axis,-half)
          if(center.y>floorJack+.0001)rolling=false
        }
      }
      if(!bounds)break
      before.copy(center)
      bounds(center,velocity,.025,rolling)
      if(before.distanceToSquared(center)<1e-14)break
    }
    if(center.y<floorJack+half*Math.abs(axis.y))floorHit()
    pos.copy(center).addScaledVector(axis,half)
    if(supported&&velocity.lengthSq()<.0012){
      restingOnProp=true
      pitch=0
    }
    if(restingOnProp||rolling&&velocity.lengthSq()<.000225){
      velocity.setScalar(0)
      bounds=null
      phase('loose')
    }
  }
  function cancel(){
    if(gesture!=='pull'){release(false);return}
    gesture='none'
    // Re-seat along the bore if the pin has not left the socket yet.
    if(mode==='withdraw'){
      inserted=true
      pushStart.copy(pos)
      phase('push')
      wake()
    }else align(true)
  }
  function movePlug(){
    previousTip.copy(pos)
    previousAxis.copy(axis)
    age+=step
    if(mode==='loose'){
      if(restingOnProp){
        // Re-test the support beneath a sleeping plug when a prop moves.
        temp.copy(pos).addScaledVector(down,.00038)
        if(!desk.plug(temp,axis)||temp.y<pos.y-.00019){
          restingOnProp=false
          rolling=false
          phase('drop')
        }else pos.copy(temp)
      }
      if(!restingOnProp&&desk){
        desk.plug(pos,axis)
        pos.y=Math.max(pos.y,floorJack+long*axis.y)
        if(pos.y>floorJack+glow+.0002){rolling=false;phase('drop')}
      }
      pose()
      return
    }
    if(mode==='drop'){
      fly()
      pose()
      return
    }
    if(mode==='withdraw'){
      pos.x=port0.x;pos.y=port0.y
      pos.z=Math.min(exit.z,pos.z+step*.25)
      if(pos.z>=exit.z)phase(afterPull)
    }else if(mode==='push'){
      pos.lerpVectors(pushStart,pin,smooth(age/.12))
      if(age>=.12){pos.copy(pin);phase('seated')}
    }else if(mode==='drag'||mode==='guide'||mode==='align'){
      const docking=mode!=='drag'
      dest.copy(docking?approach:goal)
      if(docking&&overProp){
        if(Math.hypot(pos.x-approach.x,pos.z-approach.z)<.003)overProp=0
        else{
          if(pos.y<overProp-.006)dest.copy(pos)
          dest.y=overProp
        }
      }
      const near=1-smoothstep(dist(dest,port0),.012,.083)
      hand.lerp(dest,1-Math.exp(-step*38))
      // Aim the plug toward the hand's travel and into the socket, with
      // the cable leaving the back of the boot rather than bending through it.
      drift.subVectors(hand,rope.x[rope.x.length-5])
      if(twist!=null){
        targetYaw=gripYaw-twist
      }else if(Math.hypot(drift.x,drift.z)>.006){
        targetYaw=clamp(Math.atan2(Math.min(-.002,drift.z),drift.x),-Math.PI+.06,-.06)
      }
      const guide=docking?1:near
      const aligned=-Math.PI*.5
      const delta=aligned-targetYaw
      const turn=targetYaw+Math.atan2(Math.sin(delta),Math.cos(delta))*guide
      const diff=turn-yaw
      yaw+=clamp(Math.atan2(Math.sin(diff),Math.cos(diff)),-.115,.115)*(docking?1:.75)
      const aim=clamp((hand.y-floorJack)*2.6,0,.29)*(1-guide)
      pitch+=(aim-pitch)*(docking ? .52 : .17)
      pos.add(offset.subVectors(hand,pos).clampLength(0,.010))
      if(docking&&dist(pos,approach)<.00045&&Math.abs(Math.atan2(Math.sin(yaw-aligned),Math.cos(yaw-aligned)))<.003&&pitch<.002){
        pos.copy(approach)
        hand.copy(approach)
        yaw=-Math.PI/2;pitch=0
        if(mode==='align'){
          pushStart.copy(approach)
          phase('push')
        }
      }
    }
    if(mode==='withdraw'||mode==='push'||mode==='seated'){
      axis.copy(inward);yaw=-Math.PI/2;pitch=0
    }
    else{
      axis.set(Math.cos(yaw)*Math.cos(pitch),Math.sin(pitch),Math.sin(yaw)*Math.cos(pitch))
      pos.y=Math.max(floorJack+long*axis.y,pos.y)
      if(desk&&mode==='drag'){
        desk.sweepPlug(previousTip,previousAxis,pos,axis)
        pos.y=Math.max(pos.y,floorJack+long*axis.y)
      }
      // Swept plug can approach from either side. Test the entire grip,
      // not just the gold point. Front controls and media protrude further.
      for(let i=0;i<=10;i++){
        temp.copy(pos).addScaledVector(axis,-long*i/10)
        const clearance=i<3 ? .00185 : .005
        if(temp.x>-.006328-clearance){
          let z=port0.z+clearance
          if(temp.y>.10&&temp.x<.080)z=.025
          if(temp.x>.026&&temp.x<.087&&temp.y<.065)z=.052
          if(temp.x>.28)z=.047
          if(temp.z<z)pos.z+=z-temp.z
        }
      }
    }
    pose()
  }
  function integrate(){
    movePlug()
    // Pull at the boot moves the suspended mass only as slack is taken up.
    // Include the hanging strand's tangent reaction and the friction of
    // lifting the floor loop. The gravitational term restores the headset.
    drift.subVectors(jack.position,lastTail).multiplyScalar(1/step).clampLength(0,1.1)
    lastTail.copy(jack.position)
    const separation=dist(jack.position,start)/rope.total
    const load=smoothstep(separation,.32,.97)
    cableLoad+=(load-cableLoad)*.12
    force.subVectors(jack.position,start).normalize().multiplyScalar(5.6*cableLoad)
    force.addScaledVector(drift,3.8+8*cableLoad)
    temp.subVectors(rope.x[5],start)
    force.addScaledVector(temp,11)
    swingHead()
    rope.integrate(start,tangent,jack.position,axis,desk)
  }
  function swingHead(){
    liftStep()
    const stiffness=holdingHead?385:9.81/.152
    const damping=holdingHead?30:4.9
    omega.z+=(force.x+(aimHead.z-theta.z)*stiffness-damping*omega.z)*step
    omega.x+=(-force.z+(aimHead.x-theta.x)*stiffness-damping*omega.x)*step
    const turning=holdingTurn||holdingHead
    omega.y+=(((holdingTurn?turnGoal:aimHead.y)-theta.y)*(turning?410:72)-(turning?32:7.8)*omega.y)*step
    theta.addScaledVector(omega,step)
    head.position.copy(pivot).y+=lift
    limitHead()
    if(desk){
      for(let i=0;i<3;i++){
        if(!desk.phones.deflect(head.position,swing,theta,omega))break
        limitHead()
        if(i===2)desk.phones.update(head.position,swing)
      }
    }
    swivel.quaternion.copy(spin)
    swivel.updateWorldMatrix(true,true)
    head.quaternion.copy(swing).multiply(headRest)
    head.updateMatrix()
    start.subVectors(start0,pivot).applyQuaternion(swing).add(head.position)
    tangent.copy(down).applyQuaternion(swing)
  }
  function limitHead(){
    // The nearest spindle changes as the headset yaws. Couple the roll
    // stop to this angle, keeping both sides clear through a reversal.
    const yawStop=clamp(theta.y,-.07,.23)
    if(yawStop!==theta.y)omega.y*=-.12
    theta.y=yawStop
    for(const k of ['x','z']){
      const angle=clamp(theta[k],k==='x'?-.126:-.078,k==='x' ? .119 : .017+.33*Math.min(theta.y,.27-theta.y))
      if(angle!==theta[k])omega[k]*=-.12
      theta[k]=angle
    }
    swing.setFromAxisAngle(X,theta.x)
      .multiply(roll.setFromAxisAngle(Z,theta.z))
      .multiply(spin.setFromAxisAngle(up,theta.y))
  }
  function tick(t,dt){
    const guided=jackFixed()
    const elapsed=clamp(dt,0,.0667)
    const reach=elapsed*(mode==='drop'?velocity.length()+9.81*elapsed:mode==='drag'?1.2:0)
    if(desk&&desk.sample(points,pos,untouched,guided?port0:null,reach)){
      untouched=false
      wake()
    }
    if(!awake){desk?.pose(1);return false}
    hoverClock+=elapsed
    bank+=elapsed
    const flick=hovered&&mode==='loose'
    if(untouched){
      desk?.pose(1)
      // Until something is dragged, preserve the authored slack on the
      // floor. A light hover or click only deflects the hanging span.
      force.setScalar(0)
      while(bank>=step){swingHead();bank-=step}
      const stop=cable.firstGroundSample
      for(let i=stop;i<points.length-20;i++)points[i].copy(path0[i])
      for(let i=0;i<stop;i++){
        temp.subVectors(path0[i],pivot).applyQuaternion(swing).add(head.position)
        points[i].lerpVectors(temp,path0[i],smooth(i/stop))
      }
      glow+=(Number(flick)-glow)*(1-Math.exp(-elapsed*17))
      const amount=glow*(.5+.5*Math.sin(hoverClock*20))
      pos.copy(goal)
      pos.y+=.0014*amount
      pos.x+=.00065*glow*Math.sin(hoverClock*19)
      pose()
      offset.subVectors(jack.position,aTail)
      for(let i=points.length-20;i<points.length;i++){
        points[i].copy(path0[i]).addScaledVector(offset,smooth((i-points.length+20)/19))
      }
      if(!holdingHead&&!holdingTurn&&!rope.held&&!waves.length&&!hovered&&glow<.003&&omega.length()<.002&&theta.length()<.00025)awake=false
    }else{
      const steps=Math.floor(bank/step)
      if(!steps)desk?.pose(1)
      for(let i=1;i<=steps;i++){
        desk?.advance(i/steps,steps,rope.x,rope.prev,radius,pos,axis,mode==='drag'||mode==='drop'||mode==='loose')
        if(mode==='loose'){
          const next=flick&&!restingOnProp ? .00075*(1+Math.sin(hoverClock*20)):0
          pos.y+=next-glow
          glow=next
        }
        integrate()
        bank-=step
      }
      rope.display()
      if(!holdingHead&&!holdingTurn&&!rope.held&&!waves.length&&(mode==='seated'||mode==='loose')&&!flick)still+=elapsed
      else still=0
      if(still>3.6&&omega.length()<.005)awake=false
    }
    ripple(elapsed)
    if(desk){
      desk.surface(points,radius)
      for(let i=1;i<points.length-1;i++){
        outside(points[i],radius)
        points[i].y=Math.max(points[i].y,floor+radius)
      }
      contactDelay-=elapsed
      const bump=desk.takeImpact()
      if(bump<.00065)pressing=false
      if(bump>.0016&&!pressing){
        pressing=true
        if(contactDelay<=0){
          onImpact(clamp(bump*65,.14,.68),'jack')
          contactDelay=.16
        }
      }
    }
    updateTube()
    return true
  }
  const aTail=read(a.wireEnd)
  return {tick,hover,begin,drag,release,cancel,snap,tip,grip,port,jack,wire,points,pick,over,press,move,end,collideWith,prepare,support,
    headset:head,hoverHead,pressHead,dragHead,releaseHead,swivel,get lift(){return lift},get plugged(){return inserted},
    get headHeld(){return holdingHead||holdingTurn},get jackHeld(){return gesture!=='none'},
    get jackMoving(){return mode!=='loose'&&mode!=='seated'},
    get jackFixed(){return jackFixed()}}
}
