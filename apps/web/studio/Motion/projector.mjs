import {Vector3} from 'three'
import {sampleField} from './card.mjs'

const clip=(x,a=0,b=1)=>Math.min(b,Math.max(a,x))
const ease=x=>clip(x)**2*(3-2*clip(x))
const family='"SPACE Ink","Helvetica Neue",Helvetica,Arial,"Microsoft YaHei","PingFang SC",sans-serif'
const W=800,H=160
export function projector(a,hand,screen){
  const host=a.canvas.parentElement
  const light=document.createElement('canvas')
  light.style.cssText='position:absolute;inset:0;width:100%;height:100%;z-index:4;pointer-events:none'
  light.setAttribute('aria-hidden','true')
  const ctx=light.getContext('2d')
  const mask=document.createElement('canvas')
  mask.width=W;mask.height=H
  const pen=mask.getContext('2d',{willReadFrequently:true})
  const input=document.createElement('input')
  input.type='text';input.maxLength=64
  const language=()=>input.setAttribute('aria-label',document.documentElement.lang==='en'
    ?'Enter a name or phrase. Press Enter to generate the design or Esc to cancel.'
    :'输入名字或短语，按回车生成图案，按 Esc 取消')
  language()
  window.addEventListener('studio-language',language)
  input.autocomplete='off';input.spellcheck=false;input.enterKeyHint='done'
  input.autocapitalize='off'
  input.style.cssText=`position:absolute;left:0;top:0;width:${W}px;height:${H}px;z-index:5;
    transform-origin:0 0;outline:none;appearance:none;border:none;box-shadow:none;
    caret-color:rgba(25,25,24,.42);padding:0;text-align:left;background:transparent;
    color:#1b1b1a;text-shadow:none;font-synthesis:none;font-variant-ligatures:contextual;letter-spacing:0;cursor:inherit;line-height:${H}px`
  input.hidden=light.hidden=true
  host.append(light,input)
  const origin=new Vector3(...screen.planeGLB)
  let phase='off',start=0,composing=false,particles=[],fontSize=106
  let pose=null
  function size(){
    pen.font='400 106px '+family
    fontSize=Math.min(106,106*(W-16)/Math.max(1,pen.measureText(input.value).width))
    pen.font='400 '+fontSize+'px '+family
    input.style.caretColor=input.value?'rgba(25,25,24,.46)':'transparent'
    input.style.font=pen.font
    input.style.lineHeight=H+'px'
  }
  document.fonts.addEventListener('loadingdone',size)
  function cancel(){
    phase='off';input.hidden=light.hidden=true;composing=false
    input.blur();input.value='';particles=[]
    light.width=light.height=1
  }
  function open(){
    if(phase==='edit'){input.focus({preventScroll:true});return}
    phase='edit';start=performance.now()
    input.value='';input.hidden=false;light.hidden=true
    size();tick(start);input.focus({preventScroll:true})
  }
  function submit(){
    if(phase!=='edit'||composing||!input.value.trim())return false
    const commit=input.value.trim().normalize('NFC')
    if(a.reduced){hand.setText(commit);cancel();return true}
    size()
    pen.clearRect(0,0,W,H)
    pen.textAlign='left';pen.textBaseline='middle';pen.fillStyle='#fff'
    pen.fillText(input.value,0,H/2)
    const alpha=pen.getImageData(0,0,W,H).data,lit=[]
    for(let i=0;i<W*H;i++)if(alpha[4*i+3]>94)lit.push(i)
    if(!lit.length){hand.setText(commit);cancel();return true}
    const dest=[]
    sampleField(commit,.2,(i,j,ink,r)=>{
      if(r>.105)dest.push([(i-29.5)*.001246,(14.5-j)*.001246,'#'+ink.toString(16).padStart(6,'0')])
    })
    let seed=733
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
    // Stratified selection keeps thin CJK strokes intact without exploding the particle count.
    const stride=Math.max(1,lit.length/1450)
    particles=[]
    for(let n=0;n<lit.length;n+=stride){
      const ix=lit[Math.min(lit.length-1,Math.floor(n+rand()*stride))]
      const x=ix%W,y=Math.floor(ix/W)
      const d=dest[Math.floor(rand()*dest.length)]
      particles.push({x,y,dx:d[0],dy:d[1],ink:d[2],
        lag:.23*(1-x/W)+.17*rand(),duration:.56+.24*rand(),
        orbit:rand()*6.2832,reach:.035+.13*rand(),r:.7+rand()**3*1.8})
    }
    phase='flight';start=performance.now()
    hand.setText(commit,.6)
    light.hidden=false;input.hidden=true;input.blur()
    return true
  }
  input.addEventListener('input',size)
  input.addEventListener('compositionstart',()=>{composing=true})
  input.addEventListener('compositionend',()=>{composing=false;size()})
  input.addEventListener('keydown',e=>{
    e.stopPropagation()
    if(e.isComposing||composing||e.keyCode===229)return
    if(e.key==='Escape'){e.preventDefault();cancel()}
    else if(e.key==='Enter'){e.preventDefault();if(!e.repeat)submit()}
  })
  input.addEventListener('blur',()=>{if(phase==='edit')cancel()})
  const escape=e=>{if(phase==='flight'&&e.key==='Escape'){e.preventDefault();e.stopPropagation();cancel()}}
  document.addEventListener('keydown',escape,true)
  document.addEventListener('shot',cancel)
  function locate(now,w,h){
    const vw=w
    const left=0
    const vec=origin.clone().add(a.root.position)
    const [tx,ty]=a.project(vec)
    const [bx,by]=a.project(vec.clone().add(new Vector3(.037,0,0)))
    const [cx,cy]=a.project(vec.clone().add(new Vector3(0,.018,0)))
    // Extend the display's XY plane, including its vanishing points. The
    // projected columns stay upright under yaw, and get wider towards the eye.
    const rear=a.project(vec.clone().add(new Vector3(.054,0,-.125)))
    const edge=a.project(vec.clone().add(new Vector3(.072,0,0)))
    const startX=clip(Math.max(edge[0],rear[0])+14,left+16,left+vw-Math.min(vw*.30,Math.max(176,vw*.165)))
    const endX=Math.min(left+vw-29,startX+Math.min(545,h*.5,vw*.38))
    const cameraDepth=vec.clone().applyMatrix4(a.camera.matrixWorldInverse).z
    const inv=a.camera.matrixWorldInverse.elements
    const px=inv[2]/cameraDepth,py=-inv[6]/cameraDepth
    const dx=(bx-tx)/.037,dy=(by-ty)/.037,ux=(cx-tx)/.018,uy=(cy-ty)/.018
    const ax=dx*(1+.037*px),ay=dy*(1+.037*px)
    const vx=-ux*(1-.018*py),vy=-uy*(1-.018*py)
    const span=endX-startX
    const slope=clip(ay/Math.max(1,ax),-.64,.64)
    const startY=clip(ty+(startX-tx)*slope,68+Math.max(0,-slope*span),h-94-Math.max(0,slope*span))
    const depth=Math.max(.23,1-px*(startX-tx)/Math.max(1,ax))
    const skew=clip(px*span/Math.max(1,ax*depth-px*span),-.36,.36)
    const g=skew/W,sx=span*(1+skew)/W
    const unitX=Math.max(1,Math.hypot(ax,ay)*depth)
    const unitY=Math.max(1,Math.hypot(vx-py*(startX-tx),vy-py*(startY-ty)))
    const sy=Math.min(Math.abs(sx)/unitX,.54/unitY,1.44*span/W/unitY)
    const j=py*sy
    const A=sx+startX*g,B=sx*slope+startY*g
    const C=(vx+py*tx)*sy,D=(vy+py*ty)*sy
    const E=startX-C*H/2,F=startY-D*H/2,G=1-j*H/2
    input.style.transform='matrix3d('+[A,B,0,g,C,D,0,j,0,0,1,0,E,F,0,G].join(',')+')'
    input.style.opacity=a.reduced?1:ease((now-start)/128)
    const map=(u,v)=>[(A*u+C*v+E)/(g*u+j*v+G),(B*u+D*v+F)/(g*u+j*v+G)]
    return {tx,ty,width:span,map,dx,dy,ux,uy}
  }
  function fly(elapsed){
    const {tx,ty,map,width,dx,dy,ux,uy}=pose
    for(const p of particles){
      const u=clip((elapsed-p.lag)/p.duration)
      if(u===1)continue
      const [sx,sy]=map(p.x,p.y)
      const f=ease(u),q=Math.sin(u*Math.PI)
      const swirl=p.orbit+u*4.8
      const radius=q*width*p.reach
      const x=sx+(tx+p.dx*dx+p.dy*ux-sx)*f+radius*Math.cos(swirl)
      const y=sy+(ty+p.dx*dy+p.dy*uy-sy)*f+radius*(.59*Math.sin(swirl)-.73)
      const r=p.r*clip(width/400,.72,1.4)*(1+.34*q)
      ctx.fillStyle=u>.34?p.ink:'#191918'
      ctx.globalAlpha=1-ease((u-.8)*5)
      ctx.fillRect(x-r*.5,y-r*.5,r,r)
      if(q>.12&&p.r>1.4){
        const tail=.024*q
        const vx=(tx+p.dx*dx+p.dy*ux-sx)*6*u*(1-u)
          +Math.PI*Math.cos(Math.PI*u)*width*p.reach*Math.cos(swirl)-radius*4.8*Math.sin(swirl)
        const vy=(ty+p.dx*dy+p.dy*uy-sy)*6*u*(1-u)
          +Math.PI*Math.cos(Math.PI*u)*width*p.reach*(.59*Math.sin(swirl)-.73)+radius*2.832*Math.cos(swirl)
        ctx.globalAlpha*=.37
        ctx.strokeStyle=ctx.fillStyle;ctx.lineWidth=.66*r
        ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-vx*tail,y-vy*tail);ctx.stroke()
      }
      if(p.r>1.65){
        ctx.globalAlpha*=.22
        ctx.fillRect(x-r*1.4,y-r*1.4,r*2.8,r*2.8)
      }
    }
    ctx.globalAlpha=1
  }
  function tick(now){
    if(phase==='off')return
    const [w,h]=a.size
    pose=locate(now,w,h)
    if(phase==='edit'&&input.value){light.hidden=true;return}
    light.hidden=false
    const ratio=Math.min(2,window.devicePixelRatio||1)
    if(light.width!==Math.round(w*ratio)||light.height!==Math.round(h*ratio)){
      light.width=Math.round(w*ratio);light.height=Math.round(h*ratio)
    }
    ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,w,h)
    const t=Math.max(0,(now-start)*.001)
    if(phase==='edit'){
      const [x0,y0]=pose.map(0,36),[x1,y1]=pose.map(0,124)
      ctx.strokeStyle='rgba(22,24,22,'+(a.reduced?.37:.35+.16*Math.cos(t*5))+')'
      ctx.lineWidth=1.28;ctx.beginPath();ctx.moveTo(x0,y0);ctx.lineTo(x1,y1);ctx.stroke()
      return
    }
    if(t>1.2)cancel()
    else fly(t)
  }
  return {open,submit,cancel,tick,input,
    get editing(){return phase==='edit'},get active(){return phase!=='off'},
    dispose(){
      cancel();document.removeEventListener('shot',cancel)
      document.removeEventListener('keydown',escape,true)
      document.fonts.removeEventListener('loadingdone',size)
      window.removeEventListener('studio-language',language)
      light.remove();input.remove()
    }}
}
