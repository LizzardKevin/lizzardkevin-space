import {create} from './scene.mjs'
import {machine} from './machine.mjs'
import {pointerInput} from './input.mjs'
import {spec} from './catalogue.mjs'
import {primeContacts} from './audio.mjs'
export async function start(bridge,ink){
 const touch=typeof bridge?.attach==='function'
 const [a]=await Promise.all([create(spec,touch),ink??document.fonts.load('400 48px "SPACE Ink"'),touch?null:primeContacts()])
 const rig=machine(a,spec)
 // On narrow links let the model finish transferring before starting Foley.
 if(touch)void primeContacts().then(rig.fx.contactsReady)
 let browsing=false,light=1,active=true
 function foreground(){
    rig.project.gallery.setForeground(active&&!browsing&&!document.hidden)
 }
 document.addEventListener('visibilitychange',foreground)
 window.addEventListener('studio-directory',event=>{
    browsing=event.detail===true
    foreground()
    if(!browsing){
       rig.previewWork(null)
       if(rig.archive.active)a.cam.frameArchive(true)
       else if(rig.project.visible)a.cam.frameProject(true)
    }
    a.invalidate()
 })
 window.addEventListener('studio-select',event=>{
    if(!touch&&event.detail===null){
       rig.archive.close()
       rig.hideCard()
    }else a.openWork(event.detail)
 })
 window.addEventListener('studio-preview',event=>rig.previewWork(event.detail))
 window.addEventListener('studio-lens',event=>{
    a.workLens=event.detail
    a.invalidate()
 })
 window.addEventListener('studio-active',event=>{
    active=event.detail===true
    rig.fx.setRoomActive(active)
    foreground()
 })
 window.addEventListener('studio-language',()=>{
    const en=document.documentElement.lang==='en'
    document.title=en?'STUDIO · LizzardKevin SPACE':'STUDIO · 作品展厅'
    document.getElementById('view').setAttribute('aria-label',en?'Interactive studio':'交互整机')
    a.invalidate()
 })
 const input=pointerInput(a,rig,spec)
 // An embedded studio can drive the same physical objects from its touch list.
 // Keep the controller in this document. Only public item IDs cross the frame.
 let lastSelection=null,lastItem=null,lastIndex=-1
 function desktopFrame(now,dt){
    const changed=rig.frame(now,dt)
    const {project}=rig
    // Keep the deck and tray in view while browsing. The current sheet and
    // its scroll state survive a cancelled selection.
    const target=browsing?0:1
    if(browsing&&a.cam.composition!=='idle'){
       a.cam.frameArchive(false)
       a.cam.frameProject(false)
    }
    const fading=light!==target
    if(fading){
       light=a.reduced?target:browsing?Math.max(0,light-dt*5):Math.min(1,light+dt*3.8)
       const opacity=light*light*(3-2*light)
       project.panel.material.uniforms.paperLight.value=opacity
       rig.archive.panel.material.uniforms.paperLight.value=opacity
    }
    // The address follows the open page even while its image is fading in.
    const selected=rig.archive.active||(project.visible?project.item.id:null)
    if(selected!==lastSelection){
       lastSelection=selected
       window.dispatchEvent(new CustomEvent('studio-selection',{detail:selected}))
    }
    const item=project.visible&&project.progress===1?project.item:null
    const index=project.gallery.index
    if(item!==lastItem||index!==lastIndex){
       lastItem=item;lastIndex=index
       window.dispatchEvent(new CustomEvent('studio-projection',{detail:item?{id:item.id,index}:null}))
    }
    return changed||fading
 }
 const frame=touch?bridge.attach(a,rig,input.press):desktopFrame
 a.run(frame,v=>{rig.hand.setSkin(v.skin);rig.hand.setLineBase(v.lineBase);rig.vinyl.sortGlass(a.camera,v)},rig.finder.beforeRender)
}
