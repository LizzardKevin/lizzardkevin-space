import * as T from 'three'

// Small, untextured siblings share their pivot. Keep the original objects
// (including their exact raycast surfaces) in the rig between draws.
function canJoin(o){
 const m=o.material,g=o.geometry
 return o.isMesh&&!o.isInstancedMesh&&!o.isSkinnedMesh&&!o.children.length&&o.matrixAutoUpdate&&
    o.matrix.determinant()>0&&
    // The finder installs its live LCD material after the desk batch is applied.
    o.userData.alpha?.kind!=='display'&&
    o.onBeforeRender===T.Object3D.prototype.onBeforeRender&&
    m?.isMeshStandardMaterial&&m.visible&&!m.map&&!m.alphaMap&&!m.alphaTest&&
    !m.transparent&&!m.transmission&&m.name!=='Tactile / LensCrystal'&&
    m.depthTest&&m.depthWrite&&!m.polygonOffset&&m.side===T.FrontSide&&
    !o.renderOrder&&!m.emissive.r&&!m.emissive.g&&!m.emissive.b&&
    !/::spine$|\|archive-peel$/.test(m.customProgramCacheKey())&&
    g.attributes.normal&&g.attributes.position.usage===T.StaticDrawUsage&&
    !g.isInstancedBufferGeometry&&!g.drawRange.start&&g.drawRange.count===Infinity&&
    (g.index??g.attributes.position).count<=10800
}

function combine(parts){
 let vertices=0,indices=0
 for(const {geometry:g} of parts){
    vertices+=g.attributes.position.count
    indices+=(g.index??g.attributes.position).count
 }
 const positions=new Float32Array(vertices*3),normals=new Int16Array(vertices*3)
 const colors=new Float32Array(vertices*3),finish=new Uint8Array(vertices*2)
 const index=vertices<65536?new Uint16Array(indices):new Uint32Array(indices)
 const origin=parts[0].matrix.clone().invert(),local=new T.Matrix4(),normal=new T.Matrix3(),v=new T.Vector3()
 let base=0,cursor=0
 for(const {geometry:g,material:m,matrix} of parts){
    local.multiplyMatrices(origin,matrix)
    normal.getNormalMatrix(local)
    const {position:p,normal:n,color:c}=g.attributes
    const paint=m.vertexColors&&c
    for(let i=0;i<p.count;i++){
       const j=(base+i)*3
       v.fromBufferAttribute(p,i).applyMatrix4(local).toArray(positions,j)
       v.fromBufferAttribute(n,i).applyNormalMatrix(normal).multiplyScalar(32767).toArray(normals,j)
       colors[j]=m.color.r*(paint?c.getX(i):1)
       colors[j+1]=m.color.g*(paint?c.getY(i):1)
       colors[j+2]=m.color.b*(paint?c.getZ(i):1)
       finish[(base+i)*2]=Math.round(m.roughness*255)
       finish[(base+i)*2+1]=Math.round(m.metalness*255)
    }
    const count=(g.index??p).count
    for(let i=0;i<count;i++)index[cursor++]=base+(g.index?g.index.getX(i):i)
    base+=p.count
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.BufferAttribute(positions,3))
 g.setAttribute('normal',new T.BufferAttribute(normals,3,true))
 g.setAttribute('color',new T.BufferAttribute(colors,3))
 g.setAttribute('surface',new T.BufferAttribute(finish,2,true))
 g.setIndex(new T.BufferAttribute(index,1))
 return g
}

function capture(o){
 const m=o.material
 return {o,parent:o.parent,geometry:o.geometry,material:m,matrix:o.matrix.clone(),color:m.color.clone(),
    rough:m.roughness,metal:m.metalness,version:o.geometry.attributes.position.version}
}

// A pressed switch, changing ink, cutaway or independently moving part
// immediately gets its own draw again. Motion of the common pivot is free.
function intact(part){
 const {o,material:m,geometry:g}=part
 return o.visible&&o.parent===part.parent&&o.material===m&&m.visible&&o.geometry===g&&g.attributes.position.version===part.version&&
   o.matrix.equals(part.matrix)&&!m.transparent&&!m.transmission&&m.depthWrite&&
   m.color.equals(part.color)&&m.roughness===part.rough&&m.metalness===part.metal&&
   !m.map&&!m.emissive.r&&!m.emissive.g&&!m.emissive.b
}

export async function phoneBatches(scene,material,yieldInput){
 let start=performance.now()
 const lists=[new Map(),new Map()],batches=[]
 const ink=material.clone()
 ink.toneMapped=false
 scene.traverseVisible(o=>{
    if(!canJoin(o))return
    const map=lists[Number(o.material.toneMapped)]
    if(!map.has(o.parent))map.set(o.parent,[])
    map.get(o.parent).push(o)
 })
 for(const map of lists)for(const [parent,list] of map){
    if(list.length<2)continue
    if(performance.now()-start>8){
       await yieldInput()
       start=performance.now()
    }
    const parts=list.map(capture)
    batches.push({parent,parts,geometry:combine(parts),material:list[0].material.toneMapped?material:ink,active:false})
 }
 function apply(){
    for(const batch of batches){
       const {parent,parts}=batch
       if(!parent.visible||!parts.every(intact))continue
       batch.active=true
       parts[0].o.geometry=batch.geometry
       parts[0].o.material=batch.material
       for(let i=1;i<parts.length;i++)parts[i].o.visible=false
    }
 }
 function restore(){
    for(const batch of batches){
       if(!batch.active)continue
       batch.active=false
       const parts=batch.parts
       parts[0].o.geometry=parts[0].geometry
       parts[0].o.material=parts[0].material
       for(let i=1;i<parts.length;i++)parts[i].o.visible=true
    }
 }
 return {apply,restore}
}
