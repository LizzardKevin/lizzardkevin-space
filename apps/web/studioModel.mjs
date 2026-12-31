import { MeshoptSimplifier as S } from 'meshoptimizer/simplifier'
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { join } from 'node:path'
import { packScene } from './packScene.ts'

function unpack(block) {
 const end=20+block.readUInt32LE(12)
 if (block.readUInt32LE(8)!==block.length||block.readUInt32LE(end+4)!==0x004e4942) throw Error('GLB chunk size')
 const g=JSON.parse(block.subarray(20,end))
 return [g,block.subarray(end+8)]
}
function pack(g,bin) {
 let json=Buffer.from(JSON.stringify(g),'utf8')
 json=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)])
 return Buffer.concat([Buffer.from(new Uint32Array([0x46546c67,2,28+json.length+bin.length,json.length,0x4e4f534a]).buffer),json,
   Buffer.from(new Uint32Array([bin.length,0x004e4942]).buffer),bin])
}
function lighten(g,data){
 const ranges=[],views=[],accessors=[],meshes=[],cache=new Map()
 let size=0,before=0,after=0
 const addBlock=(b,target)=>{
   const view={byteLength:b.length,byteOffset:size,buffer:0}
   if(target)view.target=target
   const padding=Buffer.alloc((4-(b.length%4))%4)
   ranges.push(b,padding)
   size+=b.length+padding.length
   return views.push(view)-1
 }
 const sub=i=>{
   const {byteOffset:off=0,byteLength:len}=g.bufferViews[i]
   return data.subarray(off,off+len)
 }
 function read(id){
    const a=g.accessors[id],raw=sub(a.bufferView)
    const C={5123:Uint16Array,5125:Uint32Array,5126:Float32Array}[a.componentType]
    return new C(raw.buffer,raw.byteOffset,raw.length/C.BYTES_PER_ELEMENT)
 }
 function write(id,arr,isIndex=false){
    const old=g.accessors[id]
    const a={...old,bufferView:addBlock(Buffer.from(arr.buffer,arr.byteOffset,arr.byteLength),isIndex?34963:34962)}
    a.count=arr.length/({VEC2:2,VEC3:3,VEC4:4,SCALAR:1}[a.type])
    if((a.min||a.max)&&a.type==='VEC3'){
       a.min=[Infinity,Infinity,Infinity];a.max=[-Infinity,-Infinity,-Infinity]
       for(let i=0;i<arr.length;i++){
         a.min[i%3]=Math.min(a.min[i%3],arr[i]);a.max[i%3]=Math.max(a.max[i%3],arr[i])
       }
    }
    return accessors.push(a)-1
 }
 for(const image of g.images||[])image.bufferView=addBlock(sub(image.bufferView))
 for(const node of g.nodes){
   if(node.mesh===undefined)continue
   const mesh=g.meshes[node.mesh]
   const p=mesh.primitives[0],name=node.name
   const attrs=p.attributes
   const key=JSON.stringify([p.indices,attrs])
   before+=g.accessors[p.indices].count/3
   // The four live displays have a procedural representation, including every cell.
   if(/^(A_Matrix_|[TQ]_Pixels_|K_Lines_)/.test(name)){delete node.mesh;delete node.extras;continue}
   if(!cache.has(key)){
     const pos=read(attrs.POSITION),norm=read(attrs.NORMAL)
     let index=read(p.indices),map=null,count=0
     const disc=name.startsWith('VD_')
     const retain=/^(MS_|A_(GlassCarrier|Glint|LightTrap|PolishedEdge|Frit|InnerEtch|BlackGlass|CircuitPlane)|HP_Flex|VR_(Title|Face|Stamp|Paper)|VD_(Arc|Stamp)|S_(OpenGrille|Porcelain)|T_MachinedPlate|K_(Play|Next|Tape|Emboss|Grip|KnobFace|PolishedEdge|Drum)|Q_Knob3|T_Confirm|VP_.*Symbol|VR_Arch|.*_FrontReturn)/.test(name)
     if(!retain&&attrs.TEXCOORD_0===undefined&&index.length>=600){
        const error=disc?.000105:.000047
        // Respect the original normal discontinuities on the polished edge.
        const [result]=S.simplifyWithAttributes(new Uint32Array(index),pos,3,norm,3,[.00017,.00017,.00017],null,
             Math.max(84,3*Math.round(index.length/3*(disc?.068:.25))),error,['ErrorAbsolute'])
        if(result.length>=48&&result.length<index.length*.95){
            const copy=result.slice()
            ;[map,count]=S.compactMesh(copy)
            index=(index instanceof Uint16Array)?new Uint16Array(copy):copy
        }
     }
     const out={}
     for(const [name,id] of Object.entries(attrs)){
        let ar=read(id)
        if(map){
           const re=new Float32Array(count*3)
           for(let j=0;j<map.length;j++)if(map[j]<count){
             const u=map[j]*3
             re[u]=ar[j*3];re[u+1]=ar[j*3+1];re[u+2]=ar[j*3+2]
           }
           ar=re
        }
        out[name]=write(id,ar)
     }
     cache.set(key,{attributes:out,indices:write(p.indices,index,true)})
   }
   const reduced=cache.get(key)
   after+=accessors[reduced.indices].count/3
   node.mesh=meshes.push({...mesh,primitives:[{...p,...reduced}]})-1
 }
 const result=pack({...g,bufferViews:views,buffers:[{byteLength:size}],meshes,accessors},Buffer.concat(ranges))
 console.log('Web triangles',before,'=>',after,'bytes',result.length)
 return result
}

export async function studioModel(root) {
  await S.ready
  const [json, data] = unpack(readFileSync(join(root,'studio/models/SPACE-B.glb')))
  const display = lighten(json, data)
  const packed = await packScene(display)
  return gzipSync(packed, {level:9})
}
