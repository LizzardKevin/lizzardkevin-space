// Capture the authored resting transforms from a local Vite dev server. The
// hook exists only in this browser's intercepted module, never in a build.
// Geometry stays indexed. Pack position, octahedral normal, tint and atlas
// coordinates into 16 bytes per vertex and two batches (solid / clear).
import {createRequire} from 'node:module'
import {readFileSync,writeFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {MeshoptSimplifier as S} from 'meshoptimizer/simplifier'
import {MeshoptEncoder as E} from 'meshoptimizer/encoder'
const {chromium,devices}=createRequire(import.meta.url)(process.env.SPACE_PLAYWRIGHT_MODULE)
const base=new URL(process.argv[2])
if(!['localhost','127.0.0.1'].includes(base.hostname))throw Error('Use a local STUDIO dev server')

async function capture(){
 const a=window.phoneExport
 const v=a.camera.position.clone(),n=v.clone(),mat=a.camera.matrixWorld.clone(),normal=a.camera.matrixWorld.clone()
 const packed=[],faces=[],clear=[],parts=[[],[]]
 const atlas=document.createElement('canvas')
 atlas.width=atlas.height=1024
 const pen=atlas.getContext('2d'),tiles=new Map()
 function tile(texture){
   if(!texture?.image)return
   if(tiles.has(texture))return tiles.get(texture)
   const i=tiles.size
   if(i>=64)throw Error("STUDIO texture atlas is full")
   const x=128*(i%8)+2,y=128*Math.floor(i/8)+2
   pen.drawImage(texture.image,x,y,124,124)
   const t=(u,v)=>(Math.round((x+123*u)*64)|Math.round((y+123*(texture.flipY?1-v:v))*64)<<16)
   tiles.set(texture,t)
   return t
 }
 function screen(){

   const c=document.createElement('canvas');c.width=384;c.height=192
   const ctx=c.getContext('2d')
   ctx.fillStyle='#bdbebd';ctx.fillRect(0,0,384,192)
   ctx.fillStyle='white';ctx.font='bold 66px sans-serif';ctx.textAlign='center';ctx.fillText('STUDIO',192,116)
   return {image:c,flipY:true}
 }
 const original=a.scene
 original.updateMatrixWorld(true)
 const quantize=t=>Math.max(-127,Math.min(127,Math.round(t*127)))&255
 const srgb=t=>Math.round(255*Math.min(1,Math.pow(Math.max(0,t),1/2.2)))
 function mesh(o,m,matrix,group){
   const {position,normal:norm,color}=o.geometry.attributes
   const sleeve=m.name.startsWith('VR_')&&m.isShaderMaterial
   const led=o.name==='ActiveMatrix'
   if(!position||!norm||!m.visible||(!m.color&&!sleeve&&!led)||!m.depthTest)return
   const uv=o.geometry.attributes.uv
   // The twelve spine titles are normally inked in a custom shader.
   if(o.name.startsWith('VR_Paper_')){
      for(const sibling of o.parent.children){
         if(!/^VR_(Title|Stamp|Face)_/.test(sibling.name)||!sibling.name.endsWith(o.name.slice(-4)))continue
         mesh(sibling,sibling.material,sibling.matrixWorld)
      }
   }
   const texture=uv&&!o.name.startsWith("A7_")?tile(led?screen():m.map):null
   const index=o.geometry.index
   const mask=sleeve||m.transmission>0||m.name==='Tactile / LensCrystal'
   const alpha=led?.99:sleeve?.16:mask?.32:m.transparent?Math.min(.98,m.opacity):1
   if(alpha<.07)return
   const dest=alpha<1?clear:faces
   const base=packed.length/4
   normal.copy(matrix).invert().transpose()
   const tint=m.color?.clone()??a.chosen('S_Porcelain').material.color.clone()
   if(mask)tint.setRGB(.46,.53,.6)
   const finish= Math.min(7,Math.round((m.metalness??0)*7))
   for(let i=0;i<position.count;i++){
     v.fromBufferAttribute(position,i).applyMatrix4(matrix)
     n.fromBufferAttribute(norm,i).transformDirection(normal)
     const len=Math.abs(n.x)+Math.abs(n.y)+Math.abs(n.z)||1
     let x=n.x/len,y=n.y/len
     if(n.z<0)[x,y]=[(1-Math.abs(y))*Math.sign(x||1),(1-Math.abs(x))*Math.sign(y||1)]
     const q=t=>Math.round(t*36000)&65535
     const r=srgb(tint.r*(color?color.getX(i):1)),g=srgb(tint.g*(color?color.getY(i):1)),b=srgb(tint.b*(color?color.getZ(i):1))
     packed.push(q(v.x)|(q(v.y)<<16),q(v.z)|(quantize(x)<<16)|(quantize(y)<<24),r|(g<<8)|(b<<16)|((Math.round(alpha*31)+32*finish)<<24),texture?texture(uv.getX(i),uv.getY(i)):0)
   }
   const limit=group?group.start+group.count:(index||position).count
   let slot=0
   for(let node=o;node;node=node.parent){
      const lp=/^(?:VD_Disc|VR_Sleeve)_(\d+)$/.exec(node.name)
      if(lp){slot=Number(lp[1]);break}
      if(node.name==='Carry_SD1'){slot=7;break}
      const usb=/^Carry_USB(\d+)$/.exec(node.name)
      if(usb){slot=7+Number(usb[1]);break}
      if(node.name==='Banyan'){slot=11;break}
      if(node.name==='Archive_book'){slot=12;break}
      if(node.name==='ActiveMatrix'){slot=13;break}
   }
   parts[dest===faces?0:1].push({name:o.name,slot,base,vertices:position.count,offset:dest.length,length:limit-(group?.start??0)})
   for(let i=group?.start??0;i<limit;i++)dest.push(base+(index?index.getX(i):i))
 }
 original.traverseVisible(o=>{
    if(!o.isMesh||o.geometry.isInstancedBufferGeometry)return
    for(let i=0;i<(o.isInstancedMesh?o.count:1);i++){
     if(o.isInstancedMesh){o.getMatrixAt(i,mat);mat.premultiply(o.matrixWorld)}else mat.copy(o.matrixWorld)
     if(Array.isArray(o.material))for(const g of o.geometry.groups)mesh(o,o.material[g.materialIndex],mat,g)
     else mesh(o,o.material,mat)
    }
 })
 function encode(a){
   const data=new Uint8Array(new Uint32Array(a).buffer)
   const strings=[]
   for(let i=0;i<data.length;i+=24576)strings.push(btoa(String.fromCharCode(...data.subarray(i,i+24576))))
   return strings.join('')
 }
 return [...[packed,faces,clear].map(encode),atlas.toDataURL('image/webp',.93).split(',')[1],parts]
}

// Preserve the original simplification of moving targets and their nearby
// occluders. Grille openings depend on small bevels. The large, nearly flat
// coloured records need far fewer faces to carry the same printed texture.
function budget(name,precise){
 if(precise||/^(A7_Barrel|HP_._Grille|K_(Grip|KnobFace|PolishedEdge)|T_Confirm|A_(Polished|Glass))/.test(name))return [.16,.00048]
 if(/^S_(OpenGrille|Porcelain)/.test(name))return [.2,.00024]
 if(/^VD_/.test(name))return [.023,.00048]
 if(/^(A7_|HP_)/.test(name))return [.073,.00092]
 return [.055,.001]
}

function trim(vertices,indices,parts){
 const result=new Uint32Array(indices.length)
 let end=0
 const xyz=new Int16Array(vertices.buffer,vertices.byteOffset,vertices.length*2)
 const bytes=new Uint8Array(vertices.buffer,vertices.byteOffset,vertices.byteLength)
 for(const {name,base,vertices:count,offset,length} of parts){
    const full=indices.subarray(offset,offset+length)
    // The print is extruded just 0.05 mm. Keep its entire outward face,
    // including holes in the lettering. Neither its back nor its edge is
    // visible on the sleeve paper or on either side of the disc.
    const text=/^(VR_(Stamp|Title|Face)|VD_(Arc|Stamp))/.test(name)
    if(text){
       const axis=name.startsWith('VR_')?2:0
       const sign=name.includes('_B_')&&axis===0?-1:1
       const previous=end
       let face=-Infinity
       for(let i=base;i<base+count;i++)face=Math.max(face,sign*xyz[i*8+axis])
       for(let j=0;j<full.length;j+=3){
          if(sign*xyz[full[j]*8+axis]===face&&sign*xyz[full[j+1]*8+axis]===face&&sign*xyz[full[j+2]*8+axis]===face){
            result[end++]=full[j];result[end++]=full[j+1];result[end++]=full[j+2]
          }
       }
       if(end===previous)throw Error('Missing printed face '+name)
       continue
    }
    const precise=/^(Banyan|Carry|Archive|VR_|MS_|Rods)/.test(name)
    if(length<(precise?504:192)||/^(VR_Paper|MS_Print|K_Tape|VD_(Label|Eyelet|Border|Mark)|T_IDSticker)/.test(name)){
       result.set(full,end);end+=length;continue
    }
    const position=new Float32Array(count*3),channels=new Float32Array(count*7)
    for(let i=0;i<count;i++){
       const k=base+i
       for(let j=0;j<3;j++)position[i*3+j]=xyz[8*k+j]/36000
       for(let j=0;j<2;j++)channels[i*7+j]=(bytes[16*k+6+j]<<24>>24)/127
       for(let j=0;j<3;j++)channels[i*7+j+2]=bytes[16*k+8+j]/255
       channels[i*7+5]=(vertices[k*4+3]&65535)/65535
       channels[i*7+6]=(vertices[k*4+3]>>>16)/65535
    }
    const local=full.map(x=>x-base)
    const [fraction,err]=budget(name,precise)
    const [simple]=S.simplifyWithAttributes(local,position,3,channels,7,
       [.00012,.00012,.00038,.00038,.00038,.001,.001],null,
       Math.max(precise?72:24,Math.round(length*fraction/3)*3),err,['ErrorAbsolute','Permissive'])
    if(simple.length<(precise?36:12)){result.set(full,end);end+=length;continue}
    for(const x of simple)result[end++]=base+x
 }
 return result.subarray(0,end)
}

const browser=await chromium.launch({executablePath:process.env.SPACE_CHROMIUM_EXECUTABLE,args:['--enable-gpu','--ignore-gpu-blocklist','--mute-audio','--no-proxy-server']})
try{
 const page=await browser.newPage({...devices['iPhone 13'],viewport:{width:390,height:844},deviceScaleFactor:1,colorScheme:'light',reducedMotion:'reduce',locale:'zh-CN'})
 await page.route('**/studio/Web/main.mjs*',async route=>{
    const response=await route.fetch()
    const body=(await response.text()).replace(/const rig\s*=\s*(?:await\s+)?machine\(/,'window.phoneExport=a;$&')
    await route.fulfill({response,body})
 })
 page.on('pageerror',error=>console.error(error.message))
 await page.goto(new URL('studio/touch.html',base).href)
 await page.waitForFunction(()=>window.phoneExport&&document.querySelector('#busy')?.hidden)
 const data=await page.evaluate(capture)
 const [verts,solid,transparent]=data.slice(0,3).map(text=>{const b=Buffer.from(text,'base64');return new Uint32Array(b.buffer,b.byteOffset,b.length/4)})
 await Promise.all([E.ready,S.ready])
 const faces=trim(verts,solid,data[4][0]),glass=trim(verts,transparent,data[4][1])
 console.log('Mobile start triangles',(solid.length+transparent.length)/3,'=>',(faces.length+glass.length)/3)
 const indices=new Uint32Array(faces.length+glass.length);indices.set(faces);indices.set(glass,faces.length)
 const [remap,count]=E.reorderMesh(indices,false,true)
 // A byte per vertex compresses to a few hundred bytes of contiguous runs.
 // This lets the drawer lift a disc, SD card or USB drive before the rig loads.
 const slots=new Uint8Array(count)
 for(const {base,vertices,slot} of data[4].flat()){
    if(slot)for(let i=base;i<base+vertices;i++)if(remap[i]<count)slots[remap[i]]=slot
 }
 for(let i=1;i<=13;i++)if(!slots.includes(i))throw Error('Missing touch target '+i)
 const vertices=new Uint32Array(count*4)
 for(let i=0;i<verts.length/4;i++)if(remap[i]<count)for(let j=0;j<4;j++)vertices[4*remap[i]+j]=verts[4*i+j]
 const vertexData=E.encodeVertexBufferLevel(new Uint8Array(vertices.buffer),count,16,3,1),idx=E.encodeIndexBuffer(new Uint8Array(indices.buffer),indices.length,4)
 const outline=new Float32Array(JSON.parse(readFileSync(new URL('../studio/assembly.json',import.meta.url))).outline.flat())
 const header=new Uint32Array([count,faces.length,glass.length,vertexData.length,outline.length])
 const raw=gzipSync(Buffer.concat([Buffer.from(header.buffer),Buffer.from(outline.buffer),slots,vertexData,idx]),{level:9})
 console.log(count,indices.length/3,vertexData.length,idx.length,raw.length)

 writeFileSync(new URL('../src/mobile/cabinet.bin',import.meta.url),raw)
 writeFileSync(new URL('../src/mobile/cabinet.webp',import.meta.url),Buffer.from(data[3],'base64'))
}finally{await browser.close()}
