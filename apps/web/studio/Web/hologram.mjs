import * as T from 'three'
import {createGallery} from './pixel-gallery.mjs'
import {surface} from './surface.mjs'
const {clamp,smoothstep}=T.MathUtils
export function hologram(a,fx){
 const gallery=createGallery(a),panel=gallery.panel
 a.cam.bindWorkLens(()=>a.workLens)
 const plane=surface(a,panel,'work')
 let current=null,open=false,amount=0
 function preload(item){
    if(!a.touch&&item?.photos?.length)gallery.preload(item)
 }
 function show(item){
    if(!item?.photos?.length)return
    if(open&&current===item)return
    current=item;open=true;amount=0
    panel.visible=false
    if(a.touch)fx.play('project',{gain:.62,pan:-.32})
    else gallery.show(item)
    a.invalidate()
 }
 function hide(){
    if(!open)return
    fx.play('lightOut',{gain:.62})
    open=false
    if(!a.touch){if(!amount)gallery.hide();a.cam.frameProject(false)}
    a.invalidate()
 }
 function reload(){
    if(!open)return
    open=false;gallery.hide();show(current)
 }
 function place(){
    const [w,h]=a.size,portrait=w/h<.91
    const ratio=gallery.ratio||1.5
    if(portrait)return plane.place(ratio,.5,.226,.79*w,.286*h)
    const {scale}=a.cam.workLens()
    const wide=smoothstep(w/h,1.25,2)
    plane.place(ratio,.46,.43+.32*Math.max(0,scale-1),
       (.53-.073*wide)*scale*w,.605*scale*h)
 }
 function frame(ms,dt,suspended){
    if(a.touch||!current||(!open&&!amount))return false
    if(!gallery.ready)return false
    const visible=open&&!suspended
    if(visible&&!amount){
       fx.play('project',{gain:.62,pan:-.32})
       a.cam.frameProject(true)
    }
    const last=amount
    amount=a.reduced?Number(visible):clamp(amount+dt*(visible?1/.46:-1/.235),0,1)
    panel.visible=amount>0
    if(!panel.visible){
       if(!open)gallery.hide()
       return last>0
    }
    place()
    const changed=gallery.tick(ms*.001,dt,amount)
    return !!changed||last!==amount
 }
 function hit(ray){return open&&panel.visible&&amount>=.28?plane.hit(ray,'preview'):null}
 function dragV(ray){return plane.dragV(ray)}
 function toggle(){
    if(!open||!gallery.ready)return
    gallery.toggle()
    fx.play('focus',{gain:.48,pan:-.22})
    a.invalidate()
 }
 return {preload,show,hide,frame,hit,dragV,toggle,reload,gallery,panel,get item(){return current},
   get visible(){return open},get progress(){return amount}}
}
