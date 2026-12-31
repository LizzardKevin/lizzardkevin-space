import * as T from 'three'
import {alphaPlacement,playerBounds} from '../Camera/placement.mjs'
import {bindStrap} from '../Camera/dynamics.mjs'
import {grip} from './grip.mjs'
import {trace} from '../Web/contact.mjs'
import {deskShadow} from '../Web/desk-tone.mjs'

const {clamp,lerp,smoothstep}=T.MathUtils
const V=T.Vector3,Q=T.Quaternion

function shade(a,strap,scale,floor){
 const c=document.createElement('canvas')
 c.width=c.height=768
 const ctx=c.getContext('2d'),unit=2
 ctx.translate(288,282)
 function stain(x,z,w,h,rot,blur,alpha,round=.35){
   ctx.save();ctx.translate(x*unit,z*unit);ctx.rotate(rot)
   ctx.filter='blur('+blur*unit+'px)'
   ctx.fillStyle='rgba(32,27,25,'+alpha+')'
   ctx.beginPath();ctx.roundRect(-w,-h,w*2,h*2,round*Math.min(w,h)*unit)
   ctx.fill();ctx.restore()
 }
 stain(18,31,154,128,-.15,22,.15)
 stain(2,4,139,62,0,10,.26)
 stain(0,0,127,37,0,2.1,.55,.17)
 stain(-47,17,34,42,-.06,2,.54)
 stain(12.8,79,44,96,0,7.4,.26)
 stain(12.8,124,21,6,0,1.6,.41)
 const map=new T.CanvasTexture(c)
 map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
 const mesh=new T.Mesh(new T.PlaneGeometry(.384,.384),
   new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,toneMapped:false}))
 const soften={value:0}
 mesh.material.customProgramCacheKey=()=> 'A7 / desk shadow'
 mesh.material.onBeforeCompile=shader=>{
   shader.uniforms.softShadow=soften
   shader.fragmentShader='uniform float softShadow;\n'+shader.fragmentShader.replace(
     '#include <map_fragment>','diffuseColor *= texture2D(map,vMapUv,softShadow);')
 }
 deskShadow(mesh.material)
 mesh.name='A7 / contact';mesh.rotation.x=-Math.PI/2;mesh.position.set(.048,.00003,.051)
 mesh.renderOrder=-6;mesh.raycast=()=>{}
 const pad=new T.Group(),base=new T.Group()
 pad.name='A7 / ground';pad.add(base);base.add(mesh)
 const {points,radius}=strap
 const wrist=trace(pad,'A7 / wrist contact',points.length*12)
 let valid=false
 function refresh(p,heading,lift,size,moving){
   const alpha=a.settings.active.shadow
   const height=Math.max(0,p.y-floor)
   pad.visible=lift<.999
   if(!pad.visible){valid=false;return}
   base.position.set(p.x+.16*height,floor,p.z-.07*height)
   base.rotation.y=heading;base.scale.setScalar(scale)
   mesh.material.opacity=Math.min(1,alpha*1.18)*(1-lift)*Math.exp(-height*26)
   soften.value=Math.log2(1+height*260)
   wrist.strength.value=alpha*(1-lift)
   if(valid&&!moving)return
   // Use the same contact integral as the headphone lead. The doubled webbing
   // can settle around either side of the cabinet, independent of the camera.
   for(let i=1;i<points.length;i++){
     const half=(radius[i-1]+radius[i])*.5*size
     wrist.segment(points[i-1],points[i],half,12,.046,.55,.0069*size,66)
   }
   wrist.commit();valid=true
 }
 return {pad,refresh}
}


export function positioning(a,root,nodes,options,fx){
 const {position,scale,yaw}={...alphaPlacement,...options}
 const home=new V(...position),floor=position[1],hand=home.clone()
 const velocity=new V(),twist=new V(),offset=new V(),rest=new Q(),angles=new T.Euler()
 let heading=yaw,lift=0,inspect=false,held=null,falling=false,landing=null
 let reach=1,reachFrom=1,reachTime=.19
 const aim=new V(),given=new V(),prior=new V()
 const damp=(k,dt)=>a.reduced?1:1-Math.exp(-k*dt)
 root.scale.setScalar(scale)
 root.position.copy(home);root.rotation.y=heading;root.updateMatrixWorld()
 const strapTick=bindStrap(root,nodes),handPose=grip(a,root,nodes,scale)
 const ground=shade(a,strapTick,scale,floor)
 const housing=new T.Box3(),silhouette=new T.Box3(),earcups=new T.Box3(),headset=new T.Box3()
 const occluder=new T.Box3(new V(playerBounds.left,floor+.015,playerBounds.back),new V(playerBounds.right,playerBounds.top,playerBounds.front))
 const normal=new V(),ray=new T.Ray(),point=new V(),hit=new V()
 const support=[],panel=[]
 for(const y of [-.027,.027])for(const z of [-.003,.003])panel.push(new V(.079,y,z))
 for(const x of [-.009,.034])for(const z of [-.037,.011])support.push(new V(x,.097,z))
 for(const x of [-.076,.076])for(const y of [0,.072])for(const z of [-.027,.028])support.push(new V(x,y,z))
 for(const z of [.037,.134])for(let j=0;j<12;j++){
   const t=j*Math.PI/6
   support.push(new V(.0128+.041*Math.cos(t),.0409+.041*Math.sin(t),z))
 }
 function orient(){
   rest.setFromEuler(angles.set(twist.x,heading,twist.z,'YXZ'))
   silhouette.makeEmpty()
   for(const sample of support)silhouette.expandByPoint(point.copy(sample).multiplyScalar(scale).applyQuaternion(rest))
   const {ScreenHinge,ScreenTilt}=nodes
   for(const p of panel){
     point.copy(p).applyQuaternion(ScreenTilt.quaternion).add(ScreenTilt.position)
       .applyQuaternion(ScreenHinge.quaternion).add(ScreenHinge.position)
     silhouette.expandByPoint(point.multiplyScalar(scale).applyQuaternion(rest))
   }
   const {left,right,back,front}=playerBounds
   // Include the rack and its contents, but allow a lift over the top.
   housing.min.set(left-.006,floor-.001,back-.011).sub(silhouette.max)
   housing.max.set(right+.004,playerBounds.top+.154,front+.016).sub(silhouette.min)
   earcups.copy(headset)
   earcups.min.sub(silhouette.max);earcups.max.sub(silhouette.min)
 }
 function open(){
   if(inspect)return
   inspect=true;aim.set(0,0,0);given.copy(aim)
   a.invalidate()
 }
 function close(){inspect=false;a.invalidate()}
 function down(act){
   act.from=home.clone();act.wasOpen=inspect
   act.heading=heading;act.aim=given.clone()
   if(inspect)return
   act.grabLocal=root.worldToLocal(act.point.clone())
   headset.setFromObject(a.chosen('HP_Headset'),true).expandByScalar(.002)
   act.depth=point.subVectors(act.point,a.camera.position).dot(a.camera.getWorldDirection(normal))
   // Looking straight at the machine, a vertical pull should not slide the
   // camera away on the table. Blend towards the image plane for overhead views.
   act.plane=normal.clone()
   act.plane.y*=smoothstep(Math.abs(normal.y),.76,.98)
   act.plane.normalize()
   act.span=point.dot(act.plane)
   act.previousDepth=act.depth
   act.metres=2*act.depth*Math.tan(a.camera.fov*Math.PI/360)/a.size[1]
   act.beginY=hand.y
   act.side=Math.abs(normal.z)>=Math.abs(normal.x)?'z':'x'
   act.sign=Math.sign(-normal[act.side])||1
   act.overhead=Math.abs(normal.y)>.85
   act.draw=0
   act.client=[act.x,act.y];act.twist=new V()
   act.caught=falling
   if(falling){held=act;falling=false;landing=null;velocity.setScalar(0)}
 }
 function move(act,x,y){
   if(!act.drag)return
   const dx=x-act.x,dy=y-act.y
   if(act.wasOpen){
     const precision=act.part==='Screen'
     const gain=(precision?.78:3.36)/Math.max(270,Math.min(...a.size))
     given.x=act.aim.x+dy*gain
     given.y=act.aim.y-dx*gain
     if(precision){
       given.x=clamp(given.x,-.94,.94)
       given.y=clamp(given.y,-1.08,1.08)
     }
     return
   }
   held=act;falling=false
   const vx=x-act.client[0],vy=y-act.client[1]
   act.client[0]=x;act.client[1]=y;act.pending=true
   act.twist.set(clamp(vy*.008,-.18,.18),0,clamp(-vx*.009,-.21,.21))
   heading=act.heading+clamp(dx*.0023,-1.2,1.2)
 }
 // Keep the exact grabbed surface point on the pointer ray, including when
 // the grip banks. If the body crosses the player, come towards the viewer
 // along that same ray, leaving a clear vertical path back to the table.
 function carry(act,dt){
   const [x,y]=act.client
   twist.lerp(act.twist,damp(28,dt))
   act.twist.multiplyScalar(Math.exp(-dt*12))
   if(twist.lengthSq()<1e-9)twist.setScalar(0)
   orient()
   offset.copy(act.grabLocal).multiplyScalar(scale).applyQuaternion(rest)
   ray.copy(a.pointer(x,y).ray)
   ray.origin.sub(offset)
   let t=act.span/Math.max(.15,ray.direction.dot(act.plane))
   let minY=floor-silhouette.min.y
   if(y<act.y)minY=Math.max(minY,act.beginY+(act.y-y)*act.metres*.76)
   if(ray.direction.y<-.005)t=Math.min(t,(minY-ray.origin.y)/ray.direction.y)
   // Bring the camera into the clear as it leaves the desk. Keep that
   // depth for the rest of the gesture so an edge crossing can never send
   // the pickup back and forth between the near and far faces of the player.
   const {side,sign}=act
   const plane=(sign>0?housing.max:housing.min)[side]+sign*.009
   if(!act.overhead&&sign*ray.direction[side]<-.11){
     const front=(plane-ray.origin[side])/ray.direction[side]
     const path=Math.hypot(x-act.x,y-act.y)*act.metres
     act.draw=Math.max(act.draw,smoothstep(path,0,.125))
     if(front>0&&front<t)t=lerp(t,front,act.draw)
   }
   prior.copy(hand)
   ray.at(Math.max(a.camera.near+scale*.151,t),hand)
   for(const box of [earcups,housing]){
     if(box.containsPoint(hand)&&!box.containsPoint(ray.origin)&&ray.intersectBox(box,hit)){
       hand.copy(hit).addScaledVector(ray.direction,-.001)
       act.draw=1
     }
   }
   wall(housing)
   hand.y=Math.max(hand.y,floor-silhouette.min.y)
   // Crossing a hanging cup can require a discontinuous change in depth.
   // Carry the previous angular size across that crossing, then let the grip
   // settle to its true size. Scale about the held point, never the origin.
   const z=point.copy(hand).add(offset).sub(a.camera.position).dot(a.camera.getWorldDirection(normal))
   if(!a.reduced&&z<act.previousDepth*.96){
     reachFrom=reach=clamp(reach*z/act.previousDepth,.68,1)
     reachTime=0
   }
   act.previousDepth=z
   velocity.subVectors(hand,prior).multiplyScalar(1/Math.max(dt,.004)).clampLength(0,2.1)
   act.pending=false
 }
 // Fall vertically whenever there is clear, reachable table beneath the
 // camera. Otherwise find a nearby landing that stays clear of the hardware
 // and keeps the grip visible above the navigation.
 function table(){
   const [w,h]=a.size
   const handle=new V(0,.046,0).multiplyScalar(scale)
   const [releaseX]=a.project(point.copy(hand).add(handle))
   const [x,y]=a.project(point.set(hand.x,floor+handle.y,hand.z))
   const box=document.querySelector('.views')?.getBoundingClientRect()
   const nav=box?box.top-a.canvas.getBoundingClientRect().top:h-55
   const size=clamp(.045*scale*h/(2*Math.tan(a.camera.fov*Math.PI/360)*Math.max(.2,a.camera.position.distanceTo(point))),12,Math.min(h,w)*.15)
   const lens=new V(.0128,.04,.123).multiplyScalar(scale).applyAxisAngle(new V(0,1,0),heading)
   const [lx,ly]=a.project(point.set(hand.x,floor,hand.z).add(lens))
   const overhead=hand.y>earcups.min.y
   const obstacles=overhead?[housing,earcups]:[housing]
   const weight=clamp(size/(.045*scale),420,1580)
   function blocked(v,pad=0){
     for(const box of obstacles){
       if(v.x>box.min.x-pad&&v.x<box.max.x+pad&&v.z>box.min.z-pad&&v.z<box.max.z+pad)return true
     }
     return false
   }
   const trapped=blocked(hand)
   if(!trapped&&x>size&&x<w-size&&y>size&&y<nav-size*.82&&lx>size*.6&&lx<w-size*.6&&ly<h-size*.54)return null
   const center=clamp(trapped?x:releaseX,size,w-size)
   let best=Infinity,end=null
   const start=hand.clone();start.y=floor
   const to=new V(),sight=new T.Ray()
   sight.origin.copy(a.camera.position)
   // Search progressively wider rings on the tabletop. A shallow viewing
   // angle can map neighbouring screen pixels to opposite sides of the room.
   for(const r of [0,.025,.049,.073,.10,.134,.178,.229,.294,.37,.49,.65]){
     if((r*weight)**2>best)break
     for(let j=0;j<(r?24:1);j++){
       const theta=j*Math.PI/12
       to.set(start.x+Math.cos(theta)*r,floor,start.z+Math.sin(theta)*r)
       if(blocked(to,r?.01:0))continue
       point.copy(to).add(handle)
       const [px,py]=a.project(point)
       if(px<size*.56||px>w-size*.56||py<size*.55||py>nav-size*.25)continue
       sight.direction.subVectors(point,sight.origin)
       const reach=sight.direction.length()
       sight.direction.normalize()
       if(sight.intersectBox(occluder,hit)&&hit.distanceTo(sight.origin)<reach-.015)continue
       const [tx,ty]=a.project(point.copy(to).add(lens))
       const clip=Math.max(size*.82-tx,tx-w+size*.82,ty-nav+size*.72,0)
       const hidden=Math.max(0,py-nav+size,ty-h+size*.96)
       const cost=(px-center)**2*.53+(r*weight)**2+clip*clip*2+hidden*hidden*32
       if(cost<best){best=cost;end=to.clone()}
     }
   }
   if(end&&end.equals(start))return null
   const edge=overhead?housing.clone().union(earcups):housing
   if(!end){
     if(!trapped)return null
     // A tight close-up may have no visible piece of desk. Release over
     // the closest free edge so the camera can still reach the ground.
     for(const axis of ['x','z'])for(const sign of [-1,1]){
        const toEdge=(sign>0?edge.max:edge.min)[axis]+sign*.016
        const travel=Math.abs(toEdge-start[axis])
        if(travel<best){best=travel;end=start.clone();end[axis]=toEdge}
     }
   }
   const corner=end.clone()
   if(start.z>=edge.max.z-.009&&end.z<edge.max.z&&start.x>edge.min.x&&start.x<edge.max.x){
     corner.z=edge.max.z+.003
     corner.x=(end.x>edge.max.x?edge.max.x+.003:edge.min.x-.003)
   }
   const length=corner.distanceTo(start)+corner.distanceTo(end)
   const split=corner.distanceTo(start)/Math.max(.00001,length)
   return {start,corner,end,split,t:0,duration:Math.max(.14,Math.sqrt(2*Math.max(0,hand.y-floor)/9.81))}
 }
 function release(act,cancel){
   if(act.wasOpen){if(cancel)given.copy(act.aim);return}
   if(held!==act)return
   if(cancel){
     hand.copy(act.from);home.copy(hand);heading=act.heading
     twist.setScalar(0);velocity.setScalar(0);falling=false
     reach=1;reachTime=.19
   }else{
     if(act.pending)carry(act,1/90)
     velocity.multiplyScalar(.13)
     landing=table()
     falling=true
   }
   held=null
 }
 function wall(box){
   if(!box.containsPoint(hand))return
   const {min,max}=box
   const d=Math.min(hand.x-min.x,max.x-hand.x,hand.z-min.z,max.z-hand.z)
   if(d===hand.x-min.x){hand.x=min.x-.0001;velocity.x=Math.min(0,velocity.x)}
   else if(d===max.x-hand.x){hand.x=max.x+.0001;velocity.x=Math.max(0,velocity.x)}
   else if(d===hand.z-min.z){hand.z=min.z-.0001;velocity.z=Math.min(0,velocity.z)}
   else{hand.z=max.z+.0001;velocity.z=Math.max(0,velocity.z)}
 }
 function drop(dt){
   twist.multiplyScalar(Math.exp(-dt*13.4))
   if(twist.lengthSq()<1e-7)twist.setScalar(0)
   orient()
   prior.copy(hand)
   velocity.y-=dt*9.81
   hand.addScaledVector(velocity,dt)
   if(landing){
     const {start,corner,end,split,duration}=landing
     const k=smoothstep(landing.t+=dt,0,duration)
     if(k<split)point.lerpVectors(start,corner,k/split)
     else point.lerpVectors(corner,end,(k-split)/Math.max(1e-5,1-split))
     hand.x=point.x;hand.z=point.z
     velocity.x=velocity.z=0
     if(k>=1)landing=null
   }
   for(const box of [earcups,housing]){
     if(landing&&prior.y>=box.max.y-.003&&box.containsPoint(hand)){
       hand.y=box.max.y+.0002
       velocity.y=0
     }else wall(box)
   }
   const supportHeight=floor-silhouette.min.y
   if(hand.y<=supportHeight&&velocity.y<=0){
     const impact=-velocity.y
     hand.y=supportHeight
     velocity.x*=.46;velocity.z*=.46
     velocity.y=impact>.76&&!a.reduced?.142*impact:0
     if(impact>.22)fx.play('release',{gain:clamp(impact*.24,.25,.85)})
     if(!landing&&velocity.lengthSq()<.001&&twist.lengthSq()===0){
       home.copy(hand);home.y=floor;hand.copy(home)
       velocity.setScalar(0);falling=false
     }
   }
 }
 function tick(dt){
   const old=lift,next=inspect?1:0,wasFalling=falling,oldReach=reach
   if(reachTime<.19){
     reachTime=Math.min(.19,reachTime+dt)
     reach=lerp(reachFrom,1,smoothstep(reachTime,0,.19))
   }
   lift=lerp(lift,next,damp(inspect?8.3:10.2,dt))
   if(Math.abs(lift-next)<.0004)lift=next
   aim.lerp(given,damp(19,dt))
   if(aim.distanceToSquared(given)<1e-9)aim.copy(given)
   if(held)carry(held,dt)
   else if(falling){
     for(let t=dt;t>0&&falling;t-=1/180)drop(Math.min(t,1/180))
   }else orient()
   root.position.copy(hand).addScaledVector(offset,1-reach)
   root.quaternion.copy(rest)
   root.scale.setScalar(scale*reach)
   if(lift>0)handPose(smoothstep(lift,0,1),aim)
   root.updateMatrixWorld()
   const movingStrap=strapTick(dt,floor,a.reduced)
   ground.refresh(hand,heading,lift,root.scale.x,movingStrap||held||wasFalling||old!==lift)
   return movingStrap||oldReach!==reach||old!==lift||lift!==next||!!held||wasFalling||!aim.equals(given)
 }
 return {home,shadow:ground.pad,down,move,release,tick,open,close,
   contactShadow(){ground.refresh(root.position,heading,lift,root.scale.x,false)},
   get inspecting(){return inspect},get falling(){return falling},get fraction(){return lift}}
}
