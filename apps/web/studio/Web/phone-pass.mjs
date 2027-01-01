import * as T from 'three'
import {phoneBatches} from './phone-batch.mjs'
import {phoneDetail,indexWorker} from './phone-detail.mjs'

// One light rig for the whole desk. Reflections are evaluated against the
// studio cards analytically, without sampling another render of the room.
const vertexShader=`
#include <color_pars_vertex>
varying vec3 eyeNormal;
varying vec3 toEye;
#ifdef DESK_BATCH
 attribute vec2 surface;
 varying vec2 coating;
#endif
#ifdef USE_MAP
 uniform mat3 atlas;
 varying vec2 coord;
#endif
void main(){
 #include <color_vertex>
 #ifdef DESK_BATCH
  coating=surface;
 #endif
 #include <beginnormal_vertex>
 #include <defaultnormal_vertex>
 eyeNormal=normalize(transformedNormal);
 #ifdef USE_MAP
  coord=(atlas*vec3(uv,1.)).xy;
 #endif
 #include <begin_vertex>
 #include <project_vertex>
 toEye=-mvPosition.xyz;
}`

const fragmentShader=`
#include <color_pars_fragment>
#include <alphatest_pars_fragment>
#ifdef DESK_BATCH
 varying vec2 coating;
 const vec3 tint=vec3(1.),emission=vec3(0.);
#else
 uniform vec3 tint;
 uniform vec3 emission;
 uniform vec4 finish;
#endif
varying vec3 eyeNormal;
varying vec3 toEye;
#ifdef USE_MAP
 uniform sampler2D map;
 varying vec2 coord;
#endif
void main(){
 #ifdef DESK_BATCH
  vec4 finish=vec4(coating,0.,1.);
 #endif
 vec4 diffuseColor=vec4(tint,finish.a);
 #include <color_fragment>
 #ifdef USE_MAP
  diffuseColor*=texture2D(map,coord);
 #endif
 #ifdef USE_ALPHATEST
  if(diffuseColor.a<alphaTest)discard;
 #endif
 vec3 n=normalize(eyeNormal),v=normalize(toEye);
 if(!gl_FrontFacing)n=-n;
 float edge=1.-abs(dot(n,v));
 float rim=edge*edge*edge;
 vec3 r=reflect(-v,n)*mat3(viewMatrix);
 vec3 world=n*mat3(viewMatrix);
 float rough=finish.x,metal=finish.y;
 float soft=.06+rough*.65;
 float left=1.-smoothstep(.05,.05+soft,abs(r.x+.68-.16*r.y));
 float right=1.-smoothstep(.04,.04+soft,abs(r.x-.86+.08*r.y));
 float top=max(r.y,0.);
 float cards=(left+right)*(1.-rough*.66)+top*top;
 float key=max(0.,dot(world,vec3(-.32,.81,.48)));
 float fill=max(0.,dot(world,vec3(.83,.42,.36)));
 float light=.34+.19*world.y+.33*key+.29*fill;
 float shine=.26+.18*rough+cards*(.92-.49*rough);
 vec3 col=diffuseColor.rgb*mix(light,shine,metal);
 #ifdef PRINTED_INK
  // On the paper, the same animated ink modulates both light and color.
  col+=diffuseColor.rgb*emission+.005*vec3(cards+rim);
 #else
  col+=vec3(.033*cards+.038*rim)*(1.-metal)+emission;
 #endif
 if(finish.z>0.){
   col=vec3(.34,.385,.43)+cards*.33+rim*.18;
   diffuseColor.a*=min(.84,finish.z+.38*rim+.11*cards);
 }
 gl_FragColor=vec4(col,diffuseColor.a);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`

function coating(source){
 const key=source.customProgramCacheKey()
 // These parts use their own printed ink or animated cutaway.
 if(key.endsWith('::spine')||key.endsWith('|archive-peel'))return null
 const lens=source.name==='Tactile / LensCrystal'
 const glass=source.transmission>0||lens
 const ink=source.map?.isCanvasTexture&&source.emissiveMap===source.map
 const material=new T.ShaderMaterial({
   vertexShader,fragmentShader,defines:ink?{PRINTED_INK:1}:{},
   uniforms:{
     tint:{value:source.color},emission:{value:new T.Color()},
     alphaTest:{value:source.alphaTest},
     finish:{value:new T.Vector4()},map:{value:source.map},atlas:{value:source.map?.matrix},
   },
   alphaTest:source.alphaTest,vertexColors:source.vertexColors,side:source.side,transparent:glass||source.transparent,
   depthTest:source.depthTest,depthWrite:!glass&&source.depthWrite,
   polygonOffset:source.polygonOffset,polygonOffsetFactor:source.polygonOffsetFactor,
   polygonOffsetUnits:source.polygonOffsetUnits,blending:source.blending,
   toneMapped:source.toneMapped,forceSinglePass:true
 })
 material.map=source.map
 source.addEventListener('dispose',()=>material.dispose())
 return material
}

// The rig animates and sometimes replaces its original materials. Substitute
// only for drawing, so picking, media, cutaways and moving parts stay intact.
export function phonePass(scene,invalidate){
 let worker=indexWorker()
 if(worker)worker.onerror=event=>{event.preventDefault();worker.terminate();worker=null}
 const coatings=new WeakMap(),parts=[],originals=[]
 const combined=new T.ShaderMaterial({vertexShader,fragmentShader,vertexColors:true,defines:{DESK_BATCH:1}})
 let batches,detail
 let frame=0
 function finish(m){
   if(!m?.isMeshStandardMaterial||m.alphaMap)return m
   let mat=coatings.get(m)
   if(mat===undefined){
      mat=coating(m)
      coatings.set(m,mat)
   }
   if(!mat)return m
   if(mat.userData.frame===frame)return mat
   mat.userData.frame=frame
   const u=mat.uniforms
   if(mat.defines.PRINTED_INK){
      mat.transparent=m.transparent
      mat.depthTest=m.depthTest
   }
   u.emission.value.copy(m.emissive).multiplyScalar(m.emissiveIntensity)
   const haze=m.transmission>0 ? .23 : m.name==='Tactile / LensCrystal' ? .13 : 0
   u.finish.value.set(m.roughness,m.metalness,haze,m.opacity)
   if(m.map){
      if(m.map.matrixAutoUpdate)m.map.updateMatrix()
      u.map.value=m.map
      u.atlas.value=m.map.matrix
   }
   mat.visible=m.visible
   return mat
 }
 // Enamel signage and the gamepad sticker have separate front, edge and
 // backing materials. Leaving a physical face unlit hides the print.
 const groups=new WeakMap()
 function prepare(mesh){
   const m=mesh.material
   if(!m)return
   let replacement
   if(Array.isArray(m)){
      replacement=groups.get(m)
      if(!replacement){replacement=[];groups.set(m,replacement)}
      for(let i=0;i<m.length;i++)replacement[i]=finish(m[i])
   }else replacement=finish(m)
   if(m===replacement)return
   parts.push(mesh);originals.push(m)
   mesh.material=replacement
 }
 async function warm(renderer,camera,yieldInput){
   scene.updateMatrixWorld()
   batches=await phoneBatches(scene,combined,yieldInput)
   batches.apply()
   try{
     detail=phoneDetail(scene,invalidate,worker)
     // A compile of the whole scene also builds invisible desktop materials.
     // Share only the visible surface/geometry pairs with the warm-up pass.
     const visible=new T.Group(),textures=new Set()
     scene.traverseVisible(o=>{
       if(!o.isMesh||Array.isArray(o.material)||!o.material.visible||o.isInstancedMesh)return
       const m=finish(o.material)
       visible.add(new T.Mesh(o.geometry,m))
       if(m.map?.image?.width&&!m.map.isRenderTargetTexture)textures.add(m.map)
     })
     const compiled=renderer.compileAsync(visible,camera,scene)
     await yieldInput()
     let start=performance.now()
     for(const texture of textures){
       renderer.initTexture(texture)
       if(performance.now()-start>8){
         await yieldInput()
         start=performance.now()
       }
     }
     await compiled
     // First-use uploads and driver pipeline creation can still be synchronous
     // after compileAsync. Warm small groups behind the entry model.
     renderer.setScissorTest(true)
     renderer.setScissor(0,0,1,1)
     const group=new T.Group()
     const meshes=[...visible.children],ranges=new Map()
     for(let i=0;i<meshes.length;i++){
       const mesh=meshes[i]
       mesh.frustumCulled=false
       group.add(mesh)
       if(i>0&&group.children.length<30&&i+1<meshes.length)continue
       try{
         // One triangle triggers the same buffer upload and shader variant.
         // Do not draw the full-resolution assemblies while their LODs load.
         for(const {geometry:g} of group.children){
           if(ranges.has(g))continue
           ranges.set(g,g.drawRange.count)
           g.drawRange.count=Math.min(3,g.drawRange.count)
         }
         renderer.render(group,camera)
       }finally{
         for(const [g,count] of ranges)g.drawRange.count=count
         ranges.clear()
         group.clear()
       }
       await new Promise(requestAnimationFrame)
     }
   }finally{renderer.setScissorTest(false);batches.restore()}
 }
 function draw(renderer,camera,beforeRender){
   frame++
   // Evaluate transforms once, before picking a detail level. The finder
   // and the main camera use the same pose, including all original hit meshes.
   const auto=scene.matrixWorldAutoUpdate
   if(auto)scene.updateMatrixWorld()
   try{
      scene.matrixWorldAutoUpdate=false
      batches.apply()
      scene.traverseVisible(prepare)
      beforeRender()
      detail.apply(renderer,camera)
      renderer.render(scene,camera)
   }finally{
      scene.matrixWorldAutoUpdate=auto
      for(let i=0;i<parts.length;i++)parts[i].material=originals[i]
      parts.length=originals.length=0
      detail?.restore()
      batches.restore()
   }
 }
 return {prepare:warm,draw,stop(){detail?.stop()}}
}
