import * as T from 'three'
import {memoryPlane,setMemoryInk} from '../../../Web/memory-plane.mjs'

const clamp=T.MathUtils.clamp

export function bindMusicLabel(root,invalidate,reduced,desk){
  const plate=root.getObjectByName('K_MusicLabel'),face=root.getObjectByName('K_Tape')
  const rest=plate.position.clone(),host=plate.parent
  const normal=new T.Vector3()
  const reveal={value:0}
  // Keep the footprint clickable while the lifted strip moves away from the pointer.
  const footprint=new T.Mesh(face.geometry,face.material)
  footprint.matrixAutoUpdate=footprint.matrixWorldAutoUpdate=false
  let open=false,hot=false,lift=0,velocity=0,started=0,camera=null
  const create=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c}
  const image=create(1056,310),ink=image.getContext('2d')
  ink.textBaseline='middle';ink.fillStyle='#fff'
  const map=new T.CanvasTexture(image)
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=8
  const type=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,depthTest:false,toneMapped:false})
  setMemoryInk(type)
  type.onBeforeCompile=s=>{
    s.uniforms.reveal=reveal
    s.fragmentShader='uniform float reveal;\n'+s.fragmentShader.replace('#include <map_fragment>',
      '#include <map_fragment>\n diffuseColor.a*=1.-smoothstep(reveal-.046,reveal,vMapUv.x);')
  }
  type.customProgramCacheKey=()=>'SPACE / music label lettering'
  const caption=new T.Mesh(new T.PlaneGeometry(1,310/1056).translate(.5,0,0),type)
  caption.name='K_MusicMemory'
  const placeTouch=memoryPlane(desk,caption,plate,'music')
  caption.visible=false;caption.renderOrder=101;caption.raycast=()=>{}
  function language(){
    const en=document.documentElement.lang==='en'
    const lines=en?['He’ll probably need','music all his life.']:['这个人的一生大概','已经离不开音乐了']
    caption.userData.text=lines.join(en?' ':'')
    ink.clearRect(0,0,image.width,image.height)
    ink.font='400 '+(en?96:120)+'px "SPACE Ink","Microsoft YaHei","PingFang SC",sans-serif'
    for(let j=0;j<2;j++)ink.fillText(lines[j],28,j*134+89,998)
    map.needsUpdate=true
    if(open)invalidate()
  }
  language()
  window.addEventListener('studio-language',language)
  host.add(caption)
  const shadowTexture=create(512,160),shadowInk=shadowTexture.getContext('2d')
  shadowInk.filter='blur(11px)';shadowInk.fillStyle='#10131a'
  shadowInk.fillRect(46,38,420,84)
  const shade=new T.CanvasTexture(shadowTexture)
  const shadow=new T.Mesh(new T.PlaneGeometry(.071,.022),new T.MeshBasicMaterial({
    map:shade,transparent:true,depthWrite:false,toneMapped:false,opacity:.26
  }))
  shadow.name='K_LabelShadow';shadow.raycast=()=>{};shadow.renderOrder=14
  shadow.position.copy(rest);shadow.position.x+=.000027
  shadow.rotation.set(0,Math.PI/2,T.MathUtils.degToRad(face.userData.angleDeg),'YXZ')
  host.add(shadow)

  function hit(ray){
    if(!plate.visible||!host.visible)return null
    plate.updateWorldMatrix(true,true)
    normal.set(1,0,0).transformDirection(plate.matrixWorld)
    if(normal.dot(ray.ray.direction)>=-.035)return null
    let h=ray.intersectObject(face,false)[0]
    if(!h&&hot&&lift){
      const m=footprint.matrixWorld.copy(face.matrixWorld).elements,axes=host.matrixWorld.elements
      for(let k=0;k<3;k++)m[12+k]-=lift*axes[k]
      h=ray.intersectObject(footprint,false)[0]
    }
    if(!h)return null
    camera=ray.camera
    return {id:'musicLabel',d:h.distance}
  }
  // Work in the housing's local coordinates. One quarter turn selects an exact
  // case edge, including when the view has a roll or a non-centred film gate.
  const view=new T.Matrix4(),previous=new T.Matrix4(),inverse=new T.Matrix4()
  const probe=new T.Vector3(),baseline=new T.Vector3(),sight=new T.Vector3()
  const box=new T.Box2(),point=new T.Vector2()
  const keys=new T.Box3(),keyProjection=new T.Box3()
  for(const name of ['K_PlayCap','K_NextCap']){
    const cap=root.getObjectByName(name)
    cap.updateWorldMatrix(true,false)
    keys.expandByObject(cap)
  }
  keys.applyMatrix4(inverse.copy(host.matrixWorld).invert())
  face.updateWorldMatrix(true,false)
  const tape=new T.Box3().setFromObject(face).applyMatrix4(inverse),tapeProjection=new T.Box3()
  tape.max.x+=.0042
  let faceIndex=-1,closeView=false,outside=false,dock=0,w=0,h=0,travel=0,switchedAt=0
  const r=155/1056
  function project(x,y,z){
    probe.set(x,y,z).applyMatrix4(view)
    return point.set((probe.x+1)*w*.5,(1-probe.y)*h*.5)
  }
  function bounds(){
    const p=caption.position,scale=caption.scale.x
    box.makeEmpty()
    for(let u=0;u<2;u++)for(let v=0;v<2;v++){
      box.expandByPoint(project(p.x+baseline.x*scale*u,p.y+(v*2-1)*r*caption.scale.y,p.z+baseline.z*scale*u))
    }
    return box
  }
  function shift(dx,dy){
    const p=caption.position.applyMatrix4(view)
    p.x+=dx*2/w;p.y-=dy*2/h;p.applyMatrix4(inverse)
  }
  function layout(cam){
    if(desk?.turnCabinet)return placeTouch()
    const vw=cam.view?.fullWidth||innerWidth,vh=cam.view?.fullHeight||innerHeight
    view.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse).multiply(host.matrixWorld)
    if(faceIndex>=0&&!travel&&vw===w&&vh===h&&previous.equals(view))return false
    previous.copy(view);w=vw;h=vh
    sight.setFromMatrixColumn(cam.matrixWorld,2).transformDirection(inverse.copy(host.matrixWorld).invert())
    inverse.copy(view).invert()
    const a=Math.atan2(sight.x,sight.z),quarter=Math.PI/2
    // ~3 degrees of hysteresis keep the lens' breathing from swapping faces.
    if(faceIndex<0||Math.cos(a-faceIndex*quarter)<Math.cos(quarter*.5+.052)){
      // Keep the letters rigid when crossing the corner. Settle along the new axis only.
      const next=(Math.round(a/quarter)+4)%4
      travel=faceIndex<0||reduced?0:Math.sign(Math.sin((next-faceIndex)*quarter))
      switchedAt=performance.now()
      faceIndex=next
      outside=false;closeView=false;dock=0
    }
    caption.rotation.y=faceIndex*quarter
    baseline.set(1,0,0).applyQuaternion(caption.quaternion)
    const gate=Math.min(73,h*.19)
    const p=caption.position
    p.copy(rest);p.x+=.0035;p.y+=.0213;p.z+=.013
    caption.scale.setScalar(.084)
    // The side view places both baselines in the physical gap over the tape.
    const shelf=bounds()
    if(faceIndex===1&&shelf.max.x>w-16){
      const fit=clamp((w-16-shelf.min.x)/(shelf.max.x-shelf.min.x),0,1)
      caption.scale.multiplyScalar(fit*.975)
      bounds()
    }
    const top=project(p.x,p.y+caption.scale.x*r,p.z).y
    const bottom=project(p.x,p.y-caption.scale.x*r,p.z).y
    closeView=faceIndex===1&&shelf.max.x-shelf.min.x>(closeView?95:115)&&
      shelf.max.y<h-gate+1&&bottom-top>(closeView?35:39)
    if(!closeView){
      const at=project(rest.x,rest.y,rest.z)
      const x=at.x,y=at.y,z=probe.z
      const buttons=keyProjection.copy(keys).applyMatrix4(view)
      const tapeBox=tapeProjection.copy(tape).applyMatrix4(view)
      const tapeLeft=(tapeBox.min.x+1)*w*.5,tapeRight=(tapeBox.max.x+1)*w*.5
      const tapeFloor=(1-tapeBox.min.y)*h*.5+6
      const keyRight=(buttons.max.x+1)*w*.5,keyFloor=(1-buttons.min.y)*h*.5+5
      const area=Math.min(w*.58,clamp(h*.24,169,282))
      // Prefer the free space just beyond the wall. Short windows can use either end of the tape.
      const compact=h-gate-tapeFloor<area*(dock ? .62 : .55)
      const edge=Math.max(tapeRight,project(rest.x,rest.y,-.154).x,project(rest.x,rest.y,-.004).x,keyRight)
      outside=w-32-edge>(outside?115:Math.max(141,area*.69))
      const right=outside||compact&&w-tapeRight>(dock===1?109:dock===-1?177:126)
      const left=!right&&compact&&tapeLeft>139
      dock=right?1:left?-1:0
      const start=outside?edge+14:tapeRight+8
      const width=Math.min(area,right?w-start-17:left?tapeLeft-26:area)
      const cx=right?start+width*.5:left?tapeLeft-9-width*.5:clamp(x,.5*width+18,w-.5*width-18)
      const cy=right||left?y:tapeFloor+.32*width
      p.set(2*cx/w-1,1-2*cy/h,z).applyMatrix4(inverse)
      const dx=project(p.x+.001*baseline.x,p.y,p.z+.001*baseline.z).x-cx
      const length=clamp(width*.001/Math.max(.1,dx),.021,.65)
      caption.scale.setScalar(length)
      const height=project(p.x,p.y-length*r,p.z).y-project(p.x,p.y+length*r,p.z).y
      caption.scale.y*=clamp(39/Math.max(height,1),1,1.46)
      p.addScaledVector(baseline,-length*.5)
      const extent=bounds()
      if(right||left){
        const fit=width/(extent.max.x-extent.min.x)
        if(fit<1){caption.scale.x*=fit*.98;bounds()}
        const offset=right?start-extent.min.x:tapeLeft-9-extent.max.x
        shift(offset,outside?0:Math.max(0,keyFloor-extent.min.y))
      }else{
        const fit=clamp((h-gate-tapeFloor)/(extent.max.y-extent.min.y),.75,1)
        if(fit<1){caption.scale.multiplyScalar(fit);bounds()}
        shift(0,Math.max(0,tapeFloor-extent.min.y))
      }
    }
    if(travel){
      const t=clamp((performance.now()-switchedAt)/170,0,1)
      p.addScaledVector(baseline,travel*(closeView ? .066 : .035)*caption.scale.x*(1-t)**3)
      if(t===1)travel=0
    }
    // Contain the true perspective corners. A translation never changes either axis.
    for(let i=0;i<3;i++){
      const {min,max}=bounds()
      const dx=Math.max(0,16-min.x)-Math.max(0,max.x-w+16)
      const dy=Math.max(0,gate-min.y)-Math.max(0,max.y-h+gate)
      if(Math.abs(dx)+Math.abs(dy)<.1)break
      shift(dx,dy)
    }
    caption.updateWorldMatrix(false,false)
    return true
  }
  caption.frustumCulled=false
  caption.onBeforeRender=(renderer,scene,cam)=>{if(open)layout(cam)}
  function close(){
    if(!open)return false
    open=false;caption.visible=false;invalidate();return true
  }
  function toggle(){
    if(open){close();return}
    if(!camera)return
    faceIndex=-1;camera.updateWorldMatrix(true,false);host.updateWorldMatrix(true,false)
    layout(camera);open=true;started=performance.now();caption.visible=true
    reveal.value=reduced?1.05:0
    invalidate()
  }
  function hover(on){if(hot!==on){hot=on;invalidate()}}
  function tick(now,dt){
    let dirty=false
    const goal=hot?.0035:0
    if(lift!==goal||velocity!==0){
      if(reduced){lift=goal;velocity=0}
      else{
        const t=Math.min(dt,.09),d=16,w=21,b=(velocity+d*(lift-goal))/w
        const decay=Math.exp(-d*t),s=Math.sin(w*t),c=Math.cos(w*t)
        const f=(lift-goal)*c+b*s
        velocity=decay*((b*c-(lift-goal)*s)*w-d*f);lift=goal+decay*f
        if(Math.abs(lift-goal)<.000002&&Math.abs(velocity)<.00006){lift=goal;velocity=0}
      }
      plate.position.x=rest.x+lift
      shadow.position.y=rest.y-.45*lift;shadow.position.z=rest.z-.23*lift
      shadow.material.opacity=.23-.09*clamp(lift/.0035,0,1)
      shadow.scale.setScalar(1+lift*16);dirty=true
    }
    if(open){
      if(layout(camera))dirty=true
      if(reveal.value<1.05){
        const t=clamp((now-started)/695,0,1)
        reveal.value=1.05*t*t*(3-2*t);dirty=true
      }
    }
    return dirty
  }
  return {hit,toggle,close,hover,tick,dispose(){
    window.removeEventListener('studio-language',language)
    plate.position.copy(rest)
    for(const m of [caption,shadow]){m.removeFromParent();m.geometry.dispose();m.material.map.dispose();m.material.dispose()}
  }}
}
