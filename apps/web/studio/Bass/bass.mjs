import * as T from 'three'
import {BASE,DESK,DISPLAY,YAW} from './placement.mjs'
import {createSTR} from './str.mjs'
import {createStand} from './stand.mjs'
import {measure} from './profile.mjs'
import {shadows} from './shadow.mjs'
import {rest} from './landing.mjs'
import {pick,swing,followPoint,spring} from './carry.mjs'
import {examine,stringPicker} from './examine.mjs'

const V=T.Vector3
const {abs,min,max,hypot,exp,sin,cos}=Math
const {clamp,lerp,smoothstep}=T.MathUtils
const sceneRacks=new WeakMap()
const cabinet=new T.Box3(new V(-.0063,0,-.1539),new V(.4037,.3809,-.0039))
const tmp=new V(),tmp2=new V()
const angle=(a,b)=>Math.atan2(sin(b-a),cos(b-a))
const dist=(p,q)=>hypot(p[0]-q[0],p[1]-q[1])

function lineDistance(x,y,[ax,ay],[bx,by]) {
  const dx=bx-ax,dy=by-ay
  const u=clamp(((x-ax)*dx+(y-ay)*dy)/max(1e-6,dx*dx+dy*dy),0,1)
  return hypot(x-ax-u*dx,y-ay-u*dy)
}
function supportTransform(rack,model,target) {
  const {stand,hinge}=rack
  target.copy(model.seat).multiplyScalar(stand.scale.x).applyQuaternion(hinge.quaternion).applyQuaternion(stand.quaternion).add(stand.position)
}
function projected(a,stand,x,y,z) {
  return a.project(tmp.set(x,y,z).multiplyScalar(stand.scale.x).applyQuaternion(stand.quaternion).add(stand.position))
}

// One input owner for both instruments. The mixer drives pluck() when the
// corresponding sample starts. This module never schedules or plays a note.
export function bindBass(a,fx,options={}) {
  const {id='bass',position=BASE,yaw=YAW,create=createSTR}=options
  const root=new T.Group()
  root.name=id+'_Set'
  const model=create()
  const {instrument}=model
  const profile=measure(instrument)
  const {stand,hinge}=createStand(id,(position.y??position[1])>DESK)
  if(position.isVector3)stand.position.copy(position)
  else stand.position.fromArray(position)
  stand.rotation.y=yaw
  const scale=options.scale??DISPLAY
  instrument.scale.setScalar(scale)
  stand.scale.setScalar(scale)
  const floor=DESK
  const safe=cabinet.clone().expandByVector(new V(.048*scale,.009*scale,.07*scale))
  const front=safe.max.z,edge=safe.max.x
  const scene=sceneRacks.get(a.scene)??new Set()
  sceneRacks.set(a.scene,scene)
  const own={id,stand,hinge,instrument,scale,occupant:id}
  scene.add(own)
  root.add(stand,instrument)
  a.scene.add(root)
  const shadow=shadows(a,stand,instrument,profile,floor)
  const view=examine(a,instrument,profile,shadow)
  const strings=stringPicker(a,instrument,profile)
  own.view=view
  model.ready?.then(()=>a.invalidate())
  const goal=new V(),centre=new V(),rot=new T.Euler(0,0,0,'YXZ')
  const restRay=new T.Raycaster()
  const bodyBounds=new T.Box3(),rackBounds=new T.Box3()
  let held=null,host=own,hot=false,vibration=0,speed=0,flight=null,returning=false
  let tilt=profile.tilt,turn=yaw,desiredTurn=yaw,desiredTilt=profile.tilt
  let over=false,lift=0,liftSpeed=0,roll=0
  const rise=min(.0065,.0092*scale)

  function update() {
    instrument.rotation.set(tilt,turn,roll,'YXZ')
    root.updateMatrixWorld(true)
    bodyBounds.setFromObject(instrument)
    rackBounds.setFromObject(stand)
  }
  function anchor(rack) {
    supportTransform(rack,profile,goal)
    goal.y+=lift
    desiredTurn=rack.stand.rotation.y
    desiredTilt=profile.tilt+rack.hinge.rotation.x
  }
  function seat() {
    anchor(host)
    instrument.position.copy(goal)
    turn=desiredTurn;tilt=desiredTilt;roll=0
    update()
  }
  seat()
  function impulse(gain) {
    if(a.reduced)return
    speed=clamp(speed+gain,-1.32,1.32)
    a.invalidate()
  }
  function hover(hit) {
    const focus=hit?.id===id&&!view.active
    if(focus!==over){
      over=focus
      a.invalidate()
    }
    const next=hit?.id===id+'Stand'
    if(next===hot)return
    hot=next
    impulse(next ? .64 : -.13)
  }
  function hit(ray) {
    if(!root.visible)return null
    for(const rack of scene)if(rack!==own&&rack.view?.visible)return null
    const r=ray.ray
    let nearest
    if(instrument.visible&&r.intersectsBox(bodyBounds)){
      const contact=ray.intersectObject(instrument,true)[0]
      if(contact)nearest={id,d:contact.distance,point:contact.point}
    }
    // Keep the original footprint selectable as the hovered shell rises.
    if(!nearest&&!view.active&&lift>0&&instrument.visible){
      restRay.ray.copy(r)
      restRay.ray.origin.y+=lift
      restRay.near=ray.near;restRay.far=ray.far
      if(restRay.ray.intersectsBox(bodyBounds)){
        const contact=restRay.intersectObject(instrument,true)[0]
        if(contact)nearest={id,d:contact.distance,point:contact.point}
      }
    }
    if(!view.active&&stand.visible&&r.intersectsBox(rackBounds)){
      const contact=ray.intersectObject(stand,true)[0]
      if(contact&&(!nearest||nearest.d>contact.distance))nearest={id:id+'Stand',d:contact.distance,point:contact.point}
    }
    if(!nearest)return null
    const mask=!view.active&&r.intersectBox(cabinet,tmp)
    if(mask&&r.origin.distanceTo(mask)<nearest.d-.001)return null
    if(nearest.id===id)Object.assign(nearest,strings.identify(r,nearest,view.visible))
    return nearest
  }

  function open(){
    if(view.visible||held)return
    for(const owner of scene)if(owner!==own)owner.view.close()
    over=false
    view.open()
  }
  function close(){
    if(held?.examining)held=null
    view.close()
  }

  function press(act,x=act.x,y=act.y) {
    if(act.id===id+'Stand'){impulse(1.12);return}
    if(act.id!==id||held)return
    if(view.active){
      held={examining:true,x,y,lastX:x,lastY:y,drag:false}
      return
    }
    const point=act.point??instrument.localToWorld(new V(0,.05,0))
    const ray=a.pointer(x,y).ray
    const grip=pick(profile,instrument.worldToLocal(point.clone()),point,ray,scale)
    held={...grip,act,x,y,elapsed:act.hold?.32:0,start:host,drag:false,away:false,furthest:0,target:null,
      old:instrument.position.clone(),turn,tilt,roll,lift,flight,returning}
    held.last.copy(profile.centre).multiplyScalar(scale).applyQuaternion(instrument.quaternion).add(instrument.position)
    flight=null;returning=false
    a.invalidate()
  }

  function nearestFree(x,y,travel){
    let best=null,score=1
    for(const rack of scene){
      if(rack.occupant||!rack.stand.visible)continue
      const s=rack.stand
      const base=projected(a,s,0,.021,.015),top=projected(a,s,0,.092,-.007)
      const w=dist(projected(a,s,-.033,.044,0),projected(a,s,.033,.044,0))
      const radius=clamp(max(w*.52,dist(base,top)*.46),11,90)
      // A fresh lift must first leave the seat. A small outward drag followed
      // by letting go should drop the bass, even if the pointer is still close.
      if(rack===held.start){
        held.furthest=max(held.furthest,travel)
        if(travel>radius*1.44||held.furthest-travel>max(6,radius*.25))held.away=true
        if(!held.away)continue
      }
      tmp2.copy(held.part).applyAxisAngle(tmp.set(1,0,0),profile.tilt).add(profile.seat)
      const at=projected(a,s,tmp2.x,tmp2.y,tmp2.z)
      const d=min(lineDistance(x,y,base,top),hypot(at[0]-x,at[1]-y))/radius
      const bias=held.target===rack ? .82 : 1
      if(d*bias<score){score=d*bias;best=rack}
    }
    return best
  }

  function move(act,x,y) {
    if(!held||act.id!==id)return
    const travel=hypot(x-held.x,y-held.y)
    if(held.examining){
      if(travel>6||held.drag){
        held.drag=act.drag=true
        view.drag(x-held.lastX,y-held.lastY)
        held.lastX=x;held.lastY=y
      }
      return
    }
    if(!held.drag) {
      if(travel<=6&&!act.drag&&held.elapsed<.32)return
      held.drag=true
      act.drag=true
      over=false;lift=liftSpeed=0
      if(host){host.occupant=null;host=null}
    }
    held.pointer.copy(a.pointer(x,y).ray)
    const candidate=nearestFree(x,y,travel)
    if(candidate!==held.target){
      if(candidate)candidate.nudge()
      held.target=candidate
      held.guideAge=0
    }
    act.guide=!!candidate
    a.invalidate()
  }

  function carry(t){
    const g=held
    const reduced=a.reduced
    g.age=reduced?1:g.age+t
    if(g.target)g.guideAge=reduced?1:g.guideAge+t
    const guide=smoothstep(g.guideAge,0,.136)
    const liftTime=.34+.085*clamp(g.part.y/profile.tip,0,1)
    const k=smoothstep(g.age,.018,liftTime)
    desiredTurn=g.turn+(g.act.twist??0)
    desiredTilt=-.208-clamp(g.lever.y*1.25,-.112,.14)
    if(g.target){
      desiredTurn+=angle(desiredTurn,g.target.stand.rotation.y)*guide
      desiredTilt=lerp(desiredTilt,profile.tilt,guide)
    }
    const previousTilt=tilt
    tilt=lerp(g.tilt,desiredTilt,k)
    turn+=angle(turn,desiredTurn)*(reduced?1:1-exp(-t*15))
    roll=swing(g,turn,roll,scale,t,reduced)*(1-guide)
    const bottom=profile.lower(tilt,roll)
    const surface=g.target?Infinity:a.deskSurface(g.pointer,instrument)
    g.support=Number.isFinite(surface)?surface:null
    const depth=g.support??g.depth
    g.reach=T.MathUtils.damp(g.reach??g.depth,depth,14,t)
    followPoint(g,rot.set(tilt,turn,roll,'YXZ'),scale,bottom,safe,floor,goal)
    goal.x=clamp(goal.x,-.415,.675)
    goal.y=min(goal.y,.522)
    goal.z=clamp(goal.z,-.324,.376)
    for(const rack of scene) {
      if(rack===own)continue
      const p=rack.instrument.position
      if(abs(goal.y-p.y)>.142*scale)continue
      const dx=goal.x-p.x,dz=goal.z-p.z
      if(abs(dx)<.08*scale&&abs(dz)<.033*scale)goal.z=p.z+(dz<0?-.033:.033)*scale
    }
    if(g.target){
      supportTransform(g.target,profile,tmp)
      tmp.add(tmp2.set(0,.0064,.006).multiplyScalar(scale).applyQuaternion(g.target.stand.quaternion))
      goal.lerp(tmp,guide)
    }
    if(safe.containsPoint(goal)&&goal.y>floor){
      if(goal.y>cabinet.max.y-.024)goal.y=safe.max.y
      else if(front-goal.z<edge-goal.x)goal.z=front
      else goal.x=edge
    }
    instrument.position.copy(goal)
    update()
    centre.copy(profile.centre).multiplyScalar(scale).applyQuaternion(instrument.quaternion).add(goal)
    if(t>0){
      g.momentum.lerp(tmp.subVectors(centre,g.last).multiplyScalar(1/t),1-exp(-t*22)).clampLength(0,1.6)
      g.lastTilt=(tilt-previousTilt)/t
    }
    g.last.copy(centre)
  }

  function glide(dt,rate) {
    const k=a.reduced?1:1-exp(-dt*rate)
    turn+=angle(turn,desiredTurn)*k
    tilt=lerp(tilt,desiredTilt,k)
    roll=lerp(roll,0,k)
    const p=instrument.position
    const entering=goal.y>=stand.position.y&&p.y<safe.max.y
    const preferFront=p.z>front||p.x<edge&&front-p.z<edge-p.x
    p.lerp(goal,k)
    if(entering&&p.y<safe.max.y&&safe.containsPoint(p)){
      if(preferFront)p.z=front
      else p.x=edge
    }
    p.y=max(p.y,floor-scale*profile.lower(tilt,roll))
    update()
  }
  function release(act,cancel=false) {
    if(!held||act.id!==id)return false
    const g=held
    held=null
    a.invalidate()
    if(g.examining){
      if(g.drag||cancel||!view.visible)return false
      return true
    }
    if(!g.drag) {
      flight=g.flight;returning=g.returning
      if(!cancel&&!act.drag&&act.body&&act.stringIndex==null)open()
      return !cancel
    }
    const next=cancel?g.start:g.target
    if(next&&!next.occupant){
      host=next
      next.occupant=id
      next.nudge()
      returning=true
      anchor(next)
    }else if(cancel&&!g.start){
      instrument.position.copy(g.old);turn=g.turn;tilt=g.tilt;roll=g.roll;lift=g.lift
      flight=g.flight;returning=g.returning
      update()
    }else{
      const spinOut=clamp(angle(turn,desiredTurn),-.6,.6)
      // The camera sees a different depth at the case and at the tabletop.
      // Place the gripped part, not the tail of the instrument, on the item
      // underneath the fingertip. A flick retains its original momentum.
      const at=instrument.position.clone()
      if(g.support!=null&&g.momentum.length()<.42){
        const arm=g.part.clone().multiplyScalar(scale).applyEuler(rot.set(profile.flat,turn+spinOut,0,'YXZ'))
        g.pointer.at(g.support,at).sub(arm)
      }
      const site=rest(a,scene,own,at,g.momentum,turn+spinOut,floor,cabinet,safe)
      const vy=clamp(g.momentum.y,-.94,.58)
      const spin=clamp(g.lastTilt*.19-1.22,-2.65,-.69)
      flight={site,vy,spin,rollSpeed:g.rollSpeed,age:0,bounces:0,landed:false,
        velocity:g.momentum.clone(),fromTop:instrument.position.y>=cabinet.max.y}
    }
    return false
  }

  function fall(dt){
    const f=flight,p=instrument.position
    // The lower bout contacts first. Once it does, gravity tips the neck,
    // with the back and machine heads providing the final support plane.
    let remaining=dt
    while(remaining>0){
      const h=min(remaining,1/180)
      remaining-=h;f.age+=h
      const k=1-exp(-h*15)
      for(const dim of ['x','z']){
        ;[p[dim],f.velocity[dim]]=spring(p[dim],f.velocity[dim],f.site.xz[dim],16,6,h)
      }
      ;[roll,f.rollSpeed]=spring(roll,f.rollSpeed,0,10,11,h)
      turn+=angle(turn,f.site.angle)*k
      f.vy-=9.81*h
      p.y+=f.vy*h
      if(f.fromTop&&p.y<safe.max.y&&safe.containsPoint(p)) {
        p.y=safe.max.y
        f.vy=0
      }
      if(!f.landed){
        if(f.bounces)f.spin-=h*71*max(.12,-sin(tilt))
        tilt+=f.spin*h
        if(tilt<=profile.flat){
          tilt=profile.flat
          f.landed=true
          f.vy=.104
          f.bounces=0
        }
      }
      const limit=floor-scale*profile.lower(tilt,roll)
      if(p.y<limit){
        p.y=limit
        if(f.vy<0){
          f.bounces++
          f.vy=f.bounces<2&&f.vy<-.22?-f.vy*.16:0
        }
      }
    }
    if(a.reduced||f.landed&&f.bounces>=2&&f.age>.4) {
      tilt=profile.flat;turn=f.site.angle;roll=0
      p.copy(f.site.xz);p.y=floor-scale*profile.lower(tilt)
      flight=null
    }
    update()
  }
  function tick(dt) {
    const t=min(.09,max(0,dt))
    let dirty=model.tick(t)
    if(vibration||speed){
      const w=26,d=7.68,phase=w*t,c=cos(phase),s=sin(phase)
      const b=(speed+d*vibration)/w,old=vibration,k=exp(-d*t)
      vibration=k*(old*c+b*s)
      speed=k*w*(b*c-old*s)-d*vibration
      if(abs(vibration)+abs(speed)*.035<.00004)vibration=speed=0
      hinge.rotation.x=vibration
      stand.updateMatrixWorld(true)
      rackBounds.setFromObject(stand)
      dirty=true
    }
    if(view.active){
      const moving=view.moving
      view.tick(t)
      root.updateMatrixWorld(true)
      bodyBounds.setFromObject(instrument)
      return dirty||moving
    }
    if(held&&!held.drag){
      held.elapsed+=t
      if(held.elapsed>=.32)move(held.act,held.x,held.y)
      dirty=true
    }
    if(!held&&!flight&&!returning){
      const target=over&&!a.reduced?rise:0
      if(lift!==target||liftSpeed){
        const old=lift
        ;[lift,liftSpeed]=spring(lift,liftSpeed,target,23,22,t)
        if(a.reduced||target===0&&lift<=0||abs(lift-target)+abs(liftSpeed)*.024<.000002){
          lift=target;liftSpeed=0
        }
        if(!host){
          instrument.position.y+=lift-old
          update()
        }
        dirty=true
      }
    }
    if(held?.drag){
      carry(t)
      dirty=true
    }else if(host){
      anchor(host)
      if(returning){
        glide(t,21)
        if(instrument.position.distanceToSquared(goal)<1e-9&&abs(tilt-desiredTilt)<.001&&abs(roll)<.001&&abs(angle(turn,desiredTurn))<.001){
          returning=false
          seat()
        }
        dirty=true
      }else if(abs(tilt-desiredTilt)>1e-7||instrument.position.distanceToSquared(goal)>1e-12){
        seat()
        dirty=true
      }
    }else if(flight){fall(t);dirty=true}
    return dirty
  }
  own.nudge=()=>impulse(-.36)
  function pluck(i){
    if(a.reduced||!Number.isInteger(i)||i<0||i>4)return
    model.pluck(i);a.invalidate()
  }
  return {id,root,instrument,stand,hit,hover,press,move,release,tick,pluck,open,close,ready:model.ready,
    updateBounds(){bodyBounds.setFromObject(instrument)},get inspecting(){return view.active},
    get mounted(){return !!host},get mountedOn(){return host?.id??null},
    get occupiedBy(){return own.occupant},get held(){return !!held},
    get falling(){return !!flight},get candidate(){return held?.target?.id??null}}
}
