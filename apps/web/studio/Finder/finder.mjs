import * as T from 'three'
import {createAlpha,alphaNodes} from '../Camera/alpha.mjs'
import {actuators} from './mechanics.mjs'
import {sensor} from './sensor.mjs'
import {positioning} from './pose.mjs'
import {playerBounds} from '../Camera/placement.mjs'

const V=T.Vector3
const framePart=id=>id==='ScreenHinge'||id==='ScreenTilt'
const bodyPart=id=>id==='Body'||id==='Screen'
const onLens=id=>['Focus','Aperture','AdapterLock','LensRelease'].includes(id)


export function bindFinder(a,fx,options={}){
 const root=createAlpha(),nodes=alphaNodes(root)
 const mech=actuators(a,nodes,fx),{parts}=mech
 const pose=positioning(a,root,nodes,options,fx),view=sensor(a,root,nodes,pose.shadow)
 a.scene.add(root,pose.shadow)
 const powerRest=nodes.Power.quaternion.clone().invert()
 const powerMarks=parts.Power.meta.stops.map((angle,i)=>{
   const a0=angle+Math.atan2(-.00098,.00693)
   return [parts.Power.meta.values[i],new V(.0118*Math.cos(a0),.0118*Math.sin(a0),.00013)]
 })
 let held=null,hovered=null,refresh=true
 const {left,back,front,right,top}=playerBounds
 const bound=new T.Sphere(),cover=new V(),guard=new T.Box3(new V(left,pose.home.y,back),new V(right,top,front))
 function wake(){refresh=true;a.invalidate()}
 function power(on){
   view.powerTo(on)
   parts.Power.select(on?'ON':'OFF')
   wake()
 }
 function open(){
   if(pose.inspecting)return
   pose.open();power(true)
   if(view.playing)view.playback()
 }
 function close(){
   if(held)release(held,true)
   hover(null)
   if(!pose.inspecting)return
   pose.close()
   if(view.playing)view.playback()
   wake()
 }
 function hit(ray){
   root.updateMatrixWorld()
   bound.center.copy(root.position)
   bound.radius=.28*root.scale.x
   if(!ray.ray.intersectsSphere(bound))return null
   const h=ray.intersectObject(root,true)[0]
   if(!h)return null
   if(!pose.inspecting&&ray.ray.intersectBox(guard,cover)&&cover.distanceTo(ray.ray.origin)<h.distance-.01)return null
   let part='Body'
   for(let object=h.object;object&&object!==root;object=object.parent){
     const info=object.userData.alpha
     if(!info)continue
     if(info.id==='Barrel')break
     if(info.id==='Screen'||parts[info.id]){part=info.id;break}
   }
    let select
   if(part==='Body'){
     const p=nodes.Power.parent.worldToLocal(h.point.clone()).sub(nodes.Power.position).applyQuaternion(powerRest)
     if(Math.abs(p.z)<.0016){
       for(const [value,mark] of powerMarks)if(mark.distanceToSquared(p)<.0028**2)select=value
       if(select)part='Power'
     }
   }
   const turnable=parts[part]?.meta.kind==='turn'
   return {id:'alpha',part,d:h.distance,point:h.point,turnable,select,
     grabbable:bodyPart(part)||framePart(part)||turnable||part==='Joystick'}
 }
 function hover(hit){
   const id=hit?.id==='alpha'?hit.part:null
   if(id===hovered)return
   hovered=id;mech.hover(id);wake()
 }
 function shoot(){
   if(!view.powered)return
   if(view.playing)view.playback()
   if(view.shutter())fx.play('shutter')
   wake()
 }
 function press(act,x,y){
   if(act.id!=='alpha'||held)return false
   act.x??=x;act.y??=y
   held=act
   act.carryLens=!pose.inspecting&&(onLens(act.part)||pose.falling)
   if(bodyPart(act.part)||act.carryLens)pose.down(act)
   if(bodyPart(act.part)){
     fx.play('touch',{gain:.52})
   }else{
     mech.hold(act)
     fx.play(act.turnable?'touch':'press',{gain:.57})
   }
   wake();return true
 }
 function move(act,x,y){
   if(act!==held)return false
   const dx=x-act.x,dy=y-act.y
   if(Math.hypot(dx,dy)>6)act.drag=true
   // A deliberate sideways stroke on a lens ring turns it. An upward pull
   // lifts the entire camera, even when it started over the same knurl.
   if(act.carryLens&&!act.caught&&act.drag&&!act.chosen){
     act.chosen=true
     if((act.part==='Focus'||act.part==='Aperture')&&Math.abs(dx)>Math.abs(dy)*1.55)act.carryLens=false
   }
   if(bodyPart(act.part)||act.carryLens)pose.move(act,x,y)
   else mech.move(act,dx,dy)
   wake();return true
 }
 function release(act,cancel=false){
   if(act!==held)return false
   held=null
   const id=act.part
   if(bodyPart(id)||act.carryLens)pose.release(act,cancel)
   if(act.carryLens&&(act.drag||act.caught)){
     mech.release(act,true)
   }else if(bodyPart(id)){
     if(!cancel&&!act.drag&&!act.caught){
       if(!pose.inspecting)open()
       else if(id==='Body')close()
       else if(view.playing)view.playback()
       else{parts.Shutter.up(false,true);shoot()}
     }
   }else{
     mech.release(act,cancel)
     if(!cancel){
       if(id==='Power')power(parts.Power.value==='ON')
       else if(id==='Shutter')shoot()
       else if(id==='Playback'){
         if(view.playback())fx.play('confirm',{gain:.48})
       }else if(id==='AFON'&&view.playing)view.playback()
       if(!act.turnable&&id!=='Shutter')fx.play('release',{gain:.49})
     }
   }
   wake();return true
 }
 function wheel(hit,delta){
   if(hit?.id!=='alpha'||held||!delta)return false
   let id=hit.part
   if(['Up','Right','Down','Left','Center'].includes(id))id='Wheel'
   if(parts[id]?.meta.kind!=='turn')return false
   if(id==='Power')power(delta<0)
   else mech.nudge(id,delta<0?1:-1)
   fx.play('dial',{gain:.46});wake()
   return true
 }
 function tick(now,dt){
   const previous=refresh
   refresh=false
   const mechanical=mech.tick(dt,a.reduced)
   const changed=pose.tick(dt)
   const focus=parts.Shutter.held||parts.AFON.held
   const exposing=view.tick(now,dt,focus,parts.ScreenTilt.amount)
   return previous||mechanical||changed||exposing
 }
 let shifted=false
 function cableSupport(height,shift=0){
   if(pose.fraction>.04||pose.inspecting)return
   root.position.y=pose.falling||held||pose.fraction?Math.max(root.position.y,pose.home.y+height):pose.home.y+height
   // Only a resting camera yields when its open monitor meets a fixed plug.
   if(!held&&!pose.falling&&!pose.fraction){
     if(shift||shifted)root.position.x=pose.home.x-shift
     shifted=shift>0
   }
 }
 return {root,nodes,eye:view.eye,home:pose.home,hit,hover,press,move,release,wheel,tick,cableSupport,
   contactShadow:pose.contactShadow,get cableActive(){return !pose.inspecting&&pose.fraction<=.04},
   beforeRender:view.beforeRender,open,close,
   get inspecting(){return pose.inspecting},get falling(){return pose.falling},get held(){return !!held},get active(){return held?.part||hovered},
   get powered(){return view.powered},get playing(){return view.playing},get shots(){return view.shots},
   get frames(){return view.frames}}
}
