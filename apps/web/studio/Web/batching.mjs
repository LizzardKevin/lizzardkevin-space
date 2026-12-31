import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
// Group only non-articulating parts. Pivots for the dials, media, meters,
// headphone cable and pressable switches must survive batching.
export function batch(root,adjustable){
 root.updateMatrixWorld(true)
 const lists=new Map()
 root.traverse(o=>{
   if(!o.isMesh||o.material.transparent||o.material.transmission||o.geometry.attributes.uv||adjustable.has(o.name))return
   if(!/^(Rods_|A_(Logic|Chassis|Crossbeam)|H_(USB|Circuit|SD|Power)|S_(TrebleBasket|BassBasket|Baffle|Volume)|[QKT]_(Engine|Transport|Electronics|Mechanism|Body|Cartridge|Encoders|Board|Printer|Inner|Chassis|Print|Carriage|Bridge|Harness|Base)|VP_(Mechanism|Bed)|HP_(Hanger|Headset|[LR]_Cup|[LR]_Suspension)|Carry_(USB|SD))/.test(o.parent.name))return
   if(/^HP_(Flex|Shoe|Stop|Saddle)$/.test(o.name)||o.name==='S_OpenGrille'||o.name.startsWith('A_Matrix'))return
   const parent=o.name.startsWith('Rods_')?root.getObjectByName('Rods_Assembly'):o.parent
   const key=parent.uuid+o.material.uuid
   if(!lists.has(key))lists.set(key,{group:parent,list:[]})
   lists.get(key).list.push(o)
 })
 for(const {group,list} of lists.values()){
    if(list.length<2)continue
    const inv=group.matrixWorld.clone().invert()
    const parts=list.map(o=>o.geometry.clone().applyMatrix4(new T.Matrix4().multiplyMatrices(inv,o.matrixWorld)))
    const mesh=new T.Mesh(mergeGeometries(parts),list[0].material)
    mesh.name='Static_'+list[0].name
    group.add(mesh)
    for(const o of list)o.visible=false
    for(const part of parts)part.dispose()
 }
}
