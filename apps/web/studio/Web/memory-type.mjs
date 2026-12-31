import * as T from 'three'
import {memoryDust} from './memory-dust.mjs'
import {setMemoryInk} from './memory-plane.mjs'

// All the ink lives on a real plane in the cabinet's coordinate system.
// The DOM copy is only for screen readers.
export function memoryType(a,name,id,width,height,order){
  const words=document.createElement('div')
  words.setAttribute('role','status')
  words.id=id;words.hidden=true
  words.style.cssText='position:absolute;clip-path:inset(50%);height:1px;width:1px;overflow:hidden;pointer-events:none'
  a.canvas.parentElement.appendChild(words)

  const reveal={value:0}
  const canvas=document.createElement('canvas')
  canvas.width=width;canvas.height=height
  const ink=canvas.getContext('2d')
  ink.textBaseline='middle';ink.fillStyle='#fff'
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=a.renderer.capabilities.getMaxAnisotropy()
  const paint=new T.MeshBasicMaterial({map,transparent:true,depthTest:false,depthWrite:false,toneMapped:false})
  setMemoryInk(paint)
  paint.onBeforeCompile=shader=>{
    shader.uniforms.reveal=reveal
    shader.fragmentShader='uniform float reveal;\n'+shader.fragmentShader.replace(
      '#include <map_fragment>',
      'vec4 inkSample=texture2D(map,vMapUv,-.55); diffuseColor.a*=smoothstep(.08,.91,inkSample.a)*(1.0-smoothstep(reveal-.038,reveal,vMapUv.x));')
  }
  const text=new T.Mesh(new T.PlaneGeometry(1,height/width).translate(.5,0,0),paint)
  text.name=name;text.visible=false;text.renderOrder=order;text.raycast=()=>{}
  const dust=memoryDust(a,text,reveal)
  a.root.add(text)

  function write(lines,size,first,step){
    dust.clear()
    text.userData.text=words.textContent=lines.join(document.documentElement.lang==='en'?' ':'')
    ink.clearRect(0,0,width,height)
    ink.font='400 '+size+'px "SPACE Ink","Microsoft YaHei","PingFang SC",sans-serif'
    lines.forEach((line,i)=>ink.fillText(line,18,first+step*i,width-36))
    map.needsUpdate=true
    if(text.visible)a.invalidate()
  }
  function dispose(){
    dust.dispose()
    text.removeFromParent();text.geometry.dispose();paint.dispose();map.dispose()
    words.remove()
  }
  return {words,text,dust,reveal,write,dispose}
}
