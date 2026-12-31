import * as T from 'three'

// The artwork is built at print resolution, independent of system fonts.
const paper='#fff9e9', graphite='#182127', orange='#ff702e'
function printSticker(){
  const canvas=document.createElement('canvas')
  canvas.width=1536;canvas.height=216
  const c=canvas.getContext('2d')
  c.scale(2,2)
  const fill=(color,x,y,w,h,r=0)=>{
    c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=color;c.fill()
  }
  const draw=(path,color)=>{
    c.fillStyle=color;c.fill(new Path2D(path),'evenodd')
  }
  // A roll-fed printer and a perforated claim stub on opposite ends.
  fill(paper,0,0,768,108,14)
  c.clip()
  fill(orange,0,0,120,108)
  fill(graphite,21,34,78,43,7)
  fill(paper,35,14,50,25,2)
  fill(orange,84,44,8,7,3)
  fill(graphite,32,58,56,25,3)
  fill(paper,37,61,46,33,2)
  fill(graphite,43,68,34,5)
  fill(graphite,43,78,19,5)
  const glyphs={
    I:'M0 0H48V14H33V58H48V72H0V58H15V14H0Z',
    D:'M0 0H40L56 16V56L40 72H0ZM17 15V57H33L39 51V21L33 15Z',
    P:'M0 0H42L54 12V37L42 49H17V72H0ZM17 15V34H34L37 31V18L34 15Z',
    R:'M0 0H42L54 12V35L45 44L59 72H40L28 47H17V72H0ZM17 15V32H34L37 29V18L34 15Z',
    N:'M0 0H17L40 40V0H56V72H39L16 32V72H0Z',
    T:'M0 0H56V16H37V72H19V16H0Z',
    E:'M0 0H50V15H17V28H45V43H17V57H50V72H0Z'
  }
  let x=141
  for(const ch of 'ID PRINTER'){
    if(ch===' '){x+=19;continue}
    c.save();c.translate(x,20);c.scale(.914,1)
    draw(glyphs[ch],graphite)
    c.restore()
    x+=({I:48,E:50,R:59,P:54}[ch]||56)*.914+8
  }
  for(let y=15;y<99;y+=13)fill('#788282',684,y,2.5,6)
  for(const [u,w] of [[704,5],[714,10],[729,4],[737,6]])fill(graphite,u,20,w,68)
  fill(orange,751,0,19,108)
  c.globalCompositeOperation='destination-out'
  for(const y of [0,108]){c.beginPath();c.arc(685,y,9,0,Math.PI*2);c.fill()}
  const tex=new T.CanvasTexture(canvas)
  tex.colorSpace=T.SRGBColorSpace
  tex.anisotropy=4
  return tex
}

// The outer skin of T_FrontReturn is a 5 mm quarter round. Unroll the
// sticker along its arc so neither the top of the print nor the type floats.
const centre=.35367199,base=.37183,front=-.00386867,shoulder=.375862745
const width=.084,length=.01156,radius=.005,film=.00019
function wrap(){
  const positions=[],uv=[],indices=[],tint=[]
  for(let i=0;i<=15;i++){
    const theta=Math.max(0,i-1)*(length-shoulder+base)/(14*radius)
    const y=i?shoulder+(radius+film)*Math.sin(theta):base
    const z=front-radius+(radius+film)*Math.cos(theta)
    const v=i?(shoulder-base+theta*radius)/length:0
    for(const side of [0,1]){
      positions.push((side-.5)*width,y-shoulder,z-front)
      uv.push(side,v)
      const light=.94+.06*Math.sin(theta)-.035*(1-v)
      tint.push(light,light,light)
    }
    if(i){
      const j=i*2
      indices.push(j-2,j-1,j,j,j-1,j+1)
    }
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geometry.setAttribute('color',new T.Float32BufferAttribute(tint,3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

// A small instruction slip stays readable when the physical printer is only
// a few dozen pixels across. Only its dismiss button receives pointer events.
function instructions(a,close){
  const slip=document.createElement('aside')
  slip.setAttribute('role','note')
  slip.setAttribute('aria-live','polite')
  slip.style.cssText='position:absolute;left:0;top:0;z-index:3;pointer-events:none;width:min(265px,calc(100% - 24px));padding:14px 17px 15px;border:1px solid #2d342824;border-radius:10px;color:#172127;background:#fffdf5;box-shadow:0 5px 20px #1821271a,0 1px 3px #18212712;font:14px/1.45 "Microsoft YaHei","PingFang SC",Arial,sans-serif'
  slip.innerHTML=`<div style="display:flex;gap:9px;align-items:center;padding-right:22px;min-height:24px">
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="#ff702e" d="M5 1h14v5H5zM1 7h22v10h-3v-4H4v4H1zM6 15h12v8H6z"/><path fill="#172127" d="M8 17h8v1.5H8zm0 3h5v1.5H8z"/></svg>
    <strong style="font:400 18px/1.1 'SPACE Ink',sans-serif"></strong>
    <button type="button" style="position:absolute;top:2px;right:2px;width:42px;height:42px;display:grid;place-items:center;background:transparent;pointer-events:auto">
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M2 2l12 12M14 2 2 14" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>
    </button>
  </div>
  <div style="margin-top:10px;border-top:1px dashed #1721274a;padding-top:10px;text-wrap-style:balance"></div>
  <div style="margin-top:5px"></div>`
  const title=slip.querySelector('strong'),dismiss=slip.querySelector('button')
  let width=0,height=0,mobile=false,english=false
  function language(){
    mobile=!!a.turnCabinet
    english=document.documentElement.lang==='en'
    const enter=mobile?'Done':'Enter',key=mobile?'点「完成」':'按回车键'
    title.textContent=english?'Print your ID':'打印数字标签'
    dismiss.setAttribute('aria-label',english?'Close instructions':'关闭使用说明')
    slip.children[1].textContent=english?
      `Tap the color screen to open the text box. Type a name or message and press ${enter} for your unique ID.`:
      `点彩色屏幕打开输入框。输入名字或任意文字，${key}生成独一无二的数字标签。`
    slip.children[2].textContent=english?'Print with the orange side button.':'按右侧的橙色按钮打印。'
    width=0
  }
  slip.hidden=true
  a.canvas.parentElement.append(slip)
  dismiss.onclick=close
  const v=new T.Vector3()
  const project=(x,y,z)=>a.project(a.root.localToWorld(v.set(x,y,z)))
  function place(){
    const [w,h]=a.size
    const compact=h<458||mobile&&h<535
    if(!width||w!==lastW||h!==lastH){
      pinned=null
      const header=slip.firstElementChild
      header.style.display=compact?'contents':'flex'
      header.firstElementChild.style.display=title.style.display=compact?'none':''
      slip.style.width=compact?'min(362px,calc(100% - 16px))':mobile?'min(320px,calc(100% - 24px))':'min(265px,calc(100% - 24px))'
      slip.style.padding=compact?'7px 41px 7px 14px':'14px 17px 15px'
      slip.style.fontSize=h<335?'13px':'14px'
      slip.style.lineHeight=compact?'1.30':'1.45'
      slip.children[2].style.display=compact?'inline':'block'
      const first=slip.children[1]
      first.style.whiteSpace=compact?'normal':'pre-line'
      first.style.display=compact?'inline':'block'
      first.style.marginRight=compact?'4px':''
      first.style.marginTop=first.style.paddingTop=compact?'0':'10px'
      first.style.borderTopWidth=compact?'0':'1px'
      width=slip.offsetWidth;height=slip.offsetHeight
      lastW=w;lastH=h
    }
    const [x,y]=project(centre,shoulder,front)
    const right=Math.max(project(.404,.381,-.154)[0],project(.414,.345,-.036)[0],project(.404,.381,front)[0])
    const high=Math.min(project(.304,.381,front)[1],project(.404,.381,front)[1])
    const low=Math.max(project(.304,.201,front)[1],project(.414,.201,front)[1])
    // Keep the close button stationary during pointer-driven camera movement.
    if(pinned&&(pinned.x>right+3||pinned.y+height<high-3||pinned.y>low+3))return
    const gap=compact?8:w<640?12:20
    const side=right+width+gap*2<w
    const left=side?right+gap:x-width*.54
    const above=high-height-gap
    const top=side?y-height*.30:above>=58||low+height+gap*2>h?above:low+gap
    const px=T.MathUtils.clamp(left,gap,w-width-gap)
    const py=T.MathUtils.clamp(top,Math.min(58,Math.max(gap,above)),h-height-gap)
    pinned={x:Math.round(px),y:Math.round(py)}
    slip.style.translate=pinned.x+'px '+pinned.y+'px'
  }
  let lastW=0,lastH=0,pinned=null,animation
  function display(open){
    animation?.cancel()
    if(open){
      if(mobile!==!!a.turnCabinet||english!==(document.documentElement.lang==='en'))language()
      pinned=null;slip.hidden=false;place()
    }
    slip.inert=!open
    if(a.reduced){slip.hidden=!open;return}
    const frames=[{opacity:0,transform:'translateY(7px) scale(.974)'},{opacity:1,transform:'none'}]
    animation=slip.animate(open?frames:frames.reverse(),{duration:open?205:148,easing:'cubic-bezier(.2,.72,.24,1)'})
    animation.onfinish=()=>{slip.hidden=!open}
  }
  language()
  window.addEventListener('studio-language',language)
  return {display,place,dispose(){
    window.removeEventListener('studio-language',language)
    animation?.cancel();slip.remove()
  }}
}

export function bindIDSticker(a,fx){
  const sticker=new T.Mesh(wrap(),new T.MeshBasicMaterial({
    map:printSticker(),vertexColors:true,alphaTest:.47,toneMapped:false,transparent:true,depthWrite:true
  }))
  sticker.name='T_IDSticker';sticker.renderOrder=17
  sticker.position.set(centre,shoulder,front)
  a.root.add(sticker)
  const help=instructions(a,close)
  const origin=new T.Vector3(),normal=new T.Vector3(),plane=new T.Plane(),point=new T.Vector3()
  const cursor=new T.Vector2(),held=new T.Vector2()
  let opened=false,hot=false,lift=0
  function hit(ray){
    if(!a.root.visible)return null
    sticker.updateWorldMatrix(true,false)
    normal.set(0,0,1).transformDirection(sticker.matrixWorld)
    if(normal.dot(ray.ray.direction)>-.04)return null
    // Aiming moves the camera, sometimes by more than the full height of the
    // sticker. Keep a real hover only while the pointer itself remains still.
    if(!a.turnCabinet){
      const q=ray.ray.at(1,point).project(ray.camera)
      cursor.set(q.x*a.size[0]*.5,q.y*a.size[1]*.5)
    }
    const direct=ray.intersectObject(sticker,false)[0]
    if(direct)return {id:'idSticker',d:direct.distance}
    // Grow the touch target towards the tray, never down into the LED matrix.
    origin.set(centre,base,front+film).applyMatrix4(a.root.matrixWorld)
    if(!ray.ray.intersectPlane(plane.setFromNormalAndCoplanarPoint(normal,origin),point))return null
    const distance=ray.ray.origin.distanceTo(point)
    a.root.worldToLocal(point)
    if(!a.turnCabinet&&hot&&cursor.distanceToSquared(held)<4&&point.y>=base&&point.y<base+.09)return {id:'idSticker',d:distance}
    const expand=a.turnCabinet?T.MathUtils.clamp(46*distance*Math.tan(T.MathUtils.degToRad(ray.camera.fov*.5))/a.size[1],.014,.064):.014
    if(Math.abs(point.x-centre)>width*.5||point.y<base||point.y>base+expand)return null
    // An actual card, instrument or connector above the lip wins over hit slop.
    return {id:'idSticker',d:distance+.17}
  }
  function hover(on){
    if(hot===on)return
    hot=on;held.copy(cursor);a.invalidate()
  }
  function close(){
    if(!opened)return false
    opened=false;help.display(false);a.invalidate()
    return true
  }
  function toggle(){
    fx.play('touch',{gain:.63,pan:.4})
    if(!close()){opened=true;help.display(true);a.invalidate()}
  }
  function tick(now,dt){
    if(opened)help.place()
    const goal=hot||opened?1:0
    if(lift===goal)return false
    lift=a.reduced?goal:T.MathUtils.damp(lift,goal,22,dt)
    if(Math.abs(goal-lift)<.001)lift=goal
    sticker.position.z=front+.00012*lift
    sticker.position.y=shoulder+.00088*lift
    sticker.scale.x=1+.028*lift
    return true
  }
  function active(e){if(!e.detail)close()}
  window.addEventListener('studio-active',active)
  window.addEventListener('studio-directory',close)
  window.addEventListener('studio-select',close)
  document.addEventListener('shot',close)
  return {hit,hover,close,toggle,tick,get open(){return opened},dispose(){
    window.removeEventListener('studio-active',active)
    window.removeEventListener('studio-directory',close)
    window.removeEventListener('studio-select',close)
    document.removeEventListener('shot',close)
    help.dispose();sticker.removeFromParent()
    sticker.geometry.dispose();sticker.material.map.dispose();sticker.material.dispose()
  }}
}
