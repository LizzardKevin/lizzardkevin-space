import * as T from 'three'
import {bindLanguageInk} from './language-ink.mjs'
import {darkDesk} from './desk-tone.mjs'

const {clamp}=T.MathUtils
const quarter=Math.PI/2

export function setMemoryInk(material){
  material.onBeforeRender=renderer=>{
    material.color.setHex(darkDesk(renderer)?0xf9f9f6:0x191918)
  }
}

// Position type along one of the physical axes. A narrow view may put it in
// front of the cabinet, but never turns it into a camera-facing billboard.
export function memoryPlane(a,text,anchor,kind){
  bindLanguageInk(a,text.material)
  const view=new T.Matrix4(),last=new T.Matrix4(),inverse=new T.Matrix4()
  const point=new T.Vector3(),sight=new T.Vector3(),box=new T.Box2(),screen=new T.Vector2()
  let width=0,height=0,face=-1
  const project=(x,y,z)=>{
    point.set(x,y,z).applyMatrix4(view)
    return screen.set((1+point.x)*width/2,(1-point.y)*height/2)
  }
  function bounds(){
    box.makeEmpty()
    const vertices=text.geometry.attributes.position
    for(let i=0;i<4;i++){
      point.fromBufferAttribute(vertices,i).multiply(text.scale).applyQuaternion(text.quaternion).add(text.position)
      box.expandByPoint(project(point.x,point.y,point.z))
    }
    return box
  }
  function shift(dx,dy){
    const p=text.position.applyMatrix4(view)
    p.x+=dx*2/width;p.y-=dy*2/height
    p.applyMatrix4(inverse)
  }
  return ()=>{
    const [w,h]=a.size
    if(!w||!h)return false
    const cam=a.camera,host=text.parent
    host.updateWorldMatrix(true,false)
    view.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse).multiply(host.matrixWorld)
    if(w===width&&h===height&&last.equals(view))return false
    width=w;height=h;last.copy(view)
    sight.setFromMatrixColumn(cam.matrixWorld,2).transformDirection(inverse.copy(host.matrixWorld).invert())
    inverse.copy(view).invert()
    const angle=Math.atan2(sight.x,sight.z)
    if(face<0||Math.cos(angle-face*quarter)<Math.cos(quarter*.5+.052)){
      face=(Math.round(angle/quarter)+4)%4
    }
    text.rotation.set(0,quarter*face,0)
    const p=text.position
    host.worldToLocal(anchor.getWorldPosition(p))
    const badgeY=p.y
    const phone=!!a.turnCabinet
    const edge=Math.max(project(.414,badgeY,0).x,project(.414,badgeY,-.154).x)
    const gap=phone?11:16
    const side=w>=Math.max(530,h*(phone?1.46:1.07))
    const leftHand=kind==='station'
    const area=Math.min(w*.55,clamp(h*.24,168,282))
    const span=side&&!leftHand?clamp(w-edge-2*gap,Math.min(140,area),area):area
    const pad=Math.min(phone?52:70,h*.19)
    const bottom=h-gap-Math.max(0,a.drawerHeight??0)
    if(side&&kind==='printer'){
      p.set(.414,badgeY-.014,-.046)
    }else if(!side){
      // Short extensions of the top and bottom modules, with no camera
      // changes or shrunken model when the phone has little empty space.
      p.y=kind==='printer'?badgeY+.224:leftHand?-.211:-.157
    }
    const origin=project(p.x,p.y,p.z)
    const offset=kind==='printer'?.31:leftHand?.55:kind==='music'?1.16:.9
    const start=side?(leftHand?origin.x-span-gap:edge+gap):origin.x-span*offset
    const left=clamp(start,gap,w-gap-span)
    const centreY=origin.y
    text.scale.setScalar(1/Math.max(.1,Math.abs(view.elements[0])+Math.abs(view.elements[8]))*span/w)
    for(let i=0;i<4;i++){
      const {min,max}=bounds()
      const dx=max.x-min.x
      if(dx<.1)break
      const scale=span/dx
      const tx=left-min.x
      const ty=clamp(centreY-(max.y-min.y)/2,pad,Math.max(pad,bottom-(max.y-min.y)))-min.y
      if(Math.abs(tx)+Math.abs(ty)+Math.abs(dx-span)<.3)break
      text.scale.multiplyScalar(clamp(scale,.25,4))
      shift(tx,ty)
    }
    text.updateWorldMatrix(false,false)
    return true
  }
}
