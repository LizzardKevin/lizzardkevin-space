import {bindMusicLabel} from '../Controls/Glass/Source/music-label.mjs'
import {acrylicKey,keySpill} from '../Controls/Glass/Source/key-optics.mjs'
import {bindDirection} from '../Controls/Glass/Source/direction.mjs'
import {bindButton} from '../Controls/Glass/Source/button-motion.mjs'
import * as THREE from 'three'
import {drawCard,field} from './card.mjs'
import {bindEmitters} from './emitters.mjs'
import {media,imprint,palette,mediumCounts,slotOffsets,sourceForSlot,occupiedIndex,
        mediaRows,nextSource,hasSideB,mediaBrightness,keyMask,keyDisplay} from './graphics.mjs'
export {media,imprint,palette}
export const algorithms=['Pure Field','Grain','ASCII','Dither','Halftone','Sparkle','Liquid','Mosaic','Chroma']
export const nodes=['Q_Knob1','Q_Knob2','Q_Knob3','T_Confirm','K_Dial','K_Play','K_Next']
export function targetOf(obj){for(let o=obj;o;o=o.parent)if(nodes.includes(o.name))return o.name}
export function artwork(text,algorithm=0,time=0){
  const canvas=document.createElement('canvas')
  canvas.width=1200;canvas.height=600
  return drawCard(canvas,{text,algorithm,time})
}
const wrap=(i,n)=>((i%n)+n)%n
const ease=x=>1-(1-x)**3
// All local graphics, detents and contact springs share a single clock.
export function bindControls(root,{desk,invalidate=()=>{},onPrint,onMedia,text='SPACE',source=0,item=0,skin=2}={}){
  const find=name=>root.getObjectByName(name)
  const parts=Object.fromEntries(nodes.map(n=>[n,find(n)]))
  const initial=field(text),history=[]
  if(!mediumCounts[source])source=0
  item=wrap(item,mediumCounts[source])
  const state={text:initial.name,algorithm:initial.algorithm,kind:initial.kind,historyCount:0,rarity:initial.rarity,seed:initial.seed,source,item,playing:false,occupied:[-1,-1,-1],opened:false,preview:0,skin,time:0}
  let index=0
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
  const oldQ=document.createElement('canvas')
  oldQ.width=640;oldQ.height=420
  let qMode='',qStart=-1,qHover=null,previewURL=null
  const disposers=[],ticks=new Map(),buttons=new Map(),angles={}
  const music=bindMusicLabel(root,invalidate,reduced,desk)
  disposers.push(music.dispose)
  const startTime=performance.now()
  let imageSerial=0,raf=0,dead=false,active=null,lastT=-Infinity,lastQ=-Infinity,previewImage=null,previewShown=false
  function animate(key,ms,run){
    const start=performance.now()
    ticks.set(key,t=>{const p=THREE.MathUtils.clamp((t-start)/ms,0,1);run(p);return p<1})
  }
  for(const tag of ['T','Q','K']){
    const group=find(tag+'_Display')
    for(const n of group.children)if(/^[QTK]_(Lines|Pixels)_/.test(n.name)){
      const v=n.visible;n.visible=false;disposers.push(()=>{n.visible=v})
    }
  }
  function plane(tag,w,h,pw,ph){
    const group=find(tag+'_Display')
    const c=document.createElement('canvas');c.width=pw;c.height=ph
    const ctx=c.getContext('2d'),tex=new THREE.CanvasTexture(c)
    tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4
    const masked=tag!=='Q'
    const mat=new THREE.MeshBasicMaterial({map:tex,toneMapped:false,transparent:masked,depthWrite:!masked})
    const face=new THREE.Mesh(new THREE.PlaneGeometry(w/1000,h/1000),mat)
    face.position.z=.000022;face.name=tag+'_Live'
    if(masked)face.renderOrder=12
    group.add(face)
    disposers.push(()=>{face.removeFromParent();face.geometry.dispose();mat.dispose();tex.dispose()})
    return {ctx,tex,face}
  }
  const q=plane('Q',56.192,36.876,640,420),k=plane('K',10.8,49.932,144,640)
  const t=bindEmitters(find('T_Display'),find('T_MachinedPlate'))
  disposers.push(t.dispose)
  function setSkin(v){
    state.skin=Number(v?.skin??v)===1?1:2
    t.setSkin(state.skin)
  }
  // Keycaps, screens and stems travel together. Only the pixels under the lens change.
  function bindKeyDisplay(name){
    const {display}=parts[name].userData
    const cap=find(display.cap),panel=find(display.node),standin=find(display.matrix)
    const saved=[cap.material,panel.material,standin.visible]
    const {columns,rows,pitchMM,emitterMM}=keyDisplay
    const c=document.createElement('canvas')
    const step=12
    c.width=columns*step;c.height=rows*step
    const ctx=c.getContext('2d'),tex=new THREE.CanvasTexture(c)
    tex.colorSpace=THREE.SRGBColorSpace
    tex.anisotropy=4
    const material=new THREE.ShaderMaterial({
      name:'K_KeyPanel',toneMapped:false,
      uniforms:{matrixImage:{value:tex},extent:{value:new THREE.Vector2(columns*pitchMM*.001,rows*pitchMM*.001)},brightness:{value:1}},
      vertexShader:`varying vec2 coord;
        varying float front;
        uniform vec2 extent;
        void main(){
          coord=vec2(-position.z,position.y)/extent+.5;
          front=clamp(normal.x,0.,1.);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:`varying vec2 coord;
        varying float front;
        uniform sampler2D matrixImage;
        uniform float brightness;
        void main(){
          float pixel=texture2D(matrixImage,coord).r;
          vec3 diffuser=vec3(2.35,2.46,2.60)*brightness*(.62+.38*front);
          gl_FragColor=vec4(mix(diffuser,vec3(.003,.004,.005),smoothstep(.05,.57,pixel)),1.);
          #include <colorspace_fragment>
        }`
    })
    const shell=acrylicKey(parts[name].userData,material)
    disposers.push(keySpill(parts[name].parent,parts[name].userData,material))
    const masks=display.states.map(keyMask)
    const dot=step*emitterMM/pitchMM,margin=(step-dot)*.5
    function paint(index=0,offset=0){
      ctx.fillStyle='#000';ctx.fillRect(0,0,c.width,c.height)
      ctx.fillStyle='#fff'
      ctx.beginPath()
      for(const [x,y] of masks[index]){
        ctx.roundRect((x+offset)*step+margin,y*step+margin,dot,dot,1.8)
      }
      ctx.fill()
      tex.needsUpdate=true
    }
    standin.visible=false
    cap.material=shell;panel.material=material
    paint()
    disposers.push(()=>{
      cap.material=saved[0];panel.material=saved[1];standin.visible=saved[2]
      shell.dispose();material.dispose();tex.dispose()
    })
    return {
      contact(up,down){material.uniforms.brightness.value=1+.44*up-.52*down},
      // Swap on the transport state change. Crossfading would light both glyphs at once.
      playing(on){paint(Number(on))},
      advance(){
        if(reduced)return
        let last=0
        animate(name+'Display',215,p=>{
          const shift=Math.round(3*Math.sin(p*Math.PI)*(1-.28*p))
          if(shift!==last){paint(0,shift);last=shift}
        })
      }
    }
  }
  const displays={K_Play:bindKeyDisplay('K_Play'),K_Next:bindKeyDisplay('K_Next')}
  function setPlaying(value,title=''){
    const playing=Boolean(value)
    dialLight.setTrack(playing?title:'')
    if(playing===state.playing)return
    state.playing=playing
    displays.K_Play.playing(playing)
    invalidate()
  }
  function setOccupied(indices){
    const next=mediumCounts.map((_,i)=>occupiedIndex(i,indices[i]))
    if(next.every((value,i)=>value===state.occupied[i]))return
    state.occupied=next
    showMedia((performance.now()-startTime)*.001);invalidate()
  }
  const sample=document.createElement('canvas')
  sample.width=42;sample.height=32
  const sampler=sample.getContext('2d')
  function showPreview(ctx,time){
    const variant=state.preview
    if(previewImage&&(previewImage.complete??true)&&(previewImage.naturalWidth??previewImage.width??previewImage.videoWidth)){
      const w=previewImage.naturalWidth||previewImage.videoWidth||previewImage.width
      const h=previewImage.naturalHeight||previewImage.videoHeight||previewImage.height
      const scale=Math.max(42/w,32/h)*[1,1.66,2.15][variant]
      const pan=[.5,.25,.8][variant]
      sampler.drawImage(previewImage,(42-w*scale)*pan,(32-h*scale)*.5,w*scale,h*scale)
      ctx.imageSmoothingEnabled=false;ctx.drawImage(sample,175,22,450,340)
    }else{
      // The three contacts chase while the selected local thumbnail decodes.
      for(let i=0;i<3;i++){
        ctx.fillStyle=i===Math.floor(time*6)%3?'#fff':'#636970'
        ctx.fillRect(335+i*54,181,34,34)
      }
    }
    const count=mediumCounts[state.source]
    if(count>1)for(let i=0;i<count;i++){ctx.fillStyle=i===variant?'#fff':'#636970';ctx.fillRect(331+47*i,379,33,9)}
  }
  function showMedia(time){
    const ctx=q.ctx
    const src=qHover?.source??state.source,item=qHover?.item??state.item
    const opened=(src===state.source&&item===state.item)&&(previewShown||state.opened)
    const preview=src!==0&&opened&&previewShown
    const key=[src,item,opened,state.preview,previewShown,!!previewImage,...state.occupied].join(':')
    if(qMode!==key){
      if(qMode&&!reduced){oldQ.getContext('2d').drawImage(ctx.canvas,0,0);qStart=time}
      qMode=key
    }
    ctx.fillStyle='#101216';ctx.fillRect(0,0,640,420)
    for(const [i,j,c] of media(src,item,reduced?0:time,opened,state.occupied)){
      if(preview&&i>17)continue
      ctx.fillStyle=mediaBrightness[c];ctx.fillRect(i*10+1,j*10+1,8.7,8.7)
    }
    if(preview)showPreview(ctx,time)
    else if(src===0&&opened){
      const a=reduced?0:time*2.3
      ctx.fillStyle='#fff';ctx.fillRect(117+38*Math.cos(a),mediaRows[0]*10-1+38*Math.sin(a),13,13)
    }
    if(time-qStart<.225){
      const p=THREE.MathUtils.clamp((time-qStart)/.225,0,1)
      ctx.globalAlpha=(1-p)**2
      ctx.drawImage(oldQ,0,Math.round(-28*p))
      ctx.globalAlpha=1
    }
    q.tex.needsUpdate=true
  }
  let releaseAt=0
  function showLabel(time){
    state.time=Math.max(0,time-releaseAt)
    if(time>=releaseAt)t.update(state.text,state.time,reduced)
  }
  const dialLight=bindDirection(k,reduced,invalidate)
  const {sweep,setLineBase}=dialLight
  function setText(value,delay=0){
    const recipe=field(value)
    if(!recipe.name)return
    index=history.indexOf(recipe.name)
    if(index<0)index=history.push(recipe.name)-1
    const time=(performance.now()-startTime)*.001
    Object.assign(state,{text:recipe.name,algorithm:recipe.algorithm,kind:recipe.kind,historyCount:history.length,rarity:recipe.rarity,seed:recipe.seed})
    releaseAt=time+(reduced?0:delay)
    showLabel(time);invalidate()
  }
  // The detents now recall earlier signatures in this tab, never a re-roll.
  function recall(direction){
    if(history.length>1)setText(history[wrap(index+direction,history.length)])
  }
  function setMedia(src,index,opened=false){
    const source=wrap(src,mediumCounts.length)
    if(!mediumCounts[source])return
    qHover=null
    const item=wrap(index,mediumCounts[source])
    if(source!==state.source||item!==state.item){state.preview=0;previewImage=null;previewURL=null;imageSerial++;previewShown=false}
    if(state.opened&&!opened)previewShown=false
    Object.assign(state,{source,item,opened})
    showMedia((performance.now()-startTime)*.001);invalidate();onMedia?.({...state})
  }
  function hoverMedia(slot){
    const source=sourceForSlot(slot)
    if(source<0)slot=-1
    if((qHover?.slot??-1)===slot)return
    qHover=slot>=0?{source,item:slot-slotOffsets[source],slot}:null
    showMedia((performance.now()-startTime)*.001);invalidate()
  }
  function setPreview(index,image){
    const count=state.source?mediumCounts[state.source]:hasSideB(state.item)?2:1
    state.preview=wrap(index==='B'?1:index==='A'?0:Number(index),count)
    previewShown=true
    if(typeof image==='string'){
      if(previewURL!==image){
        previewURL=image;previewImage=null
        const serial=++imageSerial
        const bitmap=new Image();bitmap.crossOrigin='anonymous'
        bitmap.onload=()=>{if(!dead&&serial===imageSerial){previewImage=bitmap;showMedia((performance.now()-startTime)*.001);invalidate()}}
        bitmap.src=image
      }
    }else if(image!==undefined){imageSerial++;previewImage=image;previewURL=null}
    showMedia((performance.now()-startTime)*.001);invalidate()
  }
  let dialTarget=parts.K_Dial.rotation.x
  function turn(direction=1){
    const dir=Math.sign(direction)||1
    const o=parts.K_Dial,angle=o.rotation.x
    const now=performance.now()
    dialLight.pulse(dir,now)
    dialTarget-=dir*Math.PI/12
    if(reduced){o.rotation.x=dialTarget;invalidate();return}
    animate('dial',130,p=>{
      o.rotation.x=angle+(dialTarget-angle)*(1-(1-p)**3)
    })
  }
  function hover(name){
    music.hover(name==='musicLabel')
    const next=buttons.get(name)
    if(active===next)return
    active?.hover(false)
    active=next
    active?.hover(true)
    invalidate()
  }
  for(const [id,o] of Object.entries(parts)){
    const rotation=o.rotation.clone()
    angles[id]=rotation.z
    let paint=displays[id]?.contact
    if(id==='K_Dial'){
      // The brushed metal colour is recalculated by the material controls.
      const rim=find('K_KnobFace').material.emissive,base=rim.clone()
      paint=up=>rim.copy(base).addScalar(.17*up)
    }else if(!paint){
      const face=find(id+(id==='T_Confirm'?'Cap':'_Face'))
      // The two white selectors share the factory material with other parts.
      if(id==='Q_Knob1'||id==='Q_Knob2'){
        const shared=face.material,local=shared.clone()
        face.material=local
        disposers.push(()=>{face.material=shared;local.dispose()})
      }
      const color=face.material.color,base=color.clone()
      paint=(up,down)=>color.copy(base).multiplyScalar(1+.35*up-.32*down)
    }
    const button=bindButton(o,reduced,paint)
    buttons.set(id,button)
    disposers.push(()=>{button.dispose();o.rotation.copy(rotation)})
  }
  function depress(name,on){
    const button=buttons.get(name)
    if(!button)return
    button.depress(on,performance.now()*.001)
    invalidate()
  }
  function feedback(name,direction=1,press=true){
    if(name==='K_Dial')return turn(direction)
    const button=buttons.get(name)
    if(!button)return
    if(name==='K_Next'&&press)displays.K_Next.advance()
    if(press)button.pulse(performance.now()*.001)
    if((name==='Q_Knob1'||name==='Q_Knob2')&&!press){
      const o=parts[name],before=o.rotation.z
      angles[name]-=(direction<0?-1:1)*.53
      if(reduced){o.rotation.z=angles[name];invalidate();return}
      animate(name,164,p=>{o.rotation.z=before+(angles[name]-before)*ease(p)})
    }
  }
  function contacts(now,dt){
    let dirty=false
    for(const button of buttons.values())if(button.tick(now*.001,dt))dirty=true
    return dirty
  }
  // The axles are embedded in world space in the source file. Retain that origin while rotating.
  const rollers=[['T_Platen1',29,318.34,3.4],['T_Platen2',29,325.66,-3.4],['T_LabelStock',102,346,-23.87],['T_Spool',102,346,-23.87],['T_FlangeL',102,346,-23.87],['T_FlangeR',102,346,-23.87]].map(([id,y,z,r])=>{
    const o=find(id),origin=new THREE.Vector3(0,z*.001,-y*.001),original=o.position.clone(),angle=o.rotation.x
    disposers.push(()=>{o.position.copy(original);o.rotation.x=angle})
    return {o,origin,r}
  })
  let feed=0,goal=0
  function feedPaper(){
    const before=feed;goal+=38
    animate('feed',590,p=>{
      feed=before+(goal-before)*p*p*(3-2*p)
      for(const {o,origin,r} of rollers){
        o.rotation.x=feed/r;o.position.copy(origin).applyQuaternion(o.quaternion).negate().add(origin)
      }
    })
  }
  let releasePaper=()=>{}
  function print(){
    const c=artwork(state.text,state.algorithm,state.time)
    feedPaper()
    if(onPrint){onPrint(c,{...state});return c}
    releasePaper()
    const group=find('T_Outlet'),tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace
    const mat=new THREE.MeshBasicMaterial({map:tex,side:THREE.DoubleSide,toneMapped:false})
    const geo=new THREE.PlaneGeometry(.076,.038,1,30),sheet=new THREE.Mesh(geo,mat)
    sheet.name='T_PrintedLabel';group.add(sheet)
    const pos=geo.attributes.position
    sheet.frustumCulled=false
    releasePaper=()=>{sheet.removeFromParent();tex.dispose();geo.dispose();mat.dispose()}
    animate('paper',590,p=>{
      for(let j=0;j<=30;j++){
        const d=j/30*p*.038
        for(let i=0;i<2;i++){
          const ix=2*j+i
          pos.setY(ix,-d*d*16);pos.setZ(ix,.00018+d-.18*d*p*j/30)
          geo.attributes.uv.setY(ix,p*(1-j/30))
        }
      }
      pos.needsUpdate=true;geo.attributes.uv.needsUpdate=true
    })
    return c
  }
  function activate(name,direction=1,press=true){
    if(!parts[name])return
    const dir=direction<0?-1:1
    feedback(name,dir,press)
    if(name==='T_Confirm')return print()
    if(name==='Q_Knob1')setMedia(nextSource(state.source,dir),0)
    if(name==='Q_Knob2'&&mediumCounts[state.source]>1)setMedia(state.source,state.item+dir)
  }
  let last=startTime
  function loop(now){
    if(dead)return
    const dt=Math.max(.001,Math.min(.07,(now-last)*.001));last=now
    let dirty=contacts(now,dt)
    if(music.tick(now,dt))dirty=true
    for(const [id,tick] of ticks){if(!tick(now))ticks.delete(id);dirty=true}
    const time=(now-startTime)*.001
    if(dialLight.tick(now))dirty=true
    if(now-lastT>=32){lastT=now;showLabel(time);dirty=true}
    if(time-qStart<.25||((state.opened||previewShown)&&!qHover&&!reduced&&now-lastQ>=88)){lastQ=now;showMedia(time);dirty=true}
    if(dirty)invalidate()
    raf=requestAnimationFrame(loop)
  }
  setSkin(skin);showMedia(0);showLabel(0);sweep();invalidate();raf=requestAnimationFrame(loop)
  return {state,parts,musicHit:music.hit,toggleMusic:music.toggle,closeMusic:music.close,activate,setText,recall,screen:t.screen,setMedia,setOccupied,setPlaying,hoverMedia,setPreview,setSkin,setLineBase,hover,depress,feedback,turn,print,dispose(){
    dead=true;cancelAnimationFrame(raf);ticks.clear();releasePaper();for(const fn of disposers)fn()
  }}
}
