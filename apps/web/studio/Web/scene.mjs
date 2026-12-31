import * as T from 'three'
import {loadModel} from './model.mjs'
import {studio} from '../materials/studio.mjs'
import {batch} from './batching.mjs'
import {style} from './optical.mjs'
import {panel,ground} from './light.mjs'
import {$,ui} from './params.mjs'
import {rigCamera} from './camera.mjs'
import {finish,projectLens} from './lens.mjs'
import {bindVelour} from '../Velour/velour.mjs'
const V=T.Vector3
export async function create(spec){
 const canvas=$('scene'),stage=$('view')
 const asset=await loadModel()
 const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',alpha:false})
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(35,1,.025,18)
 studio(scene,renderer).visible=false
 renderer.setClearColor(0xededea);renderer.toneMapping=T.ACESFilmicToneMapping;renderer.outputColorSpace=T.SRGBColorSpace
 renderer.autoClear=false;renderer.transmissionResolutionScale=.96
 const root=asset.getObjectByName('SPACE_Tree')
 scene.add(root)
 const appearance=style(root,spec)
 batch(root,appearance.adjustable)
 const velvet=bindVelour(root)
 const display=panel(root,spec.core),shadow=ground(scene,spec.cable),post=finish(renderer)
 let dirty=true,afterCamera=()=>{},beforeRender=()=>{},frame=()=>false,styleForView=()=>{},stopping=false,width=1,height=1,lastTime=0
 const invalidate=()=>{dirty=true}
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
 const names=new Map();root.traverse(o=>names.set(o.name,o))
 const chosen=n=>names.get(n)
 const settings=ui(invalidate,()=>cam.angles())
 const cam=rigCamera(camera,canvas,settings,chosen,reduced,invalidate,spec.outline)
 const {controls,focus}=cam
 function layout(){
    width=stage.clientWidth;height=stage.clientHeight
    if(width<=0||height<=0)return
    renderer.setPixelRatio(Math.min(1.75,window.devicePixelRatio||1,Math.sqrt(4200000/(width*height))))
    renderer.setSize(width,height,false);cam.resize(width,height)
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
    appearance.apply(v,camera)
    styleForView(v)
    display.set(v,hp)
    velvet.apply(v,camera,hp)
    shadow.opacity=Math.min(1,v.shadow*1.18)
    scene.environmentIntensity=v.env
    renderer.toneMappingExposure=v.exposure
    beforeRender()
   renderer.render(scene,camera)
 }
 function tick(now){
    const dt=T.MathUtils.clamp((now-lastTime)/1000,0,.09);lastTime=now
    const moved=cam.tick(now,dt)
    if(frame(now,dt)||moved)dirty=true
    // The pointer must see the transforms that will be rendered this frame.
    if(moved)afterCamera(now)
    if(dirty&&width>0&&height>0){
       dirty=false
       renderer.setScissorTest(false);renderer.setViewport(0,0,width,height);renderer.clear()
       paint(settings.active)
       post(settings.lens)
       if(!$('busy').hidden)$('busy').hidden=true
    }
    if(!stopping)requestAnimationFrame(tick)
 }
 return {scene,root,camera,controls,canvas,renderer,local,chosen,display,settings,project,pointer,focus,invalidate,reduced,cam,
   get pose(){return cam.pose},get moving(){return cam.moving},get size(){return [width,height]},
   onCameraFrame(fn){afterCamera=fn},
   run(fn,apply,capture){if(capture)beforeRender=capture;if(fn)frame=fn;if(apply)styleForView=apply;requestAnimationFrame(tick)},stop(){stopping=true}}
}
