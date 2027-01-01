import * as T from 'three'
import {loadModel} from './model.mjs'
import {phonePass} from './phone-pass.mjs'
import {phoneFrames} from './phone-frames.mjs'
import {studio} from '../materials/studio.mjs'
import {batch} from './batching.mjs'
import {style} from './optical.mjs'
import {panel,ground} from './light.mjs'
import {$,ui} from './params.mjs'
import {rigCamera} from './camera.mjs'
import {finish,projectLens} from './lens.mjs'
import {bindVelour} from '../Velour/velour.mjs'
import {yieldInput} from './assemble.mjs'
const V=T.Vector3
export async function create(spec,touch=false){
 const canvas=$('scene'),stage=$('view')
 const asset=await loadModel(touch)
 if(touch)await yieldInput()
 const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',alpha:false})
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(35,1,.025,18)
 if(!touch)studio(scene,renderer).visible=false
 renderer.setClearColor(0xededea);renderer.toneMapping=T.ACESFilmicToneMapping;renderer.outputColorSpace=T.SRGBColorSpace
 renderer.autoClear=false;renderer.transmissionResolutionScale=.96
 const root=asset.getObjectByName('SPACE_Tree')
 scene.add(root)
 if(touch)await yieldInput()
 const appearance=style(root,spec)
 // Phone batches include the props that are attached later by the rig.
 if(!touch)batch(root,appearance.adjustable)
 const velvet=touch?null:bindVelour(root)
 const display=panel(root,spec.core),shadow=ground(scene,spec.cable,touch),post=touch?null:finish(renderer)
 let dirty=true,afterCamera=()=>{},beforeRender=()=>{},frame=()=>false,styleForView=()=>{},stopping=false,width=1,height=1,lastTime=0
 const invalidate=()=>{dirty=true}
 const mobile=touch?phonePass(scene,invalidate):null
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
 const names=new Map();root.traverse(o=>names.set(o.name,o))
 const chosen=n=>names.get(n)
 const settings=ui(invalidate,()=>cam.angles())
 if(touch){
    settings.lens.warp=0
    appearance.apply(settings.active,camera)
 }
 const cam=rigCamera(camera,canvas,settings,chosen,reduced,invalidate,spec.outline)
 const {controls,focus}=cam
 function layout(){
    width=stage.clientWidth;height=stage.clientHeight
    if(width<=0||height<=0)return
    if(touch)renderer.setDrawingBufferSize(width,height,Math.min(1.25,window.devicePixelRatio||1,Math.sqrt(540000/(width*height))))
    else{
       renderer.setPixelRatio(Math.min(1.75,window.devicePixelRatio||1,Math.sqrt(4200000/(width*height))))
       renderer.setSize(width,height,false)
    }
    cam.resize(width,height)
 }
 new ResizeObserver(layout).observe(stage)
 layout()
 const ray=new T.Raycaster()
 function pointer(x,y){
    const [px,py]=projectLens(x,y,width,height,settings.lens.warp,true)
    const nx=px/width
    camera.updateMatrixWorld()
    ray.setFromCamera({x:nx*2-1,y:1-2*py/height},camera)
    return ray
 }
 function local(e){const r=stage.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]}
 function project(p){
    const v=(Array.isArray(p)?new V(...p):p.clone()).project(camera)
    const x=(v.x+1)*.5*width
    return projectLens(x,(1-v.y)*height*.5,width,height,settings.lens.warp,false)
 }
 function paint(v){
    const hp=height*renderer.getPixelRatio()
    if(!touch)appearance.apply(v,camera)
    styleForView(v)
    display.set(v,hp)
    velvet?.apply(v,camera,hp)
    shadow.opacity=Math.min(1,v.shadow*1.18)
    scene.environmentIntensity=v.env
    renderer.toneMappingExposure=v.exposure
    if(mobile)mobile.draw(renderer,camera,beforeRender)
    else{
       beforeRender()
       renderer.render(scene,camera)
    }
 }
 // The parent can cover a live touch frame with another view. Stop orbit
 // animation and WebGL work until it makes this room active again.
 // Reading is a separate, front-facing surface. Keep the mechanical clock
 // running behind it, but stop repainting the blurred desk after it settles.
 let active=true,sleeping=false,holdAt=Infinity
 function setReading(open){
    holdAt=open?performance.now()+1080:Infinity
    invalidate()
 }
 function activity(event){
    active=event.detail
    if(active&&sleeping){
       sleeping=false
       lastTime=performance.now()
       invalidate()
       requestAnimationFrame(tick)
    }
 }
 if(touch)window.addEventListener('studio-active',activity)
 // While a slow phone finishes the last draw, keep pointer handlers live
 // but do not queue obsolete poses. The frame callback also owns paint
 // tickets, so advance it only when this tick can actually submit its draw.
 const frames=touch?phoneFrames(renderer.getContext(),invalidate):null
 function tick(now){
    if(stopping)return
    if(!active){sleeping=true;return}
    if(frames&&!frames.available()){
       requestAnimationFrame(tick)
       return
    }
    const dt=T.MathUtils.clamp((now-lastTime)/1000,0,.09);lastTime=now
    const moved=cam.tick(now,dt)
    if(frame(now,dt)||moved)dirty=true
    // The pointer must see the transforms that will be rendered this frame.
    if(moved)afterCamera(now)
    if(dirty&&width>0&&height>0&&(frames?.requested||now<holdAt)){
       dirty=false
       renderer.setScissorTest(false);renderer.setViewport(0,0,width,height);renderer.clear()
       paint(settings.active)
       post?.(settings.lens)
       if(!$('busy').hidden)$('busy').hidden=true
       frames?.submitted()
    }
    if(!stopping)requestAnimationFrame(tick)
 }
 return {touch,afterDraw:frames?.afterDraw,yieldInput,prepare:()=>mobile.prepare(renderer,camera,yieldInput),setReading,scene,root,camera,controls,canvas,renderer,local,chosen,display,settings,project,pointer,focus,invalidate,reduced,cam,
   get pose(){return cam.pose},get moving(){return cam.moving},get size(){return [width,height]},
   onCameraFrame(fn){afterCamera=fn},
   run(fn,apply,capture){if(capture)beforeRender=capture;if(fn)frame=fn;if(apply)styleForView=apply;requestAnimationFrame(tick)},
   stop(){
     stopping=true
     frames?.stop()
     if(touch)window.removeEventListener('studio-active',activity)
     mobile?.stop()
   }}
}
