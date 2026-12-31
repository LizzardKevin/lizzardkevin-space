import * as T from 'three'
import {makeObject} from './objects.mjs'
import {makeReader} from './reader.mjs'
import {bindCarry} from './carry.mjs'
import {bindMotes} from './motes.mjs'
import {surface} from '../Web/surface.mjs'
import {deskShadow} from '../Web/desk-tone.mjs'
const {clamp}=T.MathUtils

function tableShadow(kind){
 const [w,d]=kind==='book'?[.124,.170]:kind==='drive'?[.093,.134]:[.056,.126]
 const c=document.createElement('canvas')
 c.width=256;c.height=320
 const g=c.getContext('2d')
 g.fillStyle='#191914'
 for(const [blur,alpha,x,y] of [[22,.23,10,7],[9,.37,3,5],[3,.35,0,1]]){
    g.filter='blur('+blur+'px)';g.globalAlpha=alpha
    g.beginPath();g.roundRect(53+x,58+y,150,204,kind==='book'?6:17);g.fill()
 }
 const m=new T.MeshBasicMaterial({map:new T.CanvasTexture(c),transparent:true,toneMapped:false,depthWrite:false})
 const o=new T.Mesh(new T.PlaneGeometry(w*256/150,d*320/204),deskShadow(m))
 o.rotation.x=-Math.PI*.5;o.position.set(0,.00001,kind==='recorder'?.014:0)
 o.name='Archive contact';o.renderOrder=-7
 return o
}
function dispose(group){
 group.traverse(o=>{
   if(!o.isMesh)return
   o.geometry.dispose();o.material.map?.dispose();o.material.dispose()
 })
 group.removeFromParent()
}
export function bindArchive(a,fx,tree,project,data){
 const reader=makeReader(a,data),panel=reader.panel
 const plane=surface(a,panel,'archive')
 const dock=new T.Group()
 a.scene.add(dock)
 const sources={profile:{root:tree.root,p:0},journal:{p:0}}
 let journal,shadow,model,carry,active='',hover=false
 function chooseObject(name){
    if(model===name)return
    if(journal){
       const prev=sources.journal
       carry.dispose();prev.motes?.dispose();dispose(journal);dispose(shadow)
       prev.motes=null
    }
    model=name
    dock.rotation.y=name==='book'?-.115:name==='drive'?.045:.14
    journal=makeObject(name);shadow=tableShadow(name)
    dock.add(shadow,journal)
    carry=bindCarry(a,dock,journal,shadow)
    const src=sources.journal
    src.root=journal
    journal.visible=src.p<1
    if(!a.reduced){
       src.motes=bindMotes(a,journal,panel)
       const first=!sources.profile.motes
       if(first){
          sources.profile.motes=bindMotes(a,tree.root,panel)
       }
       if(!a.touch){
          const batch=new T.Group()
          src.motes.prepare(batch)
          if(first){
             sources.profile.motes.prepare(batch)
             batch.add(new T.Mesh(panel.geometry,panel.material))
          }
          const gl=a.renderer
          gl.compile(batch,a.camera,a.scene)
          // Transparent housing also draws opaque objects into a linear target.
          // Prepare its shader variants once, without doing another scene render.
          const previous=gl.getRenderTarget(),linear=new T.WebGLRenderTarget(1,1)
          try{
             batch.children=batch.children.filter(mesh=>!mesh.material.transparent)
             gl.setRenderTarget(linear)
             gl.compile(batch,a.camera,a.scene)
          }finally{gl.setRenderTarget(previous);linear.dispose()}
       }
       if(src.p>0)src.motes.set(src.p,performance.now()*.001,src.points)
    }
    a.invalidate()
 }
 chooseObject('book')
 // The phone reads a front-facing sheet in the parent. Keep the real
 // objects and their cloud here, with an invisible target at screen centre.
 const focus=new T.Vector3()
 function sourcePosition(kind){
    const node=sources[kind].root
    node.getWorldPosition(focus)
    const [x,y]=a.project(focus)
    return {x,y}
 }
 function place(){
    const [w,h]=a.size,aspect=w/h,portrait=aspect<.91
    if(a.touch){
       const {camera}=a
       const z=focus.copy(a.controls.target).project(camera).z
       panel.position.set(0,.10,z).unproject(camera)
       panel.quaternion.copy(camera.quaternion)
       const unit=2*camera.position.distanceTo(panel.position)*Math.tan(camera.fov*Math.PI/360)/h
       panel.scale.set(w*unit*.82,h*unit*.73,1)
       panel.visible=false
       return
    }
    const ratio=portrait?clamp(aspect*2.83,1.09,1.57):clamp(.543*aspect,.70,1.14)
    const width=w*(portrait?.904:.368)
    const height=portrait?Math.min(h*.356,h*.412-68):h*.605
    const cy=portrait?Math.max((67+.5*height)/h,Math.min(.275,.36-.162*aspect)):.477
    plane.place(ratio,portrait?.508:.742,cy,width,height)
    if(active&&reader.layout(active,Math.min(width,height*ratio),ratio)){
       if(!a.reduced)sources[active].points=reader.dots()
    }
 }
 function close(){
    if(!active)return false
    if(!a.touch&&!a.reduced&&sources[active].p===1)sources[active].points=reader.dots()
    active=''
    if(!a.touch)a.cam.frameArchive(false)
    fx.play('lightOut',{gain:.57,pan:.29});a.invalidate()
    return true
 }
 function open(kind){
    if(!sources[kind]||kind===active)return
    if(active&&!a.touch&&!a.reduced&&sources[active].p===1)sources[active].points=reader.dots()
    project.hide()
    active=kind
    if(!a.touch)a.cam.frameArchive(true)
    place()
    const src=sources[kind]
    if(!a.touch&&!a.reduced&&!src.points)src.points=reader.dots()
    fx.play('dust',{gain:.56,pan:kind==='journal'?.45:.14})
    a.invalidate()
 }
 function pageHit(ray){
    if(!active||!panel.visible||sources[active].p<.56)return null
    const page=plane.hit(ray,'archive')
    if(page&&reader.scrollMax)page.grabbable=!reader.control(page.uv)&&!reader.linkAt(page.uv)
    return page
 }
 function hit(ray,hits){
    const page=pageHit(ray)
    if(page)hits.push(page)
    if(sources.profile.p<.12){
       const leaf=tree.hit(ray)
       if(leaf)hits.push(leaf)
    }
    const item=journalHit(ray)
    if(item)hits.push(item)
 }
 function journalHit(ray){
    if(sources.journal.p>0||!journal.visible)return null
    const item=carry.hit(ray)
    if(!item)return null
    const body=ray.ray.intersectBox(chassis,obstruction)
    if(body&&ray.ray.origin.distanceTo(body)<=item.distance)return null
    return {id:'journal',grabbable:true,d:item.distance,point:item.point}
 }
 const chassis=new T.Box3(new T.Vector3(-.00633,0,-.15387),new T.Vector3(.40368,.38087,-.00387))
 const obstruction=new T.Vector3()
 function over(id){
    tree.hover(id==='banyan')
    hover=id==='journal'
 }
 function press(act,x,y){
    if(act.id==='banyan'){tree.press(true);return true}
    if(act.id==='journal')return carry.press(act,x,y)
    return false
 }
 function move(act,x,y){
    return act.id==='journal'&&carry.move(act,x,y)
 }
 function release(act,cancel){
    if(act.id==='journal'){
       if(carry.release(act,cancel))open('journal')
       return true
    }
    if(act.id!=='banyan')return false
    tree.press(false)
    if(!cancel&&!act.drag)open('profile')
    return true
 }
 function tap(uv){
    if(!active)return
    const key=reader.control(uv)
    if(key==='close')close()
    else if(key)open(key)
    else {
       const link=reader.linkAt(uv)
       if(link?.href)window.open(link.href,'_blank','noopener,noreferrer')
       else if(link?.id)a.openWork(link.id)
    }
 }
 function tick(ms,dt){
    if(a.touch){
       for(const src of [sources.profile,sources.journal]){
          src.root.position.y-=src.lift||0
          src.lift=0
       }
    }
    let dirty=tree.tick(dt)
    if(!active&&!sources.journal.p&&!sources.profile.p)return carry.tick(dt,hover,0)||dirty
    place()
    if(a.touch&&carry.tick(dt,hover,sources.journal.p))dirty=true
    for(const [key,src] of Object.entries(sources)){
       const incoming=key===active,last=src.p
       if(last===Number(incoming))continue
       const duration=a.touch?(incoming?.90:.68):(incoming?1.46:.88)
       src.p=a.reduced?Number(incoming):clamp(last+(incoming?dt:-dt)/duration,0,1)
       if(a.touch){
          const rise=Math.min(1,src.p/.38)
          src.lift=(.5-.5*Math.cos(Math.PI*rise))*(key==='profile'?.088:.14)
          src.root.position.y+=src.lift
       }
       src.root.visible=src.p<1
       src.motes?.set(src.p,ms*.001,src.points)
       if(last<.5&&src.p>=.5)fx.play('project',{gain:.44,pan:.39})
       dirty=true
    }
    if(a.touch)return dirty
    if(carry.tick(dt,hover,sources.journal.p))dirty=true
    const amount=sources[active||reader.kind].p
    return reader.tick(ms,dt,amount)||dirty
 }
 return {panel,reader,sourcePosition,pageHit,journalHit,hit,open,close,over,press,move,release,tap,tick,dragV:plane.dragV,chooseObject,
   contactShadow:()=>carry.contactShadow(),get held(){return carry.held},get placed(){return carry.placed},get falling(){return carry.falling},
   get lifting(){return carry.lifting},
   get projecting(){return sources.journal.p>0},
   get active(){return active},get model(){return model},get object(){return journal},
   get progress(){return sources[active||reader.kind]?.p??0}}
}
