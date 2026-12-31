import * as T from 'three'
import {memoryDust} from '../Web/memory-dust.mjs'
import icon from './knight-art.mjs'

const V=T.Vector3, clamp=T.MathUtils.clamp
const width=33, radius=6.8

function cut(w,r) {
  const d=w/2,h=d-r
  const shape=new T.Shape()
  shape.moveTo(-h,-d)
  shape.lineTo(h,-d);shape.absarc(h,-h,r,-Math.PI/2,0)
  shape.lineTo(d,h);shape.absarc(h,h,r,0,Math.PI/2)
  shape.lineTo(-h,d);shape.absarc(-h,h,r,Math.PI/2,Math.PI)
  shape.lineTo(-d,-h);shape.absarc(-h,-h,r,Math.PI,Math.PI*1.5)
  return shape
}

function makeSticker(a){
  const pivot=new T.Group(), base=new T.Group()
  base.name='Knight_Mount'
  pivot.name='Knight_Sticker'
  // VP_Case front datum. Keep the backing clear of the front bevel and VU strips.
  base.position.set(.331,.160,-.00386867)
  base.rotation.z=-.232
  base.scale.setScalar(.001)
  base.add(pivot)
  a.root.add(base)
  // One solid swept edge and one printed cap. A separate, nearly coplanar
  // white cap would quantise to the same depth at normal viewing distances.
  const map=new T.TextureLoader().load(icon,()=>a.invalidate())
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=a.renderer.capabilities.getMaxAnisotropy()
  map.minFilter=T.LinearMipmapLinearFilter
  map.magFilter=T.LinearFilter
  const profile=[[.42,.054],[.35,.285],[.12,.316],[0,.51],[0,1.49],[.065,1.64],[.245,1.745]]
  const pos=[],uv=[],indices=[]
  let ring
  for(const [k,[inset,z]] of profile.entries()){
    ring=cut(width-2*inset,radius-inset).getPoints(16)
    if(ring[0].distanceTo(ring.at(-1))<1e-6)ring.pop()
    const n=ring.length
    for(let i=0;i<n;i++){
      const {x,y}=ring[i]
      pos.push(x,y,z)
      uv.push(.5+x*372/447/(width-.49),.5+y*372/447/(width-.49))
      if(k) {
        const a=(k-1)*n+i,b=(k-1)*n+(i+1)%n
        indices.push(a,b,a+n,b,b+n,a+n)
      }
    }
  }
  const n=ring.length,top=n*(profile.length-1)
  const cap=T.ShapeUtils.triangulateShape(ring,[])
  const sides=indices.length
  for(const [i,j,k] of cap)indices.push(i,k,j)
  const front=indices.length
  for(const [i,j,k] of cap)indices.push(top+i,top+j,top+k)
  const art=new T.BufferGeometry()
  art.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  art.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  art.setIndex(indices)
  art.addGroup(0,n*6,0)
  art.addGroup(n*6,sides-n*6,1)
  art.addGroup(sides,front-sides,0)
  art.addGroup(front,indices.length-front,2)
  art.computeVertexNormals()
  const face=new T.Mesh(art,[
    new T.MeshStandardMaterial({color:0x968c83,roughness:.65}),
    new T.MeshStandardMaterial({color:0xfaf9f4,roughness:.48}),
    new T.MeshBasicMaterial({map,toneMapped:false})
  ])
  face.name='Knight_Print'
  pivot.add(face)
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=256
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='#171322';ctx.filter='blur(9px)'
  ctx.beginPath();ctx.roundRect(29,29,198,198,39);ctx.fill()
  const sh=new T.Mesh(new T.PlaneGeometry(44,44),new T.MeshBasicMaterial({
    map:new T.CanvasTexture(canvas),transparent:true,depthWrite:false,toneMapped:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1
  }))
  sh.name='Knight_Contact'
  sh.raycast=()=>{}
  sh.position.set(.4,-.69,.105)
  sh.renderOrder=34
  base.add(sh)
  return {base,pivot,face,sh}
}

export function bindKnight(a) {
  const {base,pivot,face,sh}=makeSticker(a)
  const words=document.createElement('div')
  words.setAttribute('role','status')
  words.id='knight-memory';words.hidden=true
  // Accessibility mirror only. The visible lettering shares the cabinet's
  // world transform, camera, draw pass and lens distortion.
  words.style.cssText='position:absolute;clip-path:inset(50%);height:1px;width:1px;overflow:hidden;pointer-events:none'
  a.canvas.parentElement.appendChild(words)
  const centre=new V(),rayDir=new V()
  let lift=0,vel=0,hot=false,pressed=false,opened=0,layoutKey=''
  const reveal={value:0}
  const canvas=document.createElement('canvas')
  canvas.width=1280;canvas.height=512
  const ink=canvas.getContext('2d')
  ink.textBaseline='middle'
  ink.fillStyle='#191918'
  ink.shadowColor='rgba(241,241,237,.96)'
  ink.shadowBlur=14
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=a.renderer.capabilities.getMaxAnisotropy()
  const paint=new T.MeshBasicMaterial({map,transparent:true,depthTest:false,depthWrite:false,toneMapped:false})
  paint.onBeforeCompile=shader=>{
    shader.uniforms.reveal=reveal
    shader.fragmentShader='uniform float reveal;\n'+shader.fragmentShader.replace(
      '#include <map_fragment>',
      'vec4 inkSample=texture2D(map,vMapUv,-.55); diffuseColor.rgb=inkSample.rgb; diffuseColor.a*=smoothstep(.08,.91,inkSample.a)*(1.0-smoothstep(reveal-.038,reveal,vMapUv.x));')
  }
  const text=new T.Mesh(new T.PlaneGeometry(1,.4).translate(.5,0,0),paint)
  text.name='Knight_Memory'
  text.visible=false;text.renderOrder=99;text.raycast=()=>{}
  const dust=memoryDust(a,text,reveal)
  function language(){
    dust.clear()
    const en=document.documentElement.lang==='en'
    const lines=en?['Once, in another world,','he wielded the gentle','power of darkness','to protect others…']
      :['他曾在另一个世界，','掌握温柔的黑暗力量，','去守护他人…']
    text.userData.text=words.textContent=lines.join(en?' ':'')
    ink.clearRect(0,0,canvas.width,canvas.height)
    ink.font='400 '+(en?98:122)+'px "SPACE Ink","Microsoft YaHei","PingFang SC",sans-serif'
    lines.forEach((line,i)=>ink.fillText(line,18,en?71+122*i:92+160*i))
    map.needsUpdate=true
    if(text.visible)a.invalidate()
  }
  language()
  window.addEventListener('studio-language',language)
  a.root.add(text)
  function find(ray) {
    base.getWorldPosition(centre)
    if(ray.ray.distanceSqToPoint(centre)>.026**2)return false
    if(a.camera.getWorldPosition(rayDir).sub(centre).z<=0)return false
    base.updateMatrixWorld(true)
    const hit=ray.intersectObject(pivot,true)[0]
    if(!hit||a.deskInFront?.(ray,hit.distance))return false
    for (const h of ray.intersectObject(a.root,true)){
      if(h.distance>=hit.distance-.00003)break
      let o=h.object
      while(o?.visible)o=o.parent
      if(!o)return false
    }
    return true
  }
  // Lay the type out once on a plane parallel to the fascia. The near edge
  // is a fixed point on the extension of the housing, never a screen-space
  // margin that follows the pointer. Only a real canvas resize reflows it.
  function layout(){
    const [w,h]=a.size
    const cam=a.camera
    const aspect=w/h
    layoutKey=w+'x'+h
    if(a.pose==='deck'){
      // Keep the writing registered to the clear reader window, away from
      // the two instrument necks immediately behind it.
      text.position.set(.410,.123,-.016)
      text.rotation.set(0,Math.PI/2,0)
      text.scale.setScalar(.106)
      text.updateMatrixWorld(true)
      return
    }
    if(a.pose==='home'){
      // The fixed extension of the meter panel shares its vanishing point.
      // In portrait orientation the free area is below the body instead.
      const portrait=aspect<=.86
      if(portrait)text.position.set(-.18,-.395,-.032)
      else text.position.set(.437,.16,-.127)
      text.rotation.set(-.18,.12,0,'YXZ')
      text.scale.setScalar(portrait?.62:clamp(.195+(aspect-1.50)*.19,.115,.247))
      if(!portrait)text.scale.y*=1.09
      text.updateMatrixWorld(true)
      return
    }
    const anchor=base.localToWorld(centre.set(0,0,1.745))
    const [x,y]=a.project(anchor)
    const edge=Math.max(x+25,a.project([.414,.16,-.004])[0]+18,a.project([.414,.16,-.154])[0]+18)
    const inline=w-edge>132
    const span=inline?Math.min(360,w-edge-35,h*.44):Math.min(w-64,266)
    const angle=text.quaternion.identity().angleTo(cam.quaternion)
    // Set a fixed reading angle when the view opens almost edge on.
    text.quaternion.slerp(cam.quaternion,Math.max(inline?0:.24,1-.82/Math.max(.82,angle)))
    const n=new V(0,0,1).applyQuaternion(text.quaternion)
    const plane=new T.Plane().setFromNormalAndCoplanarPoint(n,anchor)
    const foot=a.project([.365,-.022,.005])[1]
    const sx=inline?edge:(w-span)/2
    const sy=inline?clamp(y,85+span*.24,h-82-span*.42):
      clamp(foot+span*.25,82+span*.3,h-87-span*.54)
    const ray=a.pointer(sx,sy).ray
    if(!ray.intersectPlane(plane,text.position))text.position.copy(anchor)
    text.position.sub(a.root.position)
    const pt=new V(),unit=new V(1,0,0).applyQuaternion(text.quaternion)
    // World-space width is chosen on opening, not recomputed as yaw changes.
    let low=.008,high=.84
    for(let i=0;i<15;i++){
      const m=(low+high)/2
      const [u,v]=a.project(pt.copy(text.position).addScaledVector(unit,m))
      if(Math.hypot(u-sx,v-sy)>span*.96)high=m
      else low=m
    }
    text.scale.setScalar(low)
    text.updateMatrixWorld(true)
  }
  function close(){
    if(!text.visible)return
    dust.release()
    text.visible=false
    words.hidden=true
    a.invalidate()
  }
  function toggle(){
    if(text.visible){close();return}
    layout()
    opened=performance.now()
    reveal.value=0
    text.visible=true
    words.hidden=false
    a.invalidate()
  }
  function tick(dt){
    let revealing=dust.tick()
    if(text.visible){
      if(layoutKey!==a.size.join('x'))layout()
      if(reveal.value<1.04){
        const t=clamp((performance.now()-opened)/(a.reduced?180:1060),0,1)
        reveal.value=1.04*t*t*(3-2*t)
        revealing=true
      }
    }
    const target=pressed?.25:hot?3.55:0
    if(target===lift&&vel===0)return revealing
    const x=lift-target,d=21,f=29,t=Math.min(.1,dt),e=Math.exp(-d*t)
    const c=Math.cos(f*t),s=Math.sin(f*t)/f
    lift=target+e*(x*c+(vel+d*x)*s)
    vel=e*(vel*c-((d*d+f*f)*x+d*vel)*s)
    if(a.reduced||Math.abs(lift-target)+Math.abs(vel)*.015<.002){lift=target;vel=0}
    const h=Math.max(0,lift)
    pivot.position.z=h
    pivot.rotation.y=-h*.014
    pivot.rotation.x=h*.006
    sh.position.set(.41+.28*h,-.69-.39*h,.105)
    sh.scale.setScalar(1+h*.019)
    sh.material.opacity=.50-h*.046
    return true
  }
  sh.material.opacity=.5
  return {name:'Knight',type:'sticker',pivot,face,words,text,get reveal(){return reveal.value},find,tick,toggle,close,
    hover(v){hot=v},press(v){pressed=v},get open(){return !words.hidden}}
}
