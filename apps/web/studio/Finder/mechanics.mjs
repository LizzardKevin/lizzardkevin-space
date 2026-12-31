import * as T from 'three'

const {clamp,lerp,smoothstep,euclideanModulo}=T.MathUtils
const {PI}=Math
const V=T.Vector3,Q=T.Quaternion
const sector=id=>['Up','Right','Down','Left'].includes(id)
const foldAxis=id=>id==='ScreenHinge'||id==='ScreenTilt'
const wrap=v=>Math.atan2(Math.sin(v),Math.cos(v))

function lever(o){
 const meta=o.userData.alpha
 const origin=o.position.clone(),rest=o.quaternion.clone(),axis=new V(...meta.axis)
 const direction=axis.clone().applyQuaternion(rest),rotation=new Q()
 const button=meta.kind!=='turn',stick=meta.kind==='stick',circular=meta.id==='Mode'
 const [lo,hi]=meta.range
 let on=0,amount=0,goal=0,pulse=0,highlight=0,hot=false
 const finish=[]
 const baseHighlight=new T.Color(.055,.039,.019)
 const offset=new V(),tilt=new Q(),tiltAxis=new V()
 // A mechanical part owns its painted meshes. Do not highlight neighbouring controls.
 for(const m of o.children)if(m.isMesh&&m.material.emissive){
   m.material=m.material.clone()
   finish.push(m.material)
 }
 function set(value){
   goal=meta.continuous||circular?value:clamp(value,lo,hi)
 }
 function distance(a,b){return Math.abs(circular?wrap(a-b):a-b)}
 function index(){
   return meta.stops.reduce((i,angle,j,stops)=>distance(angle,goal)<distance(stops[i],goal)?j:i,0)
 }
 function detent(j){
   const next=meta.stops[j]
   set(circular?goal+wrap(next-goal):next)
 }
 function snap(){
   if(meta.stops&&meta.id!=='Focus')detent(index())
 }
 function nudge(sign){
   if(meta.stops&&meta.id!=='Focus'){
     const n=meta.stops.length,i=index()
     detent(circular?euclideanModulo(i+sign,n):clamp(i+sign,0,n-1))
   }else set(goal+PI/15*sign)
 }
 function click(){
   nudge(!circular&&(meta.stops?index()===meta.stops.length-1:goal>=hi)?-1:1)
 }
 function depress(fraction){
   on=fraction
   if(fraction>0)pulse=0
 }
 function up(cancel,full=false){
   on=0;offset.set(0,0,0)
   pulse=cancel?0:full?.085:.052
 }
 function apply(){
   if(button){
     o.position.copy(origin).addScaledVector(direction,amount)
     if(stick){
       const mag=offset.length()
       o.quaternion.copy(rest)
       if(mag>0)o.quaternion.multiply(tilt.setFromAxisAngle(tiltAxis.copy(offset).divideScalar(mag),Math.min(1,mag)*meta.tilt))
     }
   }else o.quaternion.copy(rest).multiply(rotation.setFromAxisAngle(axis,amount))
 }
 function tick(dt,reduce,limit){
   const previous=amount,h=highlight
   if(button&&meta.id!=='Barrel')goal=pulse>0?hi:hi*on
   const target=limit??goal
   const raw=(reduce||pulse>0)?target:lerp(amount,target,1-Math.exp(-dt*(button?74:26)))
   amount=Math.abs(raw-target)<(button?1e-6:1e-4)?target:raw
   pulse=Math.max(0,pulse-dt)
   const aim=hot?.78:0
   highlight=reduce?aim:lerp(highlight,aim,1-Math.exp(-dt*22))
   if(Math.abs(highlight-aim)<.005)highlight=aim
   if(h!==highlight)for(const m of finish)m.emissive.copy(baseHighlight).multiplyScalar(highlight)
   if(amount!==previous||stick)apply()
   return h!==highlight||amount!==previous||pulse>0||on>0
 }
 return {meta,o,set,snap,nudge,click,depress,up,tick,offset,
   select(value){detent(meta.values.indexOf(value))},
   hover(v){hot=v},get value(){return meta.values?.[index()]},
   get amount(){return amount},get goal(){return goal},get held(){return on>0}}
}

// Work in the dial's starting coordinate frame. Turning the mesh must not feed
// back into the pointer angle. A grazing ray drives the exposed knurl tangentially.
function dialDrag(a,act,item){
 const matrix=item.o.matrixWorld.clone(),inverse=matrix.clone().invert()
 const p=act.point.clone().applyMatrix4(inverse)
 const r=Math.hypot(p.x,p.y)
 const ray=new T.Ray(),point=new V()
 const local=(x,y)=>ray.copy(a.pointer(x,y).ray).applyMatrix4(inverse)
 const face=Math.abs(local(act.x,act.y).direction.z)
 const [cx,cy]=a.project(point.set(0,0,p.z).applyMatrix4(matrix))
 const [sx,sy]=a.project(point.set(p.x-.05*p.y,p.y+.05*p.x,p.z).applyMatrix4(matrix))
 const tx=20*(sx-act.x),ty=20*(sy-act.y),span=Math.hypot(tx,ty)
 const direct=face>.44&&r>.0015&&Math.hypot(act.x-cx,act.y-cy)>6
 const barrel=!direct&&r>.004&&['Focus','Aperture','DriveMode','DialFront','Wheel'].includes(item.meta.id)
 const radius=clamp(span,16,142)
 let last=Math.atan2(p.y,p.x),angle=0,tracking=direct||barrel,lastStep=0
 function intersection(){
   if(direct)return (p.z-ray.origin.z)/ray.direction.z
   // Viewed from the side, an optical ring is a cylinder. The first root
   // is the visible surface; a hidden point behind the glass cannot drive it.
   const o=ray.origin,d=ray.direction
   const A=d.x*d.x+d.y*d.y,B=o.x*d.x+o.y*d.y,C=o.x*o.x+o.y*o.y-r*r
   const disc=B*B-A*C
   return disc>=0&&A>1e-5?(-B-Math.sqrt(disc))/A:-1
 }
 return (dx,dy)=>{
   const slide=span>4?(tx*dx+ty*dy)/(span*radius):(Math.abs(dx)>Math.abs(dy)?dx:-dy)*.021
   if(tracking){
     local(act.x+dx,act.y+dy)
     const dist=intersection()
     if(dist>0){
       ray.at(dist,point)
       const next=Math.atan2(point.y,point.x),step=wrap(next-last)
       if(Math.hypot(point.x,point.y)>=r*.26&&Math.abs(step)<1.55){
         angle+=step;last=next;lastStep=slide
         return angle
       }
     }
     tracking=false
   }
   return angle+slide-lastStep
 }
}

export function actuators(a,nodes,fx){
 const parts={}
 for(const [id,o] of Object.entries(nodes)){
   const {kind}=o.userData.alpha
   if(['press','slide','stick','turn'].includes(kind))parts[id]=lever(o)
 }
 const all=Object.values(parts)
 let hot=null,fold=null
 function hover(id){
   if(hot===id)return
   parts[hot]?.hover(false);hot=id;parts[hot]?.hover(true)
 }
 function hold(act){
   const item=parts[act.part]
   if(!item)return
   const m=item.meta
   if(m.kind!=='turn')item.depress((m.half||m.range[1])/m.range[1])
   if(m.kind==='turn'||sector(m.id)){
     const dial=act.knob=sector(m.id)?parts.Wheel:item
     act.rest=dial.goal
     act.notch=0
     if(foldAxis(m.id)){
       act.bank=parts.ScreenHinge.goal
       act.tilt=parts.ScreenTilt.goal
       fold=null
     }else act.sweep=dialDrag(a,act,dial)
   }
 }
 function hinge(open){
   // A folding monitor clears its recess before turning over.
   fold={open,phase:0,initialH:parts.ScreenHinge.goal,initialT:parts.ScreenTilt.goal}
 }
 function nudge(id,sign){
   if(foldAxis(id)){
     fold=null
     if(parts.ScreenHinge.goal>-PI*.52)id='ScreenHinge'
   }
   parts[id].nudge(sign)
   if(id==='ScreenHinge'&&parts.ScreenHinge.goal>-PI*.52)parts.ScreenTilt.set(0)
 }
 function move(act,dx,dy){
   const item=parts[act.part]
   if(!item)return
   const m=item.meta
   if(m.kind==='stick'){
     item.offset.set(dy/24,dx/24,0)
     return
   }
   if(!act.drag||!act.knob)return
   if(foldAxis(m.id)){
     if(act.bank<-PI*.52&&Math.abs(dy)>Math.abs(dx)){
       parts.ScreenTilt.set(act.tilt-dy*.018)
     }else{
       const swing=act.bank+(Math.abs(dx)>Math.abs(dy)?dx:dy)*.015
       parts.ScreenHinge.set(swing)
       parts.ScreenTilt.set(act.tilt*smoothstep(-swing,PI*.52,PI*.76))
     }
     return
   }
   if(sector(m.id))item.up(true)
   const dial=act.knob
   dial.set(act.rest+act.sweep(dx,dy))
   const k=Math.round((dial.goal-act.rest)/(m.step||.18))
   if(act.notch!==k){act.notch=k;fx.play('dial',{gain:.45})}
 }
 function release(act,cancel){
   const item=parts[act.part]
   if(!item)return
   const id=act.part
   if(item.meta.kind!=='turn')item.up(cancel||sector(id)&&act.drag,id==='Shutter')
   if(!act.knob||sector(id)&&!act.drag)return
   if(cancel){
     act.knob.set(act.rest)
     if(foldAxis(id)){
       parts.ScreenHinge.set(act.bank);parts.ScreenTilt.set(act.tilt)
     }
     return
   }
   if(foldAxis(id)){
     if(!act.drag)hinge(act.bank>-.5)
   }else if(id==='Power'&&act.select)parts.Power.select(act.select)
   else if(act.drag)act.knob.snap()
   else{
     item.click()
     fx.play('dial',{gain:.52})
   }
 }
 function tick(dt,reduce){
   if(fold){
     fold.phase=reduce?1:Math.min(1,fold.phase+dt*1.42)
     const t=fold.phase
     const {initialH,initialT,open}=fold
     parts.ScreenHinge.set(lerp(initialH,open?-PI:0,smoothstep(t,open?0:.36,open?.68:1)))
     parts.ScreenTilt.set(lerp(initialT,open?-PI:0,smoothstep(t,open?.41:0,open?1:.57)))
     if(t===1)fold=null
   }
   const {range:[lo,hi],extension}=parts.Focus.meta
   parts.Barrel.set(extension*clamp((parts.Focus.amount-lo)/(hi-lo),0,1))
   let dirty=!!fold
   const {ScreenHinge:hinge,ScreenTilt:tilt}=parts
   // The monitor cannot turn over inside its recess. The same stop governs
   // dragging, wheel input and a tap interrupted halfway through a fold.
   for(const item of all){
     let limit
     if(item===hinge&&!reduce&&Math.abs(tilt.amount)>.01)limit=Math.min(hinge.goal,-PI*.52)
     if(item===tilt&&hinge.amount>-PI*.5)limit=0
     if(item.tick(dt,reduce,limit))dirty=true
   }
   return dirty
 }
 return {parts,hover,hold,move,release,tick,nudge}
}
