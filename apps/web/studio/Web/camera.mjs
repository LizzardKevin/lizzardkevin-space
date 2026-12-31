import * as T from 'three'
import {deskAim} from './desk-aim.mjs'
import {BASS_SHOT} from '../Bass/placement.mjs'
const V=T.Vector3
const {degToRad:rad,radToDeg:deg,clamp,lerp}=T.MathUtils
const shots={
 // Reserve the same desk margin as the reference, independent of loose objects.
 home:[[135,230,-57],[.48,.39,1],835,696],
 bass:BASS_SHOT,
 face:[[144,291.74,-23],[.39,.22,1],387,263],
 edge:[[353,292,-56],[1.05,.42,.76],260,219],
 vinyl:[[137,432,-48],[.28,.27,1],331,218],
 standee:[[268,452,-49],[.46,.19,1],224,179],
 tray:[[337,403,-74],[-.58,1.9,.74],238,209],
 deck:[[381,112,-51],[1,.38,.587],361,307],
 label:[[358,345,-39],[.79,.42,1],242,168],
 sound:[[186,98,-13],[.285,.20,1],328,266],
 phones:[[-81,220,-71],[-1,.24,.4],394,405],
 back:[[136,221,-58],[-.60,.41,-1],830,747],
 floor:[[118,24,47],[.27,1.13,.83],836,480],
 macro:[[250,266,-4],[.53,.18,1],135,119],
 hub:[[37,60,-15],[-.33,.2,1],185,165],
 browse:[[34,155,-2],[.29,.32,1],140,122]
}
const rampHigh=d=>smooth(clamp((d-15)/25,0,1))
const smooth=t=>t*t*t*(t*(t*6-15)+10)
export const shotNames=Object.keys(shots)
export function rigCamera(camera,canvas,settings,chosen,reduced,invalidate,outline){
 const pickup=deskAim(camera)
 const edge=new V(),rest=outline.map(p=>new V(...p))
 let correctionX=0,correctionY=0
 function bodyOffset(cam,w,h){
    let cx=0,cy=0
    // Centre on the fixed product silhouette, not its orbit pivot. The support
    // points come from the resting GLB, so a lifted disc cannot move the view.
    {
       let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity
       for(const point of rest){
          edge.copy(point).applyMatrix4(cam.matrixWorldInverse)
          const x=-edge.x/edge.z,y=-edge.y/edge.z
          x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1)
       }
       const f=.25/Math.tan(rad(cam.fov*.5))
       cx=-(x0+x1)*f*h/w;cy=-(y1+y0)*f
    }
    return [cx,cy]
 }
 function centerBody(w,h,k){
    const [cx,cy]=view==='home'?bodyOffset(camera,w,h):[0,0]
    correctionX=anim?lerp(anim.cx,cx,k):cx
    correctionY=anim?lerp(anim.cy,cy,k):cy
 }
 // The three public compositions share the orbit, lens and cabinet datum.
 // Detail cameras remain available to the modelling workbench.
 let composition='idle',framing=0,lower=0,reading=0,reachDrive=0,driveView=0
 function frame(which,show){
    if(!show&&composition!==which)return
    if(show)pickup.reset()
    if(!show||which!=='work'||composition!==which)reachDrive=0
    composition=show?which:'idle'
    if(show&&which==='archive'&&view!=='home')focus('home')
    retarget();invalidate()
 }
 const frameProject=show=>frame('work',show)
 const frameArchive=show=>frame('archive',show)
 function margin(which){
   const l=settings.lens,portrait=width/height<.91
   if(which==='archive'){
      const reserve=.223+.04*smooth(clamp((1.30-width/height)/.2,0,1))
      return portrait?[-.055,clamp(Math.min(.169,.092*height/width)-l.shiftY,0,.224)]:[clamp(-reserve-l.shiftX,-.325,0),0]
   }
   // Keep the tree on the right within reach as the viewport narrows.
   const room=clamp(.48-.18*height/width,.332,.376)
   return portrait?[.04,clamp(.152-l.shiftY,0,.19)]:[clamp(room-l.shiftX,0,.43),0]
 }
 // Follow the front face more closely when the work is on the left.
 // The reference camera and the live orbit must use the same neutral angles.
 const defaults={scale:1,yaw:11,pitch:12}
 let readLens=()=>defaults
 const bindWorkLens=get=>{readLens=get}
 const workView=()=>width/height>=.91
 const workLens=()=>readLens()||defaults
 const adjusting=()=>composition==='work'&&view==='home'&&workView()
 function homeAngles(which){
    const {yaw,pitchDeg}=settings.lens
    if(which==='work'&&workView()){
       const lens=workLens()
       return [lens.yaw,lens.pitch]
    }
    return which==='station'&&workView()&&settings.lens.follow?[clamp(yaw,-18,18),Math.min(pitchDeg,18.5)]:[yaw,pitchDeg]
 }
 // A separate, neutral projection locates the artwork once in world space.
 // Pointer movement only changes the real camera, never the artwork's pose.
 function reference(which='station'){
   const l=settings.lens,[x,y]=margin(which)
   const [az,elevation]=homeAngles(which)
   const pose=fit('home',az,elevation,false,x)
   const cam=new T.PerspectiveCamera(l.fov,width/height,.01,18)
   cam.position.copy(pose.center).addScaledVector(pose.dir,pose.dist)
   cam.lookAt(pose.center);cam.rotateZ(-rad(l.roll));cam.updateMatrixWorld()
   const [dx,dy]=bodyOffset(cam,width,height)
   cam.setViewOffset(width,height,-width*(dx+x+l.shiftX),height*(dy-y+l.shiftY),width,height)
   let left=1
   if(which==='work'&&width/height>=.91){
      for(const point of rest)left=Math.min(left,(1+edge.copy(point).project(cam).x)*.5)
   }
   return {cam,x,y,left,distance:pose.dist}
 }
 let travel=null,previousWork=''
 let frozen=null,previousFollow=settings.lens.follow
 let width=1,height=1,view='home',anim=null,lastMouse=null,hasManual=false,oldLens=''
 let yaw=settings.lens.yaw,tilt=settings.lens.pitchDeg,targetYaw=yaw,targetPitch=tilt
 // A bounded, zero-mean angular offset. Never write it back into the user's aim,
 // add it to camera distance, or let the phase jump when a tab becomes visible.
 let phase=0,age=0,spanX=0,spanY=0,sway=0,heave=0
 function breathe(dt){
    const l=settings.lens
    if(!controls.enabled)return false
    if(!l.follow||reduced){
      const reset=sway!==0||heave!==0
      sway=heave=age=spanX=spanY=0
      return reset
    }
    if(!l.breatheYaw&&!l.breathePitch&&!spanX&&!spanY)return false
    // The axes reach their extremes a quarter-cycle apart. This avoids both
    // stopping together while keeping one turn exactly as long as the slider says.
    phase=(phase+2*Math.PI*dt/l.breathePeriod)%(2*Math.PI)
    age=Math.min(1,age+dt/1.65)
    const theta=phase-.095*Math.sin(phase*2)
    const k=1-Math.exp(-dt*10)
    spanX=lerp(spanX,l.breatheYaw,k);spanY=lerp(spanY,l.breathePitch,k)
    if(Math.abs(spanX-l.breatheYaw)<.0001)spanX=l.breatheYaw
    if(Math.abs(spanY-l.breathePitch)<.0001)spanY=l.breathePitch
    sway=spanX*smooth(age)*Math.sin(theta)
    heave=spanY*smooth(age)*Math.cos(theta)
    return true
 }
 const spin=[0,0],p=new V(),look=new V(),up=new V(0,1,0)
 const controls={enabled:true,target:look}
 const angles=()=>view==='home'?{yaw,pitch:tilt}:null
 const limits=()=>[width,height]
 function offsetFromPointer(e){
   const box=canvas.getBoundingClientRect()
   const xx=(e.clientX-box.x)/box.width,yy=(e.clientY-box.y)/box.height
   const mx=xx
   return [clamp((mx-.5)*2.55,-1,1),clamp((.5-yy)*2.55,-1,1)]
 }
 function aimAngles(){
    if(view==='home')return homeAngles(composition)
    let dir=new V(...shots[view][1]).normalize()
    if(view==='standee'&&width<620)dir.set(.46,.405,1).normalize()
    if(view==='macro'){
       const mark=lensMark(),o=chosen(mark.name)
       if(o)dir=new V(...mark.point.slice(3)).transformDirection(o.matrixWorld).add(new V(.27,.14,.16)).normalize()
    }
    return [deg(Math.atan2(dir.x,dir.z)),deg(Math.asin(clamp(dir.y,-1,1)))]
 }
 function retarget(){
    const v=settings.lens
    if(!v.follow&&previousFollow&&view!=='home')frozen=[yaw,tilt]
    previousFollow=v.follow
    const [y,p]=(!v.follow&&frozen)||aimAngles()
    const h=lastMouse&&v.follow&&!reduced?lastMouse:[0,0]
    const work=adjusting()
    const dial=work&&v.follow&&!reduced?reachDrive:0
    targetYaw=y+v.reachX*h[0]*(work?.24*Math.min(1,y/4):1-.54*reading)+dial*Math.max(0,31-y)
    targetPitch=clamp(p+v.reachY*h[1]*(work?.19*Math.min(1,p/4):1-.66*reading),work?0:.25,85)
    if(reduced&&view==='home'){yaw=targetYaw;tilt=targetPitch;spin.fill(0)}
 }
 // Keep the camera live over the body, HUD, media viewer and printed page.
 // Store pointer targets in stage space, never integrate a mouse-drag delta.
 const stage=canvas.parentElement
 function aimAt(e){
    // Object presses disable the controls. An unclaimed left drag on the
    // background should keep the same aim as moving with the button up.
    if(e.pointerType==='touch'||(e.buttons&&e.buttons!==1))return
    lastMouse=offsetFromPointer(e)
    if(composition==='idle'&&view==='home'&&settings.lens.follow&&!reduced)pickup.aim(e,canvas.getBoundingClientRect())
    else pickup.reset()
    // Bring the physical flip/eject keys within reach only when looking
    // towards the drive. Reading the print or using the header keeps the
    // original full-size, front-facing projection.
    reachDrive=adjusting()?smooth(clamp((lastMouse[0]-.56)/.34,0,1))*
      smooth(clamp((.52-lastMouse[1])/.65,0,1)):0
    retarget();invalidate()
 }
 stage.addEventListener('pointermove',e=>{if(controls.enabled)aimAt(e)},{passive:true,capture:true})
 // Start settling towards the release point as soon as the object is free.
 // Otherwise the next tiny mouse movement jumps from the original pickup
 // coordinates, dragging the target away from the cursor.
 stage.addEventListener('pointerup',e=>{
    if(!controls.enabled&&e.pointerType==='mouse'&&e.button===0)aimAt(e)
 },{passive:true,capture:true})
 function fit(key,az=yaw,elevation=tilt,drift=true,pan=framing){
    const lens=settings.lens
    let [spot,axis,w,h]=shots[key]
    const center=new V(...spot).multiplyScalar(.001)
    const work=key==='home'&&pan>0&&workView()?workLens():null
    const side=rad(az+(drift&&work?.yaw!==0?sway:0))
    const elev=rad(clamp(elevation+(drift&&work?.pitch!==0?heave:0),work?0:.025,85))
    axis=[Math.sin(side)*Math.cos(elev),Math.sin(elev),Math.cos(side)*Math.cos(elev)]
    if(key==='macro'){
      const o=chosen(lensMark().name)
      if(o){
        o.updateWorldMatrix(true,false)
        center.copy(o.localToWorld(new V(...lensMark().point.slice(0,3)).multiplyScalar(.001)))
      }
    }
    const [W,H]=limits(),ratio=W/H
    const dir=new V(...axis).normalize()
    const small=innerWidth<=850
    const fov=lens.fov
    const windowHeight=h*.001*H/Math.max(172,H-(H>565?76:49))
    let dist=Math.max(w*.001/ratio,windowHeight)*.5/Math.tan(rad(fov*.5))
    // Lens angle changes the perspective, the distance slider changes the framing.
    const wide=clamp((fov-19)/49,0,1)
    if(key==='home')dist+=.185*wide+.125*rampHigh(elevation)*(.66+.34*rampHigh(Math.abs(az)))
    else dist+=Math.min(.093,Math.min(w,h)*.00042)*wide
    if(key==='label'&&small)center.y-=.019
    // Keep the object to the right of the cabinet within near-square viewports.
    if(key==='home')dist*=1+.176*smooth(clamp((1.34-ratio)/.24,0,1))*smooth(clamp((ratio-.64)/.19,0,1))
    dist*=lens.distance
    // Truck along camera right, with the optical centre solved separately.
    // Close subjects move relative to the rack instead of sliding as a flat image.
    if(key==='home'&&pan){
       const shift=clamp(-2*dist*Math.tan(rad(fov*.5))*ratio*pan*(pan>0?.40:.84),-.16,.265)
       center.x+=shift*Math.cos(side)
       center.z-=shift*Math.sin(side)
    }
    return {center,dir,dist}
 }
 const lensMark=()=>settings.active.mark
 function focus(key='home',instant=false){
    if(!shots[key])return
    // A requested shot takes precedence over freezing the previous view.
    pickup.reset()
    lastMouse=null;view=key;frozen=null;previousFollow=settings.lens.follow;retarget()
    yaw=targetYaw;tilt=targetPitch;spin.fill(0)
    const start=camera.position.clone().sub(look)
    const shot=fit(key)
    if(start.length()<.005)start.copy(shot.dir).multiplyScalar(shot.dist)
    anim={t0:performance.now(),duration:instant||reduced?0:598,cx:correctionX,cy:correctionY,from:look.clone(),axis:start.clone().normalize(),dist:start.length()}
    invalidate()
 }
 // Analytic underdamped step, stable with very slow or high-refresh frames.
 function easeAxis(i,value,goal,dt){
    const s=settings.lens
    const f=5.75/s.lag,damping=.988-.35*s.spring
    const h=f*Math.sqrt(1-damping*damping),t=clamp(dt,0,.095),z=f*damping
    const d=value-goal,b=(spin[i]+d*z)/h
    const decay=Math.exp(-z*t),c=Math.cos(h*t),r=Math.sin(h*t)
    const residual=decay*(d*c+b*r)
    spin[i]=decay*h*(b*c-d*r)-z*residual
    if(Math.abs(residual)<.001&&Math.abs(spin[i])<.01){spin[i]=0;return goal}
    return goal+residual
 }
 function tick(now,dt,force=false){
    const l=settings.lens
    const work=adjusting()?workLens():null
    const aim=work?work.yaw+'|'+work.pitch:''
    const key=[aim,work?.scale,l.yaw,l.pitchDeg,l.reachX,l.reachY,l.follow,l.roll,l.shiftX,l.shiftY,l.fov,l.distance,l.zoom,l.panX,l.panY,view].join('|')
    const changed=oldLens!==key
    if(changed){
       oldLens=key;retarget()
       // Slider edits update the camera and its reference plane together.
       // Entering and leaving the exhibit still use the original spring.
       if(!l.follow||(previousWork&&aim&&aim!==previousWork)){
          yaw=targetYaw;tilt=targetPitch;spin.fill(0)
       }
       previousWork=aim
    }
    const read=view==='home'&&(composition==='archive'||(composition==='work'&&workView()))?1:0
    if(reading!==read&&controls.enabled){
       reading=reduced||Math.abs(read-reading)<.001?read:lerp(reading,read,1-Math.exp(-dt*10))
       retarget()
    }
    let moving=controls.enabled&&(yaw!==targetYaw||tilt!==targetPitch)
    const breathing=breathe(dt)
    // A new destination takes the current, possibly interrupted, travel as its start.
    const [right,below]=composition!=='idle'&&view==='home'?margin(composition):[0,0]
    const shifting=(right!==framing||below!==lower)&&controls.enabled
    if(shifting){
       if(!travel||travel.x!==right||travel.y!==below){
          travel={from:framing,low:lower,x:right,y:below,t:0,duration:framing*right<0?.84:.68}
       }
       travel.t+=dt
       const k=reduced?1:smooth(Math.min(1,travel.t/travel.duration))
       framing=k===1?right:lerp(travel.from,right,k)
       lower=k===1?below:lerp(travel.low,below,k)
       if(k===1)travel=null
    }
    const reach=work&&l.follow&&!reduced?reachDrive:0
    const reaching=controls.enabled&&driveView!==reach
    if(reaching)driveView=Math.abs(reach-driveView)<.0005?reach:lerp(driveView,reach,1-Math.exp(-dt*10))
    if(!anim&&!moving&&!changed&&!force&&!breathing&&!shifting&&!reaching&&!pickup.settling)return false
    if(moving){
      yaw=easeAxis(0,yaw,targetYaw,dt)
      tilt=clamp(easeAxis(1,tilt,targetPitch,dt),work?0:.025,85)
    }
    const end=fit(view)
    const v=anim?.duration?clamp((now-anim.t0)/anim.duration,0,1):1
    const k=smooth(v)
    if(anim&&v<1){
       const q=new T.Quaternion().setFromUnitVectors(anim.axis,end.dir)
       const axis=p.copy(anim.axis).applyQuaternion(new T.Quaternion().slerp(q,k))
       look.lerpVectors(anim.from,end.center,k)
       camera.position.copy(look).addScaledVector(axis,lerp(anim.dist,end.dist,k))
    }else{
       anim=null;look.copy(end.center);camera.position.copy(look).addScaledVector(end.dir,end.dist)
    }
    const [w,h]=limits()
    // Keep the depth buffer precise enough for submillimetre print layers.
    camera.near=clamp(camera.position.distanceTo(look)*.085,.005,.16)
    camera.fov=l.fov
    camera.up.copy(up);camera.lookAt(look);camera.rotateZ(-rad(l.roll))
    camera.updateMatrixWorld()
    centerBody(w,h,k)
    const zoom=l.zoom??1
    const x=.5*(zoom-1)-(l.panX??0)-zoom*(l.shiftX+correctionX+framing)
    const y=.5*(zoom-1)-(l.panY??0)+zoom*(l.shiftY+correctionY-lower)
    camera.setViewOffset(w*zoom,h*zoom,w*x,h*y,w,h)
    if(!l.follow)pickup.reset()
    pickup.track(dt,controls.enabled)
    if(pickup.x||pickup.y)camera.setViewOffset(w*zoom,h*zoom,w*(x+pickup.x),h*(y+pickup.y),w,h)
    if(driveView>0){
       const cap=chosen('VP_Flip_Cap')
       if(cap){
          const right=(1+cap.getWorldPosition(edge).project(camera).x)/2
          const shift=Math.max(0,right-.903)*driveView
          if(shift)camera.setViewOffset(w*zoom,h*zoom,w*(x+shift),h*y,w,h)
       }
    }
    return true
 }
 function resize(w,h){
    width=w;height=h
    if(composition==='work')retarget()
    if(!hasManual){focus('home',true);hasManual=true}
    tick(performance.now(),0,true);invalidate()
 }
 return {controls,bindPickups:pickup.bind,bindWorkLens,workLens,angles,tick,focus,resize,frameProject,frameArchive,reference,get composition(){return composition},get lower(){return lower},get framing(){return framing},get pose(){return view},get moving(){return !!anim}}
}
