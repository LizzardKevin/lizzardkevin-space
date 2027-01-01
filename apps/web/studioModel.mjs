import { MeshoptEncoder as E } from 'meshoptimizer/encoder'
import { execFileSync } from 'node:child_process'
import ffmpeg from 'ffmpeg-static'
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
export function phoneImage(source,size,quality) {
 const data=execFileSync(ffmpeg,['-hide_banner','-loglevel','error','-i','pipe:0','-vf','scale='+size+':-1:flags=lanczos',
   '-c:v','libwebp','-quality',String(quality),'-compression_level','5','-frames:v','1','-f','image2pipe','pipe:1'],
   {input:source,maxBuffer:8*1024*1024,windowsHide:true})
 if(data.toString('ascii',8,12)!=='WEBP'||data.readUInt32LE(4)+8!==data.length)throw Error('Incomplete phone texture')
 return data
}
// Mobile uses its own analytic surface shader. Only the base colour and
// emissive artwork are sampled. Repack the colour images for handset close-ups.
function phoneTextures(g){
 const refs=[]
 for(const m of g.materials){
   if(m.name.startsWith('HP_'))delete m.normalTexture
   for(const group of [m,m.pbrMetallicRoughness,...Object.values(m.extensions??{})]){
     for(const [key,value] of Object.entries(group??{}))if(key.endsWith('Texture'))refs.push(value)
   }
 }
 const textures=[],images=[],map=new Map()
 for(const ref of refs){
   if(!map.has(ref.index)){
     const t=g.textures[ref.index]
     map.set(ref.index,textures.length)
     const {source,...sampler}=t
     textures.push({...sampler,extensions:{EXT_texture_webp:{source:images.length}}})
     images.push(g.images[t.source])
   }
   ref.index=map.get(ref.index)
 }
 g.textures=textures;g.images=images
 g.extensionsUsed=[...(g.extensionsUsed??[]),'EXT_texture_webp']
 g.extensionsRequired=[...(g.extensionsRequired??[]),'EXT_texture_webp']
}

// Keep the original buffer when rounding would distort a narrow fillet.
// The cross product tests winding, area and face-normal changes together.
function positionGrid(source,index,bits=18){
 const scale=2**bits,grid=source.map(x=>Math.round(x*scale)/scale)
 function cross(p,a,b,c){
   const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2]
   const u=p[c]-p[a],v=p[c+1]-p[a+1],w=p[c+2]-p[a+2]
   return [y*w-z*v,z*u-x*w,x*v-y*u]
 }
 for(let i=0;i<index.length;i+=3){
   const a=index[i]*3,b=index[i+1]*3,c=index[i+2]*3
   const [x,y,z]=cross(source,a,b,c),[u,v,w]=cross(grid,a,b,c)
   if(Math.hypot(x-u,y-v,z-w)>.1*Math.hypot(x,y,z))return bits<22?positionGrid(source,index,bits+2):source
 }
 return grid
}
function lighten(g,data,touch){
 if(touch)phoneTextures(g)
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
 for(const image of g.images||[]){
   const source=sub(image.bufferView)
   if(touch){
     const size=image.name==='MS_Artwork'?1024:image.name==='HP_fibre'?320:512
     const encoded=phoneImage(source,size,image.name==='MS_Artwork'?93:81)
     image.mimeType='image/webp'
     image.bufferView=addBlock(encoded)
   }else image.bufferView=addBlock(source)
 }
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
     for(const [attribute,id] of Object.entries(attrs)){
        if(touch&&attribute==='TANGENT'&&name.startsWith('HP_'))continue
        let ar=read(id)
        if(map){
           const re=new Float32Array(count*3)
           for(let j=0;j<map.length;j++)if(map[j]<count){
             const u=map[j]*3
             re[u]=ar[j*3];re[u+1]=ar[j*3+1];re[u+2]=ar[j*3+2]
           }
           ar=re
        }
        if(touch&&name!=='HP_Flex'){
          if(attribute==='NORMAL')ar=ar.map(x=>Math.round(x*1024)/1024)
          if(attribute==='POSITION')ar=positionGrid(ar,index)
        }
        out[attribute]=write(id,ar)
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

// EXPONENTIAL restores ordinary Float32 triplets in the existing loader.
async function phonePack(display){
 await E.ready
 const [g,bytes]=unpack(display),changed=new Map()
 for(const mesh of g.meshes){
   if(mesh.name==='HP_Flex')continue
   for(const [name,id] of Object.entries(mesh.primitives[0].attributes)){
     if(name!=='NORMAL')continue
     const {bufferView:v,count}=g.accessors[id],view=g.bufferViews[v]
     if(view.byteLength<512||changed.has(v))continue
     const src=bytes.subarray(view.byteOffset,view.byteOffset+view.byteLength)
     const data=new Float32Array(src.buffer,src.byteOffset,count*3)
     const encoded=E.encodeFilterExp(data,count,12,12,'SharedComponent')
     changed.set(v,Buffer.from(src))
     src.set(encoded)
   }
 }
 const [model,payload]=unpack(await packScene(display))
 for(const [index,original] of changed){
   const view=model.bufferViews[index],compressed=view.extensions?.EXT_meshopt_compression
   if(compressed)compressed.filter='EXPONENTIAL'
   else payload.set(original,view.byteOffset)
 }
 return pack(model,payload)
}

export async function studioModel(root,touch=false) {
  await S.ready
  const [json, data] = unpack(readFileSync(join(root,'studio/models/SPACE-B.glb')))
  const display = lighten(json, data, touch)
  const packed = touch?await phonePack(display):await packScene(display)
  return gzipSync(packed, {level:9})
}
