import {bindButton} from '../Controls/Glass/Source/button-motion.mjs'
import {finishVinyl} from './Source/finish.mjs'
import {mouldCases} from './Source/clear-case.mjs'
// Call bindVinyl(root, Interface.json). Motion progress is normalized. Pass absolute
// seconds to tick/levels; tick returns true when a frame needs painting.
// Passing a hand position to hold() draws the record directly to the finger.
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
// Keep stable slots across the rack, except where a raised spine is actually
// under the pointer. Its clear side can project across several neighbours.
function rackPicker(scene,slots,api) {
  const first=slots[0].sleeveCenter,last=slots.at(-1).sleeveCenter
  const pitch=(last[0]-first[0])/(slots.length-1)
  const half=api.sleeveSize.map(x=>x*.5)
  const near=first.map((x,i)=>x-half[i]),far=last.map((x,i)=>x+half[i])
  const ro=scene.position.clone(),rd=ro.clone()
  function enter(lo,hi,pad=0){
    let start=0,end=Infinity
    for(let j=0;j<3;j++){
      const d=rd.getComponent(j),x=ro.getComponent(j)
      if(!d){if(x<lo[j]-pad||x>hi[j]+pad)return Infinity;continue}
      const a=(lo[j]-pad-x)/d,b=(hi[j]+pad-x)/d
      start=Math.max(start,Math.min(a,b))
      end=Math.min(end,Math.max(a,b))
      if(start>end)return Infinity
    }
    return start
  }
  const lo=[0,0,0],hi=[0,0,0]
  return (ray,pad=0)=>{
    // Keep distance in ray units so the other mechanisms can occlude a slot.
    scene.worldToLocal(ro.copy(ray.origin))
    scene.worldToLocal(rd.copy(ray.origin).add(ray.direction)).sub(ro)
    const d=enter(near,far,pad),inside=Number.isFinite(d)
    let edge=null
    for(const [index,s] of slots.entries()){
      if(pad&&!s.receiving)continue
      const center=s.box.position
      if(center.z<=s.sleeveCenter[2] || center.y>far[1])continue
      for(let j=0;j<3;j++){
        lo[j]=center.getComponent(j)-half[j]
        hi[j]=center.getComponent(j)+half[j]
      }
      // Inside the rack, intersect only the forward face. Outside it the
      // entire exposed case can still be grabbed from above or the side.
      if(inside)lo[2]=hi[2]
      const distance=enter(lo,hi,pad)
      if(distance<d&&(!edge||distance<edge.d))edge={index,d:distance}
    }
    if(edge||!inside)return edge
    const x=ro.x+rd.x*d
    const index=Math.max(0,Math.min(slots.length-1,Math.round((x-first[0])/pitch)))
    return {index,d}
  }
}
export function bindVinyl(scene,api,touch=false) {
  const applyDye=finishVinyl(scene)
  const node=name=>{
    const obj=scene.getObjectByName(name)
    if(!obj)throw Error('缺少彩胶模型节点 '+name)
    return obj
  }
  const slots=api.discs.map(s=>({...s,disc:node(s.node),box:node(s.sleeve),cover:node(s.lid)}))
  const applyClarity=mouldCases(slots,touch)
  const lid=node(api.door.node),arm=node(api.arm.node),rotor=node(api.spindle.node)
  const hitRack=rackPicker(scene,slots,api)
  const pitch=slots[1].sleeveCenter[0]-slots[0].sleeveCenter[0]
  const cameraAt=scene.position.clone()
  function highlight(i,value,camera,receiving=false){
    const s=slots[i],k=s.hoverAmount=value
    if(receiving)s.receiving=true
    if(s.receiving){
      // The hinge is at the back. Slide past the adjacent spines before
      // cracking the cover. Reverse the same path when the finger leaves.
      const pull=Math.min(1,k/.78)
      s.box.position.set(s.sleeveCenter[0],s.sleeveCenter[1]+.026*k,s.sleeveCenter[2]+.114*pull)
      s.cover.rotation.y=12*rad*step(k,.62,.89)
      if(!k)s.receiving=false
      return
    }
    const [x,y,z]=s.sleeveCenter
    // On an oblique view a long straight pull masks several printed spines.
    // Bound its intersection with the original fascia plane to 38% of a slot.
    const forward=.034,allowance=pitch*.38/Math.max(1,k)
    let reach=forward
    if(k>0){
      camera.getWorldPosition(cameraAt)
      scene.worldToLocal(cameraAt)
      const depth=Math.abs(cameraAt.z-z-api.sleeveSize[2]*.5)
      const lateral=Math.abs(cameraAt.x-x)
      const limit=depth*allowance/(lateral+allowance)
      reach=forward*limit/Math.hypot(forward,limit)
    }
    const up=k*(.022-.004*reach/forward)
    s.box.position.set(x,y+up,z+reach*k)
    if(!s.caseOnly)s.disc.position.set(s.center[0],s.center[1]+up,s.center[2]+reach*k)
  }
  function pick(index,returning=false){
    const s=slots[index]
    // Keep this grip through the entire ejection of a previously mounted record.
    s.hoverAmount=0
    s.pickup={up:s.box.position.y-s.sleeveCenter[1],pull:s.box.position.z-s.sleeveCenter[2],
      angle:s.cover.rotation.y,returning}
    s.receiving=false
  }
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const keys=api.keys.map(k=>{
    const button=node(k.node),color=node(k.node+'_Cap').material.color,base=color.clone()
    const contact=bindButton(button,reduced,(preload,press)=>color.copy(base).multiplyScalar(1+.12*preload-.17*press),k.travel)
    return {...k,button,contact,press:0}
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
      applyClarity(settings)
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
    for(const k of keys)k.contact.hover(key===k.node||key===k.action||key===k.button)
  }
  function pressKey(id,down,now=seconds()){
    const k=keys.find(item=>item.node===id||item.action===id)
    if(!k)return
    k.contact.depress(down,now)
  }
  function tick(now=seconds()){
    let changed=meters(now)||volumeDirty
    volumeDirty=false
    const dt=previous===null?1/60:Math.max(0,now-previous)
    previous=now
    for(const k of keys)if(k.contact.tick(now,dt,k.press))changed=true
    // The outer controller can brake the spindle directly.
    for(const g of gears)g.object.rotation[g.axis[0]?'x':'z']=rotor.rotation.x*g.ratio
    return changed
  }
  function press(action,t,pressedKey){
    for(const k of keys){
      // Direct input already moved the key. The transport can sample zero
      // more than once while the spindle stops, so keep each sample stateless.
      k.press=k.node!==pressedKey&&action===k.action?step(t,0,.042)-step(t,.042,.12)-.09*(step(t,.085,.121)-step(t,.121,.17)):0
    }
  }
  function spin(angle){
    rotor.rotation.x=angle
    for(const g of gears)g.object.rotation[g.axis[0]?'x':'z']=angle*g.ratio
  }
  function moveCase(s,liftK,lidK){
    s.hoverAmount=0
    const casePoint=s.sleeveCenter.map((x,i)=>x+liftK*s.caseLift[i])
    // Start at the exact hover pose, then clear the adjacent sleeves in
    // front of the rack before opening. Keep the original camera framing.
    if(s.pickup){
      casePoint[1]+=s.pickup.up*(1-liftK)
      casePoint[2]+=s.pickup.pull*(1-liftK)
    }
    const ajar=s.pickup?.angle??0
    put(s.box,casePoint)
    s.cover.rotation.y=ajar+(s.lidOpenDegrees*rad-ajar)*lidK
    return casePoint
  }
  function transit(index,t,side,caseTime=t){
    const s=slots[index],[lift,above,entry,hub]=s.path
    if(t>=.16)s.pickup=null
    const casePoint=moveCase(s,step(caseTime,0,.16)-step(caseTime,.48,.64),step(caseTime,.16,.255)-step(caseTime,.375,.48))
    let p
    if(t<=.16)p=[s.center[0],casePoint[1],casePoint[2]]
    else if(t<.47){
      const k=step(t,.255,.47)
      p=mix(lift,above,k)
      // First leave the saddle axially, then sweep above and in front of the rail.
      const bow=Math.sin(Math.PI*clamp((k-.04)/.96))**2
      p[1]+=.019*bow;p[2]+=.042*bow
    }else if(t<.70){
      p=curve(above,[.557,.436,.084],[.544,.179,.052],entry,step(t,.47,.70))
    }else p=mix(entry,hub,step(t,.775,.885))
    put(s.disc,p)
    s.disc.rotation.set(0,side==='B'?Math.PI*step(t,.70,.775):0,0,'YXZ')
    const opening=emptyAngle+(1-emptyAngle)*step(t,.44,.67)
    lid.rotation.y=open*opening*(1-step(t,.885,1))
    if(t===1)emptyAngle=0
    arm.rotation.x=0;spin(0)
  }
  function mount(i,t,side='A'){press('',0);transit(i,clamp(t),side)}
  function eject(i,t,side='A',pressedKey,exchangeAngle){
    emptyAngle=0
    press('eject',t,pressedKey)
    transit(i,1-clamp(t),side)
    if(exchangeAngle!=null)door(exchangeAngle+(1-exchangeAngle)*step(t,0,.115))
  }
  function hold(i,t,end){
    if(!end){
      // Once the disc has cleared the lid, let the empty sleeve return to
      // the rack. A cancelled grab retraces the same path to meet the disc.
      press('',0)
      transit(i,Math.min(.47,t*.74),'A',t*.74)
      if(t>.47/.74)put(slots[i].disc,curve(slots[i].path[1],[.498,.491,.139],[.441,.49,.175],[.378,.466,.175],step(t,.47/.74,1)))
      return
    }
    // Only the saddle requires axial travel. Clear the front lip, let the
    // case close behind the record and meet the hand without visiting the drive.
    const s=slots[i],lift=s.path[0]
    const k=step(t,0,.245)-step(t,.805,1)
    // A short reduced-motion transition can skip straight to the endpoint.
    // Discard the starting pose once the lid has passed its fully open phase.
    if(s.pickup?.returning?t<=.715:t>=.40)s.pickup=null
    const box=moveCase(s,k,step(t,.245,.40)-step(t,.715,.805))
    const p=s.disc.position
    p.set(s.center[0],box[1],box[2])
    if(t>.40){
      // The lid sweeps a quarter circle. At the user's X coordinate,
      // only add the depth actually needed to miss that arc.
      const lip=s.center[0]+.011
      const [x,y,z]=end
      const dx=Math.max(0,x-s.lidPivot[0]-.004)
      const arc=Math.sqrt(Math.max(0,(api.sleeveSize[2]+.004)**2-dx*dx))
      const clearance=s.lidPivot[2]+s.caseLift[2]+api.disc.diameter/2+arc
      const out=step(t,.465,.72),free=step(t,.705,1)
      p.x+=.011*step(t,.40,.505)+Math.max(0,x-lip)*out+Math.min(0,x-lip)*free
      p.y=lift[1]+(y-lift[1])*step(t,.47,.865)
      const front=Math.max(clearance,lift[2],z)
      p.z=lift[2]+(front-lift[2])*out+(z-front)*step(t,.81,1)
    }
    s.disc.rotation.set(0,0,0,'YXZ')
  }
  function seat(i,start,t,side){
    const disc=slots[i].disc
    press('',0)
    if(!side)transit(i,.47+.53*t,'A',1)
    const back=side==='B'
    const approach=back?.45:.55
    if(t<approach)put(disc,curve(start,[.484,start[1],.175],[.522,.16,.137],outside,step(t,0,approach)))
    else put(disc,mix(outside,center,step(t,back?.625:.60,.78)))
    if(!side)return
    disc.rotation.set(0,back?Math.PI*step(t,approach,.625):0,0,'YXZ')
    lid.rotation.y=open*(emptyAngle+(1-emptyAngle)*step(t,0,.33))*(1-step(t,.78,1))
    if(t===1)emptyAngle=0
    arm.rotation.x=0;spin(0)
  }
  function flip(i,t,side='A',pressedKey){
    const s=slots[i]
    press('flip',t,pressedKey);arm.rotation.x=0;spin(0)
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
