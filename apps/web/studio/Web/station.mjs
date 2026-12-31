import * as T from 'three'
import {memoryDust} from './memory-dust.mjs'
import {memoryPlane,setMemoryInk} from './memory-plane.mjs'

const faceW=.060,faceH=.0315,lip=.00024
const stock=.00168,corner=.0018
const cartridges={
   columbia:{title:'116 Street Station',sub:'Columbia University',routes:'1'},
   union:{title:'14th Street',sub:'Union Square',routes:'LNQRW456'}
}
function weather(ctx,w,h){
   // Fine enamel pitting, old adhesive and rain tracks. Fixed in print space.
   let seed=11607
   function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
   const haze=(x,y,r,opacity)=>{
      const edge=ctx.createRadialGradient(x,y,0,x,y,r)
      edge.addColorStop(0,'rgba(188,182,162,'+opacity+')')
      edge.addColorStop(1,'rgba(165,166,160,0)')
      ctx.fillStyle=edge;ctx.fillRect(x-r,y-r,2*r,2*r)
   }
   haze(1280,790,560,.105);haze(1880,970,245,.09);haze(100,114,260,.033)
   for(let i=0;i<160;i++){
      const x=random()*w,y=random()*h
      const track=ctx.createLinearGradient(x,y,x,y+180)
      track.addColorStop(0,'rgba(205,205,189,.035)');track.addColorStop(1,'rgba(205,205,189,0)')
      ctx.fillStyle=track;ctx.fillRect(x,y,1+random()*5,180)
   }
   // A faint, incomplete rectangle left by a long-removed label.
   ctx.save();ctx.translate(1465,757);ctx.rotate(-.062)
   for(let i=0;i<3400;i++){
      const x=(random()-.5)*416,y=(random()-.5)*166
      const off=Math.min(208-Math.abs(x),83-Math.abs(y))
      if(off>8&&random()>.085)continue
      ctx.fillStyle='rgba(200,201,188,'+(.025+.085*random())+')'
      ctx.fillRect(x,y,1+random()*9,2+random()*6)
   }
   ctx.restore()
   for(let i=0;i<110;i++){
      const x=random()*w,y=random()*h,len=random()**3*125+8,lower=y>600
      ctx.beginPath();ctx.moveTo(x,y)
      ctx.lineTo(x+len,y+len*(random()-.5)*.85)
      ctx.lineWidth=.65+random()*2.3
      ctx.strokeStyle='rgba(202,199,185,'+(lower?.048+.14*random():.052)+')';ctx.stroke()
   }
   const pixels=ctx.getImageData(0,0,w,h),data=pixels.data
   for(let i=0;i<data.length;i+=4){
      if(random()>.08)continue
      const d=(random()+random()-1)*15
      for(let k=0;k<3;k++)data[i+k]+=d
   }
   ctx.putImageData(pixels,0,0)
   for(let i=0;i<3700;i++){
      let x=random()*w,y=random()*h
      const edge=i%5===0
      if(edge){const inset=random()**2*16
         if(i%3===0)x=i%2?inset:w-inset
         else y=i%2?inset:h-inset
      }
      const r=.5+random()**5*(edge?6:3.4)
      ctx.fillStyle=i%3?'rgba(193,191,176,'+(edge?.34:.18+.36*random())+')':'rgba(5,8,9,.38)'
      ctx.fillRect(x,y,r*1.2,r)
   }
}
export function stationFace(which){
   const sign=cartridges[which]
   if(!sign)throw Error('Unknown street sign')
   const ink=document.createElement('canvas')
   ink.width=1920;ink.height=1008
   const ctx=ink.getContext('2d',{alpha:false})
   ctx.fillStyle='#101113';ctx.fillRect(0,0,ink.width,ink.height)
   const label=(text,x,y,size,limit)=>{
      ctx.font='700 '+size+'px "Helvetica Neue",Arial,sans-serif'
      ctx.letterSpacing=(-size*.042)+'px'
      const m=ctx.measureText(text)
      const scale=Math.min(1,limit/m.width)
      ctx.save()
      ctx.translate(x,y);ctx.scale(scale,1)
      ctx.fillStyle='#f5f5f2'
      ctx.fillText(text,m.actualBoundingBoxLeft,0)
      ctx.restore()
   }
   ctx.fillStyle='#e7e7e2'
   ctx.fillRect(0,45,1920,16)
   const isUnion=which==='union'
   if(isUnion){
      label(sign.title,79,314,285,1764)
      label(sign.sub,79,586,285,1764)
   }else{
      label(sign.title,79,310,217,1762)
      label(sign.sub,79,533,215,1762)
   }
   // Sign-paint proportions, including the optical shift of the numeral one.
   const radius=isUnion?97:156,step=isUnion?223:0
   for(const [k,name] of [...sign.routes].entries()){
      const yellow='NQRW'.includes(name)
      ctx.fillStyle=name==='1'?'#ed3729':yellow?'#ffcf18':name==='L'?'#9ea1a5':'#00985c'
      const x=80+radius+k*step,y=isUnion?796:755
      ctx.beginPath();ctx.arc(x,y,radius,0,2*Math.PI);ctx.fill()
      ctx.fillStyle=yellow?'#111312':'#fafaf7'
      ctx.font='700 '+(radius*(name==='W'?1.33:name==='1'?1.58:1.47))+'px Arial,sans-serif'
      ctx.letterSpacing='0px'
      const m=ctx.measureText(name),cap=ctx.measureText('H')
      ctx.fillText(name,x+(m.actualBoundingBoxLeft-m.actualBoundingBoxRight)/2+(name==='1'?-4:0),
         y+cap.actualBoundingBoxAscent/2-(name==='Q'?4:0))
   }
   if(!isUnion)weather(ctx,ink.width,ink.height)
   const t=new T.CanvasTexture(ink)
   t.name='Enamel_'+which;t.anisotropy=8;t.colorSpace=T.SRGBColorSpace
   return t
}
export function station(which='columbia'){
   const path=new T.Shape(),w=faceW/2-lip,h=faceH/2-lip,r=corner-lip
   path.moveTo(-w+r,-h)
   path.lineTo(w-r,-h);path.absarc(w-r,-h+r,r,-Math.PI/2,0,false)
   path.lineTo(w,h-r);path.absarc(w-r,h-r,r,0,Math.PI/2,false)
   path.lineTo(-w+r,h);path.absarc(-w+r,h-r,r,Math.PI/2,Math.PI,false)
   path.lineTo(-w,-h+r);path.absarc(-w+r,-h+r,r,Math.PI,1.5*Math.PI,false)
   path.closePath()
   const geometry=new T.ExtrudeGeometry(path,{steps:1,depth:stock-2*lip,bevelEnabled:true,
      bevelSegments:4,curveSegments:10,bevelSize:lip,bevelThickness:lip})
   geometry.translate(0,0,lip)
   const {uv,position,normal}=geometry.attributes
   for(let i=0;i<position.count;i++){
      uv.setXY(i,position.getX(i)/(2*w)+.5,position.getY(i)/(2*h)+.5)
   }
   const face=new T.MeshPhysicalMaterial({map:stationFace(which),roughness:.55,metalness:.035,
      clearcoat:.32,clearcoatRoughness:.32,envMapIntensity:.68,toneMapped:false})
   face.name='Vitreous_Enamel'
   const metal=new T.MeshStandardMaterial({color:0x343538,metalness:.84,roughness:.33})
   metal.name='Blackened_Steel'
   const back=new T.MeshStandardMaterial({color:0x1c1d20,metalness:.48,roughness:.55})
   back.name='Plate_back'
   // Single contiguous metal part. Print on the outward face only.
   geometry.clearGroups()
   let first=0,last=-1
   for(let i=0;i<position.count;i+=3){
      const z=normal.getZ(i)+normal.getZ(i+1)+normal.getZ(i+2)
      const id=z>=2.999?0:z<=-2.999?2:1
      if(last!==id){
         if(i)geometry.addGroup(first,i-first,last)
         first=i;last=id
      }
   }
   geometry.addGroup(first,position.count-first,last)
   const plate=new T.Mesh(geometry,[face,metal,back])
   plate.name='Subway_Entrance'
   plate.position.set(.03415,.0755,-.003865)
   plate.userData={...cartridges[which],mm:[faceW*1000,faceH*1000,stock*1000]}
   return plate
}

export function bindStation(a,fx){
 const plate=station('columbia')
 a.root.add(plate)
 const baseZ=plate.position.z
 const canvas=document.createElement('canvas')
 canvas.width=1120;canvas.height=324
 const pen=canvas.getContext('2d')
 pen.textBaseline='middle';pen.textAlign='center';pen.fillStyle='#fff'
 const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8
 const reveal={value:0}
 const mat=new T.MeshBasicMaterial({map,transparent:true,depthTest:false,depthWrite:false,toneMapped:false})
 setMemoryInk(mat)
 mat.onBeforeCompile=s=>{
    s.uniforms.reveal=reveal
    s.fragmentShader='uniform float reveal;\n'+s.fragmentShader.replace('#include <map_fragment>',
     '#include <map_fragment>\n diffuseColor.a*=1.-smoothstep(reveal-.038,reveal+.015,vMapUv.x);')
 }
 const caption=new T.Mesh(new T.PlaneGeometry(1,324/1120),mat)
 caption.name='Columbia_Memory';caption.visible=false;caption.renderOrder=98
 caption.raycast=()=>{}
 const dust=memoryDust(a,caption,reveal,true)
 const placeTouch=memoryPlane(a,caption,plate,'station')
 function language(){
    dust.clear()
    const en=document.documentElement.lang==='en'
    const lines=en?['He spent six years','getting to know this city.']:['他花了6年的时光','去了解这座城市']
    caption.userData.text=lines.join(en?' ':'')
    pen.clearRect(0,0,canvas.width,canvas.height)
    pen.font='400 '+(en?80:121)+'px "SPACE Ink", "Microsoft YaHei", sans-serif'
    lines.forEach((line,j)=>{
       const y=en?111+j*103:94+j*136
       pen.fillText(line,560,y,1056)
    })
    map.needsUpdate=true
    if(caption.visible)a.invalidate()
 }
 language()
 window.addEventListener('studio-language',language)
 a.root.add(caption)
 const shadowCanvas=document.createElement('canvas')
 shadowCanvas.width=384;shadowCanvas.height=212
 const ink=shadowCanvas.getContext('2d')
 ink.filter='blur(7px)';ink.fillStyle='#121417';ink.beginPath()
 ink.roundRect(12,12,360,189,11);ink.fill()
 const shade=new T.Mesh(new T.PlaneGeometry(.064,.0353),new T.MeshBasicMaterial({
    map:new T.CanvasTexture(shadowCanvas),transparent:true,depthWrite:false,toneMapped:false,opacity:.18}))
 shade.position.copy(plate.position);shade.position.y-=.00072;shade.position.z+=.000007
 a.root.add(shade)
 const rest=new T.Mesh(plate.geometry,plate.material)
 rest.position.copy(plate.position);rest.updateMatrixWorld()
 let selected=false,down=false,lift=0,velocity=0,at=0,mode=''
 function layout(){
    // At close range the second line fits on the unused glass above the sockets.
    const [w,h]=a.size
    mode=[a.pose,w,h].join()
    const close=['hub','browse','macro'].includes(a.pose)
    if(close){
       caption.position.set(.03415,.042,-.0015)
       caption.scale.setScalar(.064)
    }else{
       const mobile=w/h<.96
       if(mobile){
          const {cam,distance}=a.cam.reference(),depth=.85*distance
          const pos=caption.position.set(.0,-.545,0).unproject(cam).sub(cam.position)
          pos.multiplyScalar(depth/pos.dot(cam.getWorldDirection(new T.Vector3()))).add(cam.position)
          caption.scale.setScalar(.49*w/h*2*Math.tan(cam.fov*Math.PI/360)*depth)
       }else{
          caption.position.set(-.282,.152,.072)
          caption.scale.setScalar(.19)
       }
    }
    caption.updateMatrixWorld()
 }
 function hit(ray){
    if(ray.ray.direction.z>=0)return
    const p=ray.intersectObject(plate,false)[0]||ray.intersectObject(rest,false)[0]
    if(p)return {id:'station',d:p.distance}
 }
 function hover(k){selected=k}
 function press(k){down=k}
 function toggle(){
    if(caption.visible)return close()
    if(a.turnCabinet)placeTouch()
    else layout()
    at=performance.now();reveal.value=a.reduced?1.06:0
    caption.visible=true;a.invalidate();fx.play('touch',{gain:.55,pan:-.32})
 }
 function close(){
    if(!caption.visible)return false
    dust.release()
    caption.visible=false;a.invalidate();return true
 }
 function tick(now,dt){
    let dirty=dust.tick(now)
    const target=down?.00032:selected?.0028:0
    if(lift!==target||velocity){
       const t=Math.min(dt,.09),z=lift-target,b=(velocity+16*z)/25
       const c=Math.cos(25*t),s=Math.sin(25*t),decay=Math.exp(-16*t)
       lift=target+decay*(z*c+b*s)
       velocity=decay*(25*(b*c-z*s)-16*(z*c+b*s))
       if(a.reduced||Math.abs(lift-target)+Math.abs(velocity)/25<.000002){lift=target;velocity=0}
       plate.position.z=baseZ+Math.max(0,lift)
       shade.position.y=.07478-.45*lift;shade.material.opacity=.18-22*lift
       dirty=true
    }
    if(caption.visible){
       if(a.turnCabinet){if(placeTouch())dirty=true}
       else if(mode!==[a.pose,...a.size].join()){layout();dirty=true}
       if(reveal.value<1.06){
          reveal.value=1.06*T.MathUtils.smoothstep(now-at,0,685)
          dirty=true
       }
    }
    return dirty
 }
 return {plate,caption,hover,press,toggle,close,tick,hit}
}
