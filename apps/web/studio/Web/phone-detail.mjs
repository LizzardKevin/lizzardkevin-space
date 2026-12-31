import {BufferAttribute,BufferGeometry,StaticDrawUsage,Vector3} from 'three'
import workerPath from './phone-index-worker.mjs?worker&url'

// A module worker cannot load a blob:null URL inside the sandbox. Use a
// self-contained module entry and let its import follow the frame's CORS.
function indexWorker(){
 const url=new URL(workerPath,location.href)
 const entry=encodeURIComponent('import '+JSON.stringify(url.href))
 // A sandbox can reject the constructor itself. The source meshes are
 // already usable, so a blocked optimisation must not abort the first draw.
 try{return new Worker('data:text/javascript,'+entry,{type:'module'})}
 catch{return null}
}

// Presses and fittings share one index, just as they share their vertices.
export function phoneDetail(scene,invalidate){
 const unique=new Map(),parts=[],point=new Vector3()
 scene.traverseVisible(o=>{
    if(!o.isMesh||o.isInstancedMesh||o.isSkinnedMesh||!o.material.visible||o.material.alphaTest)return
    const g=o.geometry,{position,normal}=g.attributes
    if(!g.index||g.index.count<2100||g.isInstancedBufferGeometry||g.drawRange.start||g.drawRange.count!==Infinity||
       !normal||normal.isInterleavedBufferAttribute||position.isInterleavedBufferAttribute||
       position.usage!==StaticDrawUsage||!(position.array instanceof Float32Array)||
       !(normal.array instanceof Float32Array||normal.array instanceof Int16Array||normal.array instanceof Int8Array))return
    let asset=unique.get(g)
    if(!asset){
       asset={original:g,scale:o.matrixWorld.getMaxScaleOnAxis(),weight:0,version:position.version}
       unique.set(g,asset)
    }
    asset.weight+=g.index.count
    parts.push({o,asset})
 })
 const queue=[...unique.values()].sort((a,b)=>b.weight-a.weight)
 const active=[]
 let worker=queue.length?indexWorker():null,sent=0,received=0
 function stop(){
    worker?.terminate()
    worker=null
 }
 // Keep the simplifier busy during the initial shader compilation without
 // duplicating the entire model. Jobs and replies use the same FIFO order.
 function send(){
    while(sent<queue.length&&sent-received<8){
       const {original:g,scale}=queue[sent++]
       const index=g.index.array.slice(),position=g.attributes.position.array.slice(),normal=g.attributes.normal.array.slice()
       worker.postMessage({index,position,normal,scale,textured:!!g.attributes.uv},
          [index.buffer,position.buffer,normal.buffer])
    }
 }
 if(worker){
    worker.onmessage=({data})=>{
       const current=queue[received++]
       if(data){
          const g=current.original,far=new BufferGeometry()
          far.attributes=g.attributes
          far.boundingBox=g.boundingBox
          far.boundingSphere=g.boundingSphere
          far.setIndex(new BufferAttribute(data.index,1))
          current.far=far
          // Highlight edges and the perforated grille expose normal changes
          // even on a planar face whose positional error is almost zero.
          current.error=Math.max(.00046/current.scale,data.error)
       }
       if(received<queue.length)send()
       else{stop();invalidate?.()}
    }
    worker.onerror=event=>{event.preventDefault();stop()}
    send()
 }
 function apply(renderer,camera){
    if(!received)return
    const focal=renderer.domElement.height*camera.projectionMatrix.elements[5]*.5
    for(const part of parts){
       const {o,asset}=part
       const g=asset.original
       if(!asset.far||o.geometry!==g||!o.visible||g.attributes.position.version!==asset.version)continue
       if(!g.boundingSphere)g.computeBoundingSphere()
       point.copy(g.boundingSphere.center).applyMatrix4(o.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
       const scale=o.matrixWorld.getMaxScaleOnAxis()
       const depth=-point.z-g.boundingSphere.radius*scale
       // Use the full mesh before the simplification error becomes visible.
       if(depth<=0||focal*asset.error*scale>depth*.8)continue
       o.geometry=asset.far
       active.push(part)
    }
 }
 function restore(){
    for(const {o,asset} of active)o.geometry=asset.original
    active.length=0
 }
 return {apply,restore,stop}
}
