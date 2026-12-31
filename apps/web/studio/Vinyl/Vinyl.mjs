import {finishVinyl} from './Source/finish.mjs'
// Call bindVinyl(root, Interface.json). Motion progress is normalized. Pass absolute
// seconds to tick/levels; tick returns true when a frame needs painting.
// For dragging use hold(i,u) then seat(i,releasePosition,u); reverse hold to cancel.
const clamp=x=>Math.min(1,Math.max(0,x))
const step=(t,a,b)=>{const u=clamp((t-a)/(b-a));return u*u*u*(10-15*u+6*u*u)}
const rad=Math.PI/180
const mix=(a,b,k)=>a.map((x,i)=>x+(b[i]-x)*k)
const put=(obj,p)=>obj.position.fromArray(p)
const curve=(a,b,c,d,t)=>{
  const u=1-t
  return a.map((x,i)=>u*u*u*x+3*u*u*t*b[i]+3*u*t*t*c[i]+t*t*t*d[i])
}
const seconds=()=>performance.now()*.001

// Sort by actual optical depth, including the displaced sleeve and its hinged leaf.
// Use one shared translucent pass so nearer labels remain depth-tested against it.
function glassStack(scene,slots,api,node){
  const stack=[]
  function add(mesh,rank){
    mesh.material.depthWrite=false
    mesh.geometry.computeBoundingBox()
    const local=mesh.geometry.boundingBox.getCenter(mesh.position.clone())
    stack.push({mesh,local,rank,z:0})
  }
  for(const s of slots){
    s.box.traverse(obj=>{if(obj.isMesh&&obj.material.transparent)add(obj,0)})
    s.disc.traverse(obj=>{if(obj.isMesh&&obj.material.transparent)add(obj,obj.name.startsWith('VD_Press')?1:2)})
  }
  for(const key of api.transparent.door)add(node(key),3)
  const p=scene.position.clone()
  return camera=>{
    // Without a camera the initial look is from +X, +Z.
    camera?.updateWorldMatrix(true,false)
    for(const v of stack){
      v.mesh.updateWorldMatrix(true,false)
      p.copy(v.local).applyMatrix4(v.mesh.matrixWorld)
      v.z=camera?p.applyMatrix4(camera.matrixWorldInverse).z:p.x*.6+p.z
    }
    stack.sort((a,b)=>a.z-b.z||a.rank-b.rank)
    for(let i=0;i<stack.length;i++)stack[i].mesh.renderOrder=1+i/stack.length
  }
}
// The upright cases slide toward the viewer, over the neighbouring labels.
// Pick the stationary shelf envelope once, partition it at the midpoint of
// each pitch. Only accept a protruding edge when outside the whole envelope.
function rackPicker(scene,slots,api) {
  const first=slots[0].sleeveCenter,last=slots.at(-1).sleeveCenter
  const pitch=(last[0]-first[0])/(slots.length-1)
  const half=api.sleeveSize.map(x=>x*.5)
  const near=first.map((x,i)=>x-half[i]),far=last.map((x,i)=>x+half[i])
  const ro=scene.position.clone(),rd=ro.clone()
  function enter(lo,hi){
    let start=0,end=Infinity
    for(let j=0;j<3;j++){
      const d=rd.getComponent(j),x=ro.getComponent(j)
      if(!d){if(x<lo[j]||x>hi[j])return Infinity;continue}
      const a=(lo[j]-x)/d,b=(hi[j]-x)/d
      start=Math.max(start,Math.min(a,b))
      end=Math.min(end,Math.max(a,b))
      if(start>end)return Infinity
    }
    return start
  }
  const lo=[0,0,0],hi=[0,0,0]
  return ray=>{
    // Keep distance in ray units so the other mechanisms can occlude a slot.
    scene.worldToLocal(ro.copy(ray.origin))
    scene.worldToLocal(rd.copy(ray.origin).add(ray.direction)).sub(ro)
    const d=enter(near,far)
    if(Number.isFinite(d)){
      const x=ro.x+rd.x*d
      const index=Math.max(0,Math.min(slots.length-1,Math.round((x-first[0])/pitch)))
      return {index,d}
    }
    let edge=null
    for(const [index,s] of slots.entries()){
      const center=s.box.position
      if(center.z<=s.sleeveCenter[2] || center.y>far[1])continue
      for(let j=0;j<3;j++){
        lo[j]=center.getComponent(j)-half[j]
        hi[j]=center.getComponent(j)+half[j]
      }
      const distance=enter(lo,hi)
      if(Number.isFinite(distance)&&(!edge||distance<edge.d))edge={index,d:distance}
    }
    return edge
  }
}
export function bindVinyl(scene,api) {
  const applyDye=finishVinyl(scene)
  const node=name=>{
    const obj=scene.getObjectByName(name)
    if(!obj)throw Error('缺少彩胶模型节点 '+name)
    return obj
  }
  const slots=api.discs.map(s=>({...s,disc:node(s.node),box:node(s.sleeve),cover:node(s.lid)}))
  const lid=node(api.door.node),arm=node(api.arm.node),rotor=node(api.spindle.node)
  const hitRack=rackPicker(scene,slots,api)
  const pitch=slots[1].sleeveCenter[0]-slots[0].sleeveCenter[0]
  const cameraAt=scene.position.clone()
  function highlight(i,value,camera){
    const s=slots[i],k=s.hoverAmount=clamp(value)
    const [x,y,z]=s.sleeveCenter
    // On an oblique view a long straight pull masks several printed spines.
    // Bound its intersection with the original fascia plane to 38% of a slot.
    const forward=.034,allowance=pitch*.38
    let reach=forward
    if(k>0){
      camera.getWorldPosition(cameraAt)
      scene.worldToLocal(cameraAt)
      const depth=Math.abs(cameraAt.z-z-api.sleeveSize[2]*.5)
      const lateral=Math.abs(cameraAt.x-x)
      const limit=depth*allowance/(lateral+allowance)
      reach=forward*limit/Math.hypot(forward,limit)
    }
    const up=k*(.0175-.005*reach/forward)+.0038*Math.sin(Math.PI*k)+(s.nudge||0)
    s.box.position.set(x,y+up,z+reach*k)
    if(!s.caseOnly)s.disc.position.set(s.center[0],s.center[1]+up,s.center[2]+reach*k)
  }
  function pick(index){
    const s=slots[index]
    // Keep this grip through the entire ejection of a previously mounted record.
    s.hoverAmount=0
    s.pickup=s.box.position.toArray().map((x,i)=>x-s.sleeveCenter[i])
  }
  const keys=api.keys.map(k=>{
    const cap=node(k.node+'_Cap').material
    return {...k,button:node(k.node),cap,base:cap.color.clone(),x:0,v:0,hovered:false,
            held:false,direct:false,skip:false,until:-Infinity,press:0}
  })
  const gears=api.gears.map(g=>({...g,object:node(g.node)}))
  const channels=api.meters.map(m=>({...m,strip:m.levels.map(node),count:0,peakAt:0,holdUntil:0,painted:-1}))
  // The OLEDs sit in front of the lens. Exclude them from the refraction prepass
  // to prevent the transparent front from reflecting a second copy of both bars.
  for(const ch of channels){
    const panel=node(ch.screen)
    panel.material=panel.material.clone()
    panel.material.color.setHex(0x000000)
    panel.material.transparent=true;panel.material.opacity=1
    panel.renderOrder=6
    for(const obj of ch.strip)obj.renderOrder=7
  }
  const white=channels[0].strip[0].material.clone()
  white.transparent=true;white.opacity=1
  const accent=parseInt(api.accent.slice(1),16)
  const orange=white.clone()
  orange.name='VP_Peak'
  orange.color.setHex(accent)
  if(orange.emissive){orange.color.setHex(0);orange.emissive.setHex(accent);orange.emissiveIntensity=1}
  orange.toneMapped=false
  const returning=orange.clone()
  returning.name=orange.name
  const open=api.door.openDegrees*rad
  // Only an empty-bay gesture changes this baseline. Automated motion never
  // feeds its interpolated angle back into the next frame's starting angle.
  let emptyAngle=0
  function door(t){
    if(t!==undefined){
      emptyAngle=clamp(t)
      lid.rotation.y=open*emptyAngle
    }
    return lid.rotation.y/open
  }
  const center=api.spindle.center,outside=api.disc.flipCenter
  const sort=glassStack(scene,slots,api,node)
  function sortGlass(camera,settings){
    if(settings){
      applyDye(settings)
      if(settings.pointHeat!=null){
        const light=.12+settings.pointHeat*1.14
        if(orange.emissive)orange.emissiveIntensity=light
        else orange.color.setHex(accent).multiplyScalar(light)
      }
      for(const ch of channels){
        if(settings.hold!=null)ch.hold=settings.hold
        if(settings.fall>0)ch.fall=ch.strip.length/settings.fall
      }
    }
    if(camera)for(let i=0;i<slots.length;i++){
      const k=slots[i].hoverAmount
      if(k)highlight(i,k,camera)
    }
    sort(camera)
  }
  sortGlass()
  let previous=null,volumeEnd=-Infinity,gain=0,volumeDirty=false
  function volume(level,now=seconds()){
    gain=clamp(level)
    volumeEnd=now+api.volume.hold
    // A wheel event can arrive between frames, even when no audio is playing.
    volumeDirty=meters(now)||volumeDirty
    return volumeDirty
  }
  function meters(now){
    let repaint=false
    const live=now>=volumeEnd+api.volume.returnTime?1:step(now,volumeEnd,volumeEnd+api.volume.returnTime)
    const blending=live>0&&live<1
    if(blending){
      // The shared peak changes colour smoothly as the live channels diverge.
      returning.color.lerpColors(white.color,orange.color,live)
      if(returning.emissive){
        returning.emissive.lerpColors(white.emissive,orange.emissive,live)
        returning.emissiveIntensity=white.emissiveIntensity+(orange.emissiveIntensity-white.emissiveIntensity)*live
      }
    }
    for(const ch of channels){
      const activePeak=Math.max(ch.count,Math.ceil(ch.peakAt-Math.max(0,now-ch.holdUntil)*ch.fall))
      const start=Math.round(ch.strip.length*gain)
      const count=Math.round(start+(ch.count-start)*live)
      const peak=live===0||!activePeak?0:Math.max(count,Math.round(start+(activePeak-start)*live))
      const state=peak*100+count+(blending?10000:0)
      if(state===ch.painted){if(blending&&peak)repaint=true;continue}
      ch.painted=state
      repaint=true
      for(let j=0;j<ch.strip.length;j++){
        const atPeak=j===peak-1,seg=ch.strip[j]
        seg.visible=j<count||atPeak
        seg.material=atPeak?(blending?returning:orange):white
      }
    }
    return repaint
  }
  function levels(left,right,now=seconds()){
    channels.forEach((ch,i)=>{
      const n=Math.round(ch.strip.length*clamp(i?right:left))
      const old=ch.peakAt-Math.max(0,now-ch.holdUntil)*ch.fall
      if(n>=old){ch.peakAt=n;ch.holdUntil=now+ch.hold}
      ch.count=n
    })
    return meters(now)
  }
  // The hover spring retains velocity when the pointer changes direction.
  function hover(key){
    for(const k of keys)k.hovered=key===k.node||key===k.action||key===k.button
  }
  function pressKey(id,down,now=seconds()){
    const k=keys.find(item=>item.node===id||item.action===id)
    if(!k||k.held===down)return
    k.held=down
    if(down){
      k.direct=true
      k.until=now+.062
      k.v=Math.max(0,k.v)
      k.x=Math.max(.54,k.x)
    }
    updateKey(k)
  }
  function updateKey(k){
    const depth=Math.max(-.12,Math.min(1,k.press+k.x*(1-k.press)))
    const displacement=k.travel*depth
    k.cap.color.copy(k.base).multiplyScalar(1-.26*depth)
    k.button.position.set(k.center[0]-displacement,k.center[1],k.center[2])
  }
  function tick(now=seconds()){
    let changed=meters(now)||volumeDirty
    volumeDirty=false
    const dt=previous===null?1/60:Math.max(0,now-previous)
    previous=now
    for(const k of keys){
      const target=(k.held||now<k.until) ? 1 : k.hovered ? .38 : 0
      if(target===k.x&&k.v===0)continue
      const a=k.x-target,b=(k.v+23*a)/37
      const c=Math.cos(37*dt),s=Math.sin(37*dt),decay=Math.exp(-23*dt)
      const x=decay*(a*c+b*s)
      k.x=target+x;k.v=37*decay*(b*c-a*s)-23*x
      if(Math.abs(x)<.0003&&Math.abs(k.v)<.006){k.x=target;k.v=0}
      updateKey(k);changed=true
    }
    // The outer controller can brake the spindle directly.
    for(const g of gears)g.object.rotation[g.axis[0]?'x':'z']=rotor.rotation.x*g.ratio
    return changed
  }
  function press(action,t){
    for(const k of keys){
      // Physical presses are already visible on pointerdown. The queued motion
      // should only animate a virtual press for other triggers, e.g. keyboard.
      if(t===0){
        k.skip=k.direct&&k.action===action
        k.direct=false
      }
      k.press=!k.skip&&action===k.action?step(t,0,.042)-step(t,.042,.12)-.09*(step(t,.085,.121)-step(t,.121,.17)):0
      updateKey(k)
    }
  }
  function spin(angle){
    rotor.rotation.x=angle
    for(const g of gears)g.object.rotation[g.axis[0]?'x':'z']=angle*g.ratio
  }
  function transit(index,t,side){
    const s=slots[index],[lift,above,entry,hub]=s.path
    s.hoverAmount=0
    const liftK=step(t,0,.16)-step(t,.48,.64)
    const lidK=step(t,.16,.255)-step(t,.375,.48)
    const casePoint=s.sleeveCenter.map((x,i)=>x+liftK*s.caseLift[i])
    // The spine floats toward the viewer just as it clears the rack.
    if(t>=.16)s.pickup=null
    const offset=s.pickup
    const pull=offset?offset[2]:0
    if(offset)casePoint[1]+=offset[1]*(1-liftK)
    casePoint[2]+=pull*(1-step(liftK,.18,1))+.016*(1-clamp(pull/.044))*Math.sin(Math.PI*liftK)**2
    put(s.box,casePoint)
    s.cover.rotation.y=lidK*s.lidOpenDegrees*rad
    let p
    if(t<=.16)p=[s.center[0],casePoint[1],casePoint[2]]
    else if(t<.47){
      const k=step(t,.255,.47)
      p=mix(lift,above,k)
      // First leave the saddle axially, then sweep above and in front of the rail.
      const bow=Math.sin(Math.PI*clamp((k-.04)/.96))**2
      p[1]+=.042*bow;p[2]+=.058*bow
    }else if(t<.70){
      p=curve(above,[.557,.546,.082],[.544,.179,.052],entry,step(t,.47,.70))
    }else p=mix(entry,hub,step(t,.775,.885))
    put(s.disc,p)
    s.disc.rotation.set(0,side==='B'?Math.PI*step(t,.70,.775):0,0,'YXZ')
    const opening=emptyAngle+(1-emptyAngle)*step(t,.44,.67)
    lid.rotation.y=open*opening*(1-step(t,.885,1))
    if(t===1)emptyAngle=0
    arm.rotation.x=0;spin(0)
  }
  function mount(i,t,side='A'){press('',0);transit(i,clamp(t),side)}
  function eject(i,t,side='A'){emptyAngle=0;press('eject',t);transit(i,1-clamp(t),side)}
  function hold(i,t){
    mount(i,Math.min(.47,t*.74))
    if(t>.47/.74)put(slots[i].disc,curve(slots[i].path[1],[.498,.631,-.015],[.441,.565,.175],[.378,.466,.175],step(t,.47/.74,1)))
  }
  function seat(i,start,t){
    mount(i,.47+.53*t)
    if(t<.55)put(slots[i].disc,curve(start,[.484,start[1],.175],[.522,.16,.137],outside,step(t,0,.55)))
    else put(slots[i].disc,mix(outside,center,step(t,.60,.78)))
  }
  function flip(i,t,side='A'){
    const s=slots[i]
    press('flip',t);arm.rotation.x=0;spin(0)
    emptyAngle=0
    lid.rotation.y=open*(step(t,0,.23)-step(t,.77,1))
    put(s.disc,mix(center,outside,step(t,.23,.37)-step(t,.63,.77)))
    const f=step(t,.37,.63)
    s.disc.rotation.set(0,Math.PI*(side==='B'?1-f:f),0,'YXZ')
  }
  function read(i,angle,progress){
    const s=slots[i],back=Math.cos(s.disc.rotation.y)<0
    arm.rotation.x=rad*(api.arm.outerDegrees+(api.arm.innerDegrees-api.arm.outerDegrees)*clamp(progress))
    spin(angle)
    s.disc.rotation.x=back?-angle:angle
  }
  return {door,volume,hitRack,highlight,pick,pressKey,mount,hold,seat,flip,eject,read,levels,hover,tick,sortGlass,slots,seconds:{door:api.door.duration,mount:2.45,flip:1.6,eject:2.35}}
}
