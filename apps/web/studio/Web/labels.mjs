import rawSource from '../Motion/card.mjs?raw'
const SPACE_CARD_SOURCE=rawSource.slice(rawSource.indexOf('export function field'),rawSource.indexOf('export function drawCard')).trim().replace(/^export /gm,'')
import * as T from 'three'
import {$,notice} from './params.mjs'
import {drawCard,drawImageFrame,cardSource} from '../Motion/card.mjs'

const V=T.Vector3,Q=T.Quaternion,PI=Math.PI
const {clamp,lerp,damp}=T.MathUtils
const ramp=(x,a,b)=>{const f=clamp((x-a)/(b-a),0,1);return f*f*f*(10+f*(6*f-15))}
const paperW=.076,paperH=.038,floor=-.022,rest=floor+.00042,thickness=.00032
const down=new Q().setFromAxisAngle(new V(1,0,0),-PI/2),worldY=new V(0,1,0)
const flat=spin=>new Q().setFromAxisAngle(worldY,spin).multiply(down)
const body=new T.Box3(new V(-.05,floor,-.20),new V(.45,.535,.041))
const nx=16,ny=14
const radius=Math.hypot(paperW,paperH)/2
const inertia=(paperW**2+paperH**2)/12
const travel=t=>-Math.expm1(-1.12*t)/1.12

// Separating axes in the desk plane. Only overlapping sheets support one another.
function overlaps(a,b){
  const dx=a.target.x-b.target.x,dz=a.target.z-b.target.z
  const c=Math.abs(Math.cos(a.spin-b.spin)),s=Math.abs(Math.sin(a.spin-b.spin))
  for(const angle of [a.spin,b.spin]){
    const x=Math.cos(angle),z=Math.sin(angle)
    if(2*Math.abs(dx*x-dz*z)>=paperW*(1+c)+paperH*s||
       2*Math.abs(dx*z+dz*x)>=paperH*(1+c)+paperW*s)return false
  }
  return true
}

// Local Z is the normal to the page. A travelling fold can bend the edges
// independently without separating the two faces or disturbing the printed UVs.
function flexAt(u,v,phase){
  return .66*Math.sin(3.8*v+phase+u)+.34*Math.sin(5*u+phase*.67+v)
}
function shape(p,amount,phase,feed=1,root=0){
  const g=p.sheet.geometry,pos=g.attributes.position,uv=g.attributes.uv
  const length=paperH*feed,feedChanged=feed!==p.feed
  for(let j=0;j<=ny;j++){
    const v=j/ny,l=length*v
    for(let i=0;i<=nx;i++){
      const index=j*(nx+1)+i,u=i/nx-.5
      const flex=flexAt(u,v,phase)
      const z=.00010*Math.sin(PI*v)*feed-l*l*root+amount*flex
      pos.setXYZ(index,u*paperW,length*.5-l,z)
      if(feedChanged)uv.setY(index,feed*(1-v))
    }
  }
  p.feed=feed
  pos.needsUpdate=true
  if(feedChanged)uv.needsUpdate=true
  g.computeVertexNormals()
  g.computeBoundingSphere()
}

export function printTable(a,source,fx,shadow){
 const sheets=[],stack=[],mouth=new V(...source.centerGLB),group=new T.Group()
 let picked=null,grip=null,lastStart=-Infinity
 group.name='Printed';a.scene.add(group)
 const back=$('take'),save=$('savecode'),copy=$('copyimage')
 let resultTimer,copyRun=0
 const messages={
   zh:{actions:'名片操作',save:'下载动画源码',copy:'复制图片',done:'图片已复制',failed:'未能复制图片，请检查浏览器的剪贴板权限'},
   en:{actions:'Card actions',save:'Download animation source code',copy:'Copy image',done:'Image copied',failed:'Could not copy the image. Check your browser’s clipboard permissions.'}
 }
 let words
 function language(){
   const next=messages[document.documentElement.lang]||messages.zh
   if(words===next)return
   back.setAttribute('aria-label',next.actions)
   save.setAttribute('aria-label',next.save)
   copy.setAttribute('aria-label',next.copy)
   // Other controls share the live region. Only translate our own last announcement.
   if(words){
     const status=$('status').textContent
     if(status===words.done)notice(next.done)
     if(status===words.failed)notice(next.failed)
   }
   words=next
 }
 language()
 window.addEventListener('studio-language',language)
 function play(name,p,gain=1){
   const [x]=a.project(p.sheet.position)
   fx.play(name,{gain,pan:clamp(2*x/a.size[0]-1,-1,1)})
 }
 function frameArt(p,now){
   const detailed=p===picked
   if(now-p.last<(detailed?31:p.landed?68:42))return false
   p.last=now
   const tex=detailed?p.full:p.compact
   drawCard(tex.image,p.state,Math.max(0,now-p.stamp)*.001)
   tex.needsUpdate=true
   return true
 }
 function paperMap(c){
   const tex=new T.CanvasTexture(c)
   tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=8
   return tex
 }
 function showInk(p,tex){
   p.sheet.material.map=p.sheet.material.emissiveMap=tex
   p.sheet.material.needsUpdate=true
 }
 // Project the two controls from the same physical plane as the ink.
 // The hit boxes stay at least finger-sized even when the card is small.
 function positionActions(mesh,width){
   const slot=clamp(width*.055,44,96)
   const unit=paperW/width
   const x=paperW*.5-unit*(width*.021+slot*2)
   const y=-paperH*.5+unit*(slot+Math.max(6,width/24-slot*.5))
   const project=(u,v)=>a.project(new V(u,v,0).applyMatrix4(mesh.matrixWorld))
   mesh.updateWorldMatrix(true,false)
   const [left,top]=project(x,y)
   const [right,along]=project(x+slot*2*unit,y)
   const [across,bottom]=project(x,y-slot*unit)
   back.style.setProperty('--slot',slot+'px')
   back.style.transform='matrix('+[(right-left)/(2*slot),(along-top)/(2*slot),
     (across-left)/slot,(bottom-top)/slot,left,top].join(',')+')'
 }
 save.onclick=()=>{
   if(!picked)return
   const src=cardSource(picked.state)
   const editable=src.replace(/^const field = [\s\S]+?\nconst canvas = document/m,()=>SPACE_CARD_SOURCE+'\n\nconst canvas = document')
   const url=URL.createObjectURL(new Blob([editable],{type:'text/html;charset=utf-8'}))
   save.href=url
   setTimeout(()=>URL.revokeObjectURL(url),10000)
 }
 copy.onclick=async()=>{
   if(!picked||back.hidden)return
   const p=picked,run=++copyRun
   clearTimeout(resultTimer)
   delete copy.dataset.result
   let done=false
   try{
     // Repaint just the frame already on the card, without any footer.
     // Start writing on the click itself so PNG encoding keeps user activation.
     const canvas=document.createElement('canvas')
     canvas.width=p.canvas.width;canvas.height=p.canvas.height
     drawImageFrame(canvas,p.state,Math.max(0,p.last-p.stamp)*.001)
     const image=new Promise((resolve,reject)=>{
       canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('PNG 编码失败')),'image/png')
     })
     await navigator.clipboard.write([new ClipboardItem({'image/png':image})])
     done=true
   }catch{
     // Never substitute a file download when clipboard access is denied.
   }
   if(run!==copyRun)return
   copy.dataset.result=done?'done':'failed'
   notice(words[copy.dataset.result])
   resultTimer=setTimeout(()=>{delete copy.dataset.result},1500)
 }
 function support(p,limit=stack.length){
   let y=rest
   for(let i=0;i<limit;i++){
     const q=stack[i]
     if(q.target.y>=y&&overlaps(p,q))y=q.target.y+thickness
   }
   return y
 }
 function restack(){
   stack.forEach((p,i)=>{
     p.target.y=support(p,i)
     p.sheet.position.copy(p.target)
     p.sheet.updateMatrixWorld()
   })
 }
 function lift(p){
   const place=stack.indexOf(p)
   stack.splice(place,1);p.landed=false
   restack()
   return place
 }
 function land(p,place=stack.length){
   p.landed=true;p.drop=null
   p.sheet.quaternion.copy(flat(p.spin))
   shape(p,0,0)
   stack.splice(place,0,p)
   restack()
 }
 function open(p){
   if(!p?.landed||picked||grip)return false
   lift(p);picked=p
   p.full=paperMap(p.canvas);showInk(p,p.full)
   p.last=-Infinity;frameArt(p,performance.now())
   save.download='SPACE-'+(p.i+1)+'.html'
   p.lift=performance.now();p.direction=1;p.progress=0
   play('unfold',p);a.invalidate()
   return true
 }
 function close(){
   if(!picked||picked.direction<0)return
   back.hidden=true
   copyRun++;clearTimeout(resultTimer);delete copy.dataset.result
   const p=picked
   p.from=p.progress;p.lift=performance.now();p.direction=-1
   p.target.y=support(p)
   play('fold',p,.83);a.invalidate()
 }
 function contains(x,y){
   if(!picked)return false
   picked.sheet.updateWorldMatrix(true,false)
   return a.pointer(x,y).intersectObject(picked.sheet,false).length>0
 }
 function put(c,state){
   const stamp=performance.now()
   const small=document.createElement('canvas')
   small.width=480;small.height=240
   const tex=paperMap(small)
   drawCard(small,state,0)
   const geo=new T.PlaneGeometry(paperW,paperH,nx,ny)
   const mat=new T.MeshStandardMaterial({map:tex,side:T.DoubleSide,emissiveMap:tex,emissive:0xffffff,emissiveIntensity:.046,roughness:.64})
   const sheet=new T.Mesh(geo,mat),i=sheets.length
   lastStart=Math.max(lastStart+590,stamp)
   const phase=i*2.399963+.28+Math.random()*.35
   const p={i,canvas:c,state:{text:state.text,algorithm:state.algorithm,time:state.time},stamp,last:stamp,compact:tex,full:null,sheet,start:lastStart,phase,
     target:new V(mouth.x,rest,mouth.z),spin:0,landed:false,feed:0,
     shadow:shadow.stain(paperW,paperH,'SlipShadow'+i)}
   sheet.name='T_Print_'+i;sheet.userData.sheet=i;sheet.frustumCulled=false
   sheet.visible=false;sheet.position.copy(mouth);sheets.push(p);group.add(sheet)
   a.invalidate()
   return p
 }
 function at(ray){
   if(picked||grip||!stack.length)return null
   const hit=ray.intersectObjects(stack.map(p=>p.sheet),false)[0]
   if(hit)return {id:"paper",paper:sheets[hit.object.userData.sheet],d:hit.distance}
   // Tolerance is only used when no real triangle is under the pointer.
   const inverse=new T.Matrix4(),v=new V()
   for(let i=stack.length-1;i>=0;i--){
      const p=stack[i],local=ray.ray.clone().applyMatrix4(inverse.copy(p.sheet.matrixWorld).invert())
      const d=-local.origin.z/local.direction.z
      if(d>0){local.at(d,v);if(Math.abs(v.x)<.045&&Math.abs(v.y)<.026)return {id:'paper',paper:p,d:Infinity}}
   }
   return null
 }
 function shading(c){
   const soft=document.createElement('canvas');soft.width=512;soft.height=282
   const k=soft.getContext('2d')
   k.filter='blur(13px)';k.fillStyle='#201e1c';k.fillRect(34,31,444,220)
   const tex=new T.CanvasTexture(soft);tex.colorSpace=T.SRGBColorSpace
   const m=new T.MeshBasicMaterial({color:0x1e1d19,transparent:true,map:tex,opacity:0,depthWrite:false,depthTest:false})
   const s=new T.Mesh(new T.PlaneGeometry(paperW*1.175,paperH*1.34),m)
   s.position.set(.0004,-.002,-.0001);s.renderOrder=438;s.raycast=()=>{};c.add(s);s.visible=false;return s
 }
 function hand(p,now){
   const end=p.direction<0
   const duration=a.reduced?110:end?734:940
   const f=clamp((now-p.lift)/duration,0,1)
   const progress=p.progress=end?Math.max(0,p.from-f):f
   const m=p.sheet,k=ramp(progress,0,1),cradle=Math.sin(PI*progress)
   const distance=.354
   const center=new V(0,0,.5).unproject(a.camera)
   const view=a.camera.worldToLocal(center)
   const destination=a.camera.localToWorld(view.multiplyScalar(-distance/view.z))
   const [w,h]=a.size
   const width=Math.min(.849*w,1.305*h)
   // Include the camera view offset so a pinch on the desk cannot crop the lifted print.
   const scale=2*distance*width/(w*paperW*a.camera.projectionMatrix.elements[0])
   const q=a.camera.quaternion.clone()
   if(!a.reduced)q.multiply(new Q().setFromEuler(new T.Euler(.056*Math.sin(now*.0019),.041*Math.cos(now*.0016),-.048+.018*Math.cos(now*.0013),'YXZ')))
   m.position.lerpVectors(p.target,destination,k)
   m.position.y+=.078*cradle;m.position.z+=.066*cradle
   m.quaternion.copy(flat(p.spin)).slerp(q,ramp(progress,.08,.92))
   m.rotateZ(.12*cradle*Math.sin(progress*6))
   m.scale.setScalar(lerp(1,scale,k)*(1+.045*cradle*Math.sin(progress*11)))
   if(cradle>.001||!p.flat)shape(p,.005*cradle,progress*5)
   p.flat=progress===1
   m.material.depthTest=k<.24;m.renderOrder=k>=.24?440:0
   m.material.transparent=k>=.24
   p.feather??=shading(m);p.feather.visible=k>.31;p.feather.material.opacity=.22*ramp(k,.32,.89)
   m.material.emissiveIntensity=.046+.39*k
   if(!end&&progress===1){
     positionActions(m,width)
     back.hidden=false
   }else if(end&&progress===0){
     m.material.transparent=false;m.material.depthTest=true;m.renderOrder=0;m.scale.setScalar(1)
     showInk(p,p.compact);p.full.dispose();p.full=null
     p.last=-Infinity;picked=null;land(p);play('paperDrop',p,.36)
   }
 }
 // The emerging edge follows the rollers. At separation a thin sheet reaches
 // terminal speed quickly; the lateral motion is integrated from the launch.
 function release(p,now){
   const m=p.sheet,t=(now-p.start)*.001
   if(t<0)return
   if(!m.visible){m.visible=true;play('print',p)}
   const emerge=ramp(t,0,.535),exit=.5*paperH*emerge
   const baseline=mouth.z+exit+.0005
   if(t<.535){
     m.position.set(mouth.x,mouth.y,baseline);m.quaternion.copy(down)
     shape(p,0,0,emerge,5.45)
     return
   }
   const elapsed=t-.535
   if(!p.free){
     p.free=true
     p.speed=.241+.035*Math.cos(p.phase*1.27)
     const gust=Math.sqrt(.15+.85*Math.random())
     // Let the slip drift towards the clear patch in front of the speaker.
     // The far edge must stay reachable even at the bottom of a wide view.
     const vx=-.211+.071*gust*Math.cos(p.phase)
     const vz=.100+.033*gust*Math.sin(p.phase)
     const range=travel((mouth.y-rest)/p.speed+.065)
     p.target.x=mouth.x+vx*range
     p.target.z=Math.max(body.max.z+radius+.0015,baseline+vz*range)
     p.spin=.64*Math.sin(p.phase*1.31)
     play('tear',p,.9)
   }
   if(!p.flutter&&elapsed>.16){p.flutter=true;play('flutter',p,.68)}
   p.target.y=support(p)
   const duration=(mouth.y-p.target.y)/p.speed+.065
   const f=clamp(elapsed/duration,0,1),taper=Math.sin(PI*f)
   const lateral=Math.sin(f*PI*2.6+p.phase)*taper
   const descent=p.speed*(elapsed-.065*(1-Math.exp(-elapsed/.065)))
   const height=Math.max(0,mouth.y-p.target.y-descent)
   const angle=.6*lateral
   const contact=ramp(height,0,.034)
   const drift=travel(f*duration)/travel(duration)
   m.position.set(lerp(mouth.x,p.target.x,drift)+.042*lateral,
     p.target.y+height+.006*lateral*contact,
     lerp(baseline,p.target.z,drift)+.042*taper)
   m.rotation.set(-PI/2+angle,p.spin*ramp(f,0,1)+.37*lateral,.28*Math.cos(f*9+p.phase)*taper,'YXZ')
   shape(p,.005*taper,elapsed*9.2+.52*p.phase,1,5.45*(1-ramp(elapsed,0,.36)))
   if(f>=1){
     const age=elapsed-duration
     if(!p.contact){p.contact=true;play('paperDrop',p,.63)}
     m.position.y+=.0023*Math.abs(Math.sin(26*age))*Math.exp(-14*age)
     if(age>.21)land(p)
   }
 }
 // Accumulate the signed turn of the pointer's tangent, independently of
 // the frame rate and of how far from the centre the sheet was picked up.
 function traceTurn(g,x,y,now){
   const trail=g.trail,last=trail.at(-1)
   if(now-last.time>270)trail.length=0
   else if(Math.hypot(x-last.x,y-last.y)<4)return
   trail.push({x,y,time:now})
   while(trail[0].time<now-3600)trail.shift()
   g.rotor=null
   // Take the tangent over a short chord: single-pixel pointer noise
   // on a high-polling mouse otherwise counts as many small reversals.
   let total=0,absolute=0,length=0
   let c=trail.at(-1),b=null
   for(let i=trail.length-2;i>=0;i--){
     const a=trail[i],ref=b||c
     if(ref.time-a.time<76&&Math.hypot(a.x-ref.x,a.y-ref.y)<28)continue
     if(!b){b=a;continue}
     const dx=b.x-a.x,dy=b.y-a.y,ex=c.x-b.x,ey=c.y-b.y
     c=b;b=a
     const arc=Math.atan2(dx*ey-dy*ex,dx*ex+dy*ey)
     if(Math.abs(arc)>2.45)break
     total+=arc;absolute+=Math.abs(arc);length+=Math.hypot(ex,ey)
     const angle=Math.abs(total),seconds=(now-a.time)*.001
     if(seconds<.36||angle<1.4*PI||angle<absolute*.74||length<74)continue
     if(Math.hypot(x-a.x,y-a.y)>.46*length)continue
     // Screen Y points down, while a positive desk yaw turns to the left.
     g.rotor={time:now,rate:clamp(-total/seconds,-16,16),
       charged:seconds>=.62&&angle>=2.3*PI&&length>=108}
     if(g.rotor.charged)break
   }
 }
 function grab(p,x,y){
   if(!p?.landed||picked||grip)return false
   const ray=a.pointer(x,y)
   const point=ray.intersectObject(p.sheet,false)[0]?.point||p.sheet.position.clone()
   const local=p.sheet.worldToLocal(point.clone())
   local.z=0
   const now=performance.now()
   grip={p,x,y,local,place:lift(p),start:now,last:now,
     depth:point.clone().sub(a.camera.position).dot(a.camera.getWorldDirection(new V())),
     trail:[{x,y,time:now}],startSpin:p.spin,omega:0,tilt:0,bend:0,speed:new V(),flutter:now}
   grip.previous=anchor(grip)
   play('paperLift',p,.83);a.invalidate()
   return true
 }
 function drag(x,y){
   if(!grip)return
   if(!a.reduced)traceTurn(grip,x,y,performance.now())
   grip.x=x;grip.y=y;a.invalidate()
 }
 function anchor(g){
   const ray=a.pointer(g.x,g.y).ray
   const normal=a.camera.getWorldDirection(new V())
   const front=g.depth/ray.direction.dot(normal)
   const ground=ray.direction.y<0?(rest-ray.origin.y)/ray.direction.y:Infinity
   const block=ray.intersectBox(body,new V())
   const hit=block?ray.origin.distanceTo(block):Infinity
   const clear=ground-.034/Math.max(.05,-ray.direction.y)
   const depth=Math.min(clear,front+.036,hit-.043)
   return ray.at(Math.max(.015,depth),new V())
 }
 // The offset from the centre to the pin is the lever arm in desk space.
 // Pulling opposite corners produces opposite turns. A centred grip can
 // still steer a little, without the sheet continually seeking a home angle.
 function swivel(g,v){
   const {x,y}=g.local,c=Math.cos(g.p.spin),s=Math.sin(g.p.spin)
   const rx=c*x-s*y,rz=-s*x-c*y
   const d=x*x+y*y
   const angular=(rz*v.x-rx*v.z)/(inertia+d)
   return angular+Math.exp(-d/inertia)*(v.z*2.4-v.x*3.2)
 }
 function hold(g,now){
   const {p,local}=g,m=p.sheet
   const t=Math.max(0,(now-g.start)*.001),dt=clamp((now-g.last)*.001,.001,.09)
   g.last=now
   const lift=a.reduced?1:ramp(t,0,.21)
   const goal=anchor(g)
   const velocity=goal.clone().sub(g.previous).multiplyScalar(1/dt).clampLength(0,1.5)
   g.previous.copy(goal)
   g.speed.lerp(velocity,1-Math.exp(-12*dt))
   const speed=g.speed.length(),wave=a.reduced?0:Math.sin(t*5.8+p.phase)
   g.tilt=damp(g.tilt,clamp(-g.speed.x*.48+.09*wave,-.55,.55),12,dt)
   g.bend=damp(g.bend,.003+.003*speed+.0013*wave,15,dt)
   const turn=g.rotor&&now-g.rotor.time<160?g.rotor.rate:clamp(swivel(g,velocity),-12,12)
   const response=1-Math.exp(-16*dt)
   p.spin+=turn*dt+(g.omega-turn)*response/16
   g.omega+=response*(turn-g.omega)
   const q=flat(p.spin)
   q.multiply(new Q().setFromEuler(new T.Euler(
     lift*(.35+.14*wave+.33*local.y/paperH),lift*g.tilt*.6,0)))
   m.quaternion.copy(q)
   const phase=t*4.1+p.phase
   shape(p,lift*g.bend,phase)
   const u=local.x/paperW,v=.5-local.y/paperH
   const anchorPoint=local.clone()
   anchorPoint.z=lift*g.bend*flexAt(u,v,phase)+.00010*Math.sin(PI*v)
   m.position.lerpVectors(p.target,goal.sub(anchorPoint.applyQuaternion(q)),lift)
   if(speed>.28&&now-g.flutter>480){play('flutter',p,Math.min(.85,.27+speed*.38));g.flutter=now}
 }
 function drop(cancel=false,flight){
   if(!grip)return false
   const g=grip,p=g.p,m=p.sheet
   const now=performance.now(),phase=(g.last-g.start)*.0041+p.phase
   if(cancel)p.spin=g.startSpin
   else{
     // Never reproject the cursor onto the desk at release.
     p.target.set(m.position.x,rest,m.position.z)
     if(body.containsPoint(p.target))p.target.z=body.max.z+.003
   }
   if(!cancel&&!a.reduced&&g.rotor?.charged&&now-g.rotor.time<240){
     const rate=g.rotor.rate
     const duration=clamp(1.55+Math.abs(rate)*.041+3.2*(m.position.y-rest),1.85,3.6)
     const omega=Math.sign(rate)*clamp(Math.abs(rate)*1.28,9,17)
     p.drop={start:now,rotor:true,duration,omega,spin:p.spin,phase,amount:g.bend,
       from:m.position.clone(),releaseTilt:flat(p.spin).invert().multiply(m.quaternion)}
     play('flutter',p,.68)
   }else if(!cancel&&flight&&flight.velocity.lengthSq()>0){
     const velocity=flight.velocity.clone()
     const omega=clamp(g.omega*.55+swivel(g,velocity)*.68,-20,20)
     const releaseTilt=flat(p.spin).invert().multiply(m.quaternion)
     p.drop={start:now,last:now,flight,velocity,omega,releaseTilt,phase,amount:g.bend,grounded:false}
   }else{
     p.target.y=support(p)
     const h=Math.max(0,m.position.y-p.target.y)
     p.drop={start:now,duration:a.reduced?.09:clamp(.17+h/.43,.22,.66),from:m.position.clone(),
       rotation:m.quaternion.clone(),amount:g.bend,phase,place:cancel?g.place:undefined}
   }
   grip=null;a.invalidate()
   return true
 }
 function deflect(pos,v){
   if(!body.containsPoint(pos))return
   // Short substeps make the closest side the contact face.
   const left=pos.x-body.min.x,right=body.max.x-pos.x
   const rear=pos.z-body.min.z,front=body.max.z-pos.z
   const side=Math.min(left,right,rear,front)
   const axis=side===left||side===right?'x':'z'
   const sign=side===left||side===rear?-1:1
   pos[axis]+=sign*(side+.0001)
   if(sign*v[axis]<0)v[axis]*=-.32
 }
 function fly(p,now){
   const d=p.drop,m=p.sheet,pos=m.position,v=d.velocity
   let remaining=Math.max(0,(now-d.last)*.001)
   d.last=now
   while(remaining>0){
     const dt=Math.min(1/120,remaining)
     remaining-=dt
     const drag=Math.exp(-(d.grounded?8.6:2.35)*dt)
     v.x*=drag;v.z*=drag
     if(!d.grounded){
       const resistance=v.y>0?3.1:14
       v.y=(v.y+9.81/resistance)*Math.exp(-resistance*dt)-9.81/resistance
     }
     pos.addScaledVector(v,dt)
     p.spin+=d.omega*dt
     d.omega*=Math.exp(-(d.grounded?8:2.7)*dt)
     const vx=v.x,vz=v.z
     d.flight.contain(pos,v,radius,d.grounded)
     deflect(pos,v)
     // An edge impulse turns the contacting corner away from the wall.
     const kick=(vx-v.x)*Math.sin(p.spin)+(vz-v.z)*Math.cos(p.spin)
     d.omega=clamp(d.omega+kick*3.2,-20,20)
     p.target.copy(pos)
     p.target.y=support(p)
     if(d.grounded||pos.y<=p.target.y){
       if(!d.grounded){
         play('paperDrop',p,clamp(.36+Math.abs(v.y)*.39,.4,1))
         d.grounded=true
       }
       pos.y=p.target.y;v.y=0
       if(v.lengthSq()<.012**2&&Math.abs(d.omega)<.09){
         land(p);return
       }
     }
   }
   const t=Math.max(0,(now-d.start)*.001)
   const air=ramp(pos.y-p.target.y,0,.031)
   const flutter=Math.sin(t*13+d.phase)*air*(1-Math.exp(-10*t))
   m.quaternion.copy(flat(p.spin)).multiply(new Q().slerp(d.releaseTilt,air*Math.exp(-5*t)))
   m.rotateX(.22*flutter);m.rotateY(air*.12*Math.sin(10*t))
   shape(p,air*(d.amount+.0017*flutter),d.phase+8*t)
 }
 // Spin about the sheet's centre, never about the mouse or the last throw
 // vector. Integrate omega * (1-f²)² so the final angle settles without a snap.
 function spinDown(p,now){
   const d=p.drop,m=p.sheet
   const seconds=Math.max(0,(now-d.start)*.001),f=Math.min(1,seconds/d.duration)
   const angle=d.omega*d.duration*f*(1-f*f*(2/3-f*f/5))
   p.spin=d.spin+angle
   p.target.y=support(p)
   const fall=f*(.35+.65*f)
   m.position.lerpVectors(d.from,p.target,fall)
   if(f===1){land(p);play('paperDrop',p,.4);return}
   const air=ramp(m.position.y-p.target.y,0,.019)
   const level=ramp(seconds,0,.26),wobble=air*level*(1-f)
   m.quaternion.copy(flat(p.spin)).multiply(new Q().slerp(d.releaseTilt,1-level))
   m.rotateX(.16*wobble*Math.cos(.58*angle))
   m.rotateY(.11*wobble*Math.sin(.58*angle))
   shape(p,d.amount*(1-level)+.0028*wobble,d.phase+angle*.66)
 }
 function settle(p,now){
   const d=p.drop,m=p.sheet
   const f=clamp((now-d.start)*.001/d.duration,0,1)
   p.target.y=support(p)
   const k=ramp(f,0,1)
   m.position.lerpVectors(d.from,p.target,k)
   m.position.y=lerp(d.from.y,p.target.y,f*f*(2-f))
   m.quaternion.copy(d.rotation).slerp(flat(p.spin),k)
   shape(p,d.amount*(1-k),d.phase+f*2)
   if(f===1){land(p,d.place);play('paperDrop',p,.57)}
 }
 function frame(now){
   let busy=false
   for(const p of sheets){
     if(p===picked){hand(p,now);busy=true}
     else if(p===grip?.p){hold(grip,now);busy=true}
     else if(p.drop){
       if(p.drop.rotor)spinDown(p,now)
       else if(p.drop.flight)fly(p,now)
       else settle(p,now)
       busy=true
     }
     else if(!p.landed){release(p,now);busy=true}
     if(!p.sheet.visible)continue
     if(frameArt(p,now))busy=true
   }
   return busy
 }
 function shadows(){
   for(const p of sheets)if(p.sheet.visible)
     p.shadow(p.sheet.position,p.spin,Math.max(0,p.sheet.position.y-rest),a.settings.active.shadow*.39)
 }
 return {frame,shadows,put,at,open,grab,drag,drop,close,contains,sheets,
   get grabbed(){return grip?.p??null},get picked(){return picked}}
}
