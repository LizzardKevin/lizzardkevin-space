import * as T from 'three'
import { unzlibSync } from 'three/addons/libs/fflate.module.js'
import { print } from './ink.mjs'
import {etch,grooves,vinylUV} from './vinyl.mjs'
import { PI,tau,min,max,cos,sin,abs,geometry,mesh,V } from './shape.mjs'

function map(data,w,h,label,srgb=false){
 const t=new T.DataTexture(data,w,h,T.RGBAFormat)
 t.name=label
 t.anisotropy=8
 t.generateMipmaps=true;t.minFilter=T.LinearMipMapLinearFilter;t.magFilter=T.LinearFilter
 t.wrapS=t.wrapT=T.RepeatWrapping
 if(srgb)t.colorSpace=T.SRGBColorSpace
 t.needsUpdate=true
 return t
}
function transfer(){
 const {w,h,data}=print
 const a=unzlibSync(Uint8Array.from(atob(data),c=>c.charCodeAt(0)))
 const colors=new Uint8Array(w*h*4)
 colors.fill(255)
 for(let j=0;j<h;j++)for(let i=0;i<w;i++)colors[4*((h-j-1)*w+i)+3]=a[j*w+i]
 return map(colors,w,h,'Print',true)
}
function* relief(id,N,pixel,flat=false){
 const s=new Uint8ClampedArray(N*N*4),n=flat?null:new Uint8ClampedArray(s.length)
 let seed=59337
 const random=()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296
 for(let j=0,t=0;j<N;j++){
  if(j%32===0)yield
  for(let i=0;i<N;i++,t+=4){
   const [value,dx,dy]=pixel((i+.5)/N,(j+.5)/N,random)
   if(n){
    const len=127.4/Math.hypot(dx,dy,1)
    n[t]=128+dx*len;n[t+1]=128+dy*len;n[t+2]=128+len;n[t+3]=255
   }
   s[t]=s[t+1]=s[t+2]=value;s[t+3]=255
  }
 }
 return {normalMap:n&&map(new Uint8Array(n.buffer),N,N,id+'_relief'),map:map(new Uint8Array(s.buffer),N,N,id+'_grain',true)}
}
// Interlocking equilateral panels of the grey vinyl. The two line directions
// at a chevron share phase. The facets are shallow scored film, not separate blocks.
const lay=[0,2,1,0,1,2,2,1, 1,0,2,1,2,0,0,2, 2,1,0,2,0,1,1,0, 0,2,1,0,2,1,2,1]
function skin(x,y,random){
 const v=y*4,u=4*x-.5*v+2
 const h=Math.floor(u),k=Math.floor(v)
 const a=u-h,b=v-k,inv=a+b>1
 const weights=inv?[1-a,1-b,a+b-1]:[a,b,1-a-b]
 const i=(h&3)*2+(k&3)*8+(inv?1:0)
 let d=lay[i]
 if((i%5===0||i%7===0)&&weights[(d+1)%3]<weights[d])d=(d+1)%3
 const stripe=weights[d]*14.0
 const g=inv?-1:1
 const X=[-.8660254,0,.8660254][d],Y=[.5,-1,.5][d]
 const edge=min(...weights)
 return grooves(stripe,g*X,g*Y,(i*13%11)*2.8-14,random,edge<.0054)
}
function pebble(x,y,r){
 const u=x*10,v=y*12
 const j=Math.floor(v)
 let a=(u+(j&1)*.5)%1-.5,b=(v-j-.5)*.892
 const side=abs(a)*.5+.8660254*abs(b)
 const flat=abs(a)>side
 const d=max(abs(a),side)
 const edge=max(0,1-abs(d-.396)*11.58)
 const grain=(r()-.5)
 const k=edge*.428
 return [232-39*edge-15*d+31*grain,k*Math.sign(a)*(flat?1:.5)+grain*.16,k*Math.sign(b)*(flat?0:.866)+.18*(r()-.5)]
}
function turning(x,y,r){
 const u=x-.5,v=y-.5,d=Math.hypot(u,v)+1e-6
 const a=Math.atan2(v,u),rill=sin(134*tau*d)
 const grain=(r()-.5)*.166,shine=cos(2*a+.91)
 const rise=.095*rill+grain+.142*shine
 return [211+31*shine+6*rill+grain*94,u/d*rise,v/d*rise]
}
function twill(x,y,r){
 const u=x*16,v=y*20
 let a=tau*(u+.19*sin(v*PI)),b=tau*v
 return [184+27*cos(a)+13*cos(b)+53*(r()-.5),sin(a)*.44,sin(b)*.41]
}
const maps=new Map()
function* textures(touch){
 // The touch shader reads the coloured grain only. Sample the film at
 // handset close-up density and retain the full legend atlas for every dial.
 if(!maps.has(touch)){
  const cuts=touch?512:1280
  maps.set(touch,{
   metal:yield* relief('Turned aluminium',320,turning,touch),
   foil:yield* relief('Slate',touch?256:640,skin,touch),
   cuts:yield* relief('Graphite film',cuts,etch(cuts),touch),
   leather:yield* relief('Grip',256,pebble,touch),
   weave:yield* relief('Ash',256,twill,touch),ink:transfer()
  })
 }
 return maps.get(touch)
}
export function* finishes(touch=false){
 const {metal,foil,cuts,leather,weave,ink}=yield* textures(touch)
 const m={}
 function surface(name,metalness,roughness,opt={}){
  const a=new T.MeshStandardMaterial({name,vertexColors:true,metalness,roughness,...opt})
  return (key,color,project=0)=>m[key]={base:a,color:new T.Color(color),project}
 }
 const anodized=surface('Oxide',.72,.335)
 anodized('black',0x252527);anodized('matte',0x363638);anodized('screw',0x54545a);anodized('lip',0x4a4b50);anodized('jet',0x121318)
 const brushed=surface('Spin finish',.77,.418,metal)
 brushed('shutter',0x79797b);brushed('dial',0x38383b)
 const satin=surface('Satin',.92,.265)
 satin('silver',0xd5d3cc);satin('steel',0x919399);satin('gun',0x57565c);satin('graphite',0x393b3e);satin('orange',0xf16b19);satin('copper',0xbb4410);satin('gold',0xe1bc77)
 const polymer=surface('Sculpted',.09,.59)
 polymer('shell',0x1f2022);polymer('seal',0x151517);polymer('seam',0x060609);polymer('rubber',0x252527);polymer('rubber2',0x393939);polymer('stitch',0xd5a16d);polymer('blue',0x217590)
 const key=surface('Legend',.21,.43,{map:ink,alphaTest:.31,alphaToCoverage:true})
 key('chalk',0xfffef6);key('paper',0xefece1);key('orangeType',0xffbf43);key('red',0xf5452b);key('accent',0xe01b13);key('teal',0x00ae9d);key('key',0x222226);key('rim',0x393a40);key('deep',0x111115);key('typeMetal',0xb5b5ae);key('emboss',0x6b4830);key('hole',0x08080a)
 const pattern=surface('Folded graphite',.51,.392,{...foil,normalScale:new T.Vector2(.85,.85)})
 pattern('skin',0x626261,57.6);pattern('shadowSkin',0x575756,57.6);pattern('topSkin',0x686867,57.6)
 const traced=surface('Cut graphite',.55,.345,{...cuts,normalScale:new T.Vector2(.92,.92)})
 for(const [index,tag] of ['lidSkin','prismSkin','nameSkin','deckSkin'].entries())traced(tag,index===0||index===3?0x6a6968:0x595857,64).panel=index
 const leatherette=surface('Embossed grip',.04,.63,leather)
 leatherette('grip',0x343437,17.2);leatherette('thumb',0x343437,17.2)
 const webbing=surface('Herringbone',.05,.81,weave)
 webbing('ash',0x89878b,10.5);webbing('hem',0x555459,4.8);webbing('cord',0x363638,2.6)
 surface('Vachetta',.02,.7,{...leather,normalScale:new T.Vector2(.31,.31)})('tan',0xc48758,9.5)
 const gloss=surface('Polished',.39,.18)
 gloss('redEdge',0xe41c0e);gloss('clearBlack',0x090914);gloss('lcdEdge',0x181722);gloss('lamp',0x46222a);gloss('finder',0x233336)
 return m
}
export const whiteUV=[48/print.w,1-48/print.h]
export function label(parent,m,id,x,y,z,w,h,rot=null,warp=null,splits=1,ys=1){
 const {dict,w:W,h:H}=print
 if(!dict[id])throw Error('图版缺字 '+id)
 const [a,b,c,d]=dict[id],v=[],uv=[],ix=[]
 if(!h)h=w*d/c
 for(let j=0;j<=ys;j++)for(let i=0;i<=splits;i++){
  let u=i/splits,s=j/ys
  const xx=(u-.5)*w,yy=(s-.5)*h
  const xyz=warp?warp(xx,yy):[xx,yy,0]
  v.push(...xyz);uv.push((a+c*u)/W,1-(b+d*(1-s))/H)
  if(i<splits&&j<ys){let k=i+j*(splits+1);ix.push(k,k+1,k+splits+2,k,k+splits+2,k+splits+1)}
 }
 const g=geometry(v,ix,uv);g.userData.stamp=true
 return mesh(parent,g,m,x,y,z,rot)
}
// On the barrel, positive angle runs from twelve o'clock towards the grip, seen by the photographer.
export function band(p,m,str,r,z,angle,w,h,inside=false,slope=0){
 const sign=inside?-1:1
 return label(p,m,str,0,0,0,w,h,null,(u,v)=>{
  let a=angle+u/r*sign,q=r+slope*v
  return [-sin(a)*q,cos(a)*q,z+v]
 },max(2,Math.ceil(w/1.1)))
}
function project(g,scale,panel,film) {
 // Project each face in real units. Duplicate only the vertices that meet across a projection seam.
 const pos=g.attributes.position,idx=g.index,norm=g.attributes.normal
 const count=idx?idx.count:pos.count,ix=[],v=[],n=[],uv=[]
 const cache=new Int32Array(pos.count*3)
 const A=V(),B=V(),C=V()
 for(let j=0;j<count;j+=3){
  const a=idx?idx.getX(j):j,b=idx?idx.getX(j+1):j+1,c=idx?idx.getX(j+2):j+2
  A.fromBufferAttribute(pos,a);B.fromBufferAttribute(pos,b).sub(A);C.fromBufferAttribute(pos,c).sub(A)
  B.cross(C)
  const x=abs(B.x),y=abs(B.y),z=abs(B.z),axis=x>y&&x>z?0:y>z?1:2
  for(const k of [a,b,c]){
   const key=k*3+axis
   if(!cache[key]){
    cache[key]=1+v.length/3
    const u=pos.getX(k),w=pos.getY(k),t=pos.getZ(k)
    v.push(u,w,t);n.push(norm.getX(k),norm.getY(k),norm.getZ(k))
    const s=axis===0?-t:u,f=axis===1?-t:w
    if(panel!=null){
     uv.push(...vinylUV(panel,u,w,t,axis))
    }else if(scale===57.6){
     const a=film?film[2]:(axis===0?.168:axis===1?-.146:.015)
     uv.push((s*cos(a)-f*sin(a)+(film?.[0]||0))/scale+.237,(s*sin(a)+f*cos(a)+(film?.[1]||0))/(scale*.866025404)+.113)
    }else uv.push(s/scale,f/scale)
   }
   ix.push(cache[key]-1)
  }
 }
 return geometry(v,ix,uv,n)
}
export function* finish(root){
 // Batch painted parts only inside their own actuator, never across a physical joint.
 function* visit(base){
  const batches=new Map(),children=[]
  function collect(o,mat){
   o.updateMatrix()
   const mx=mat.clone().multiply(o.matrix)
   if(o.userData.alpha||o.userData.separate){
    mx.decompose(o.position,o.quaternion,o.scale)
    o.position.multiplyScalar(.001)
    children.push(o)
    if(o.isMesh)o.geometry.scale(.001,.001,.001)
    return
   }
   if(o.isMesh){
    const p=o.material
    if(!p.base)throw Error('未定义表面 '+o.name)
    let g=o.geometry.applyMatrix4(mx)
    if(p.project&&o.userData.mapped!==true)g=project(g,p.project,p.panel,o.userData.film)
    if(!batches.has(p.base))batches.set(p.base,[])
    batches.get(p.base).push([g,p.color])
   }
   for(const child of o.children)collect(child,mx)
  }
  for(const o of base.children){collect(o,new T.Matrix4());yield}
  base.clear()
  for(const c of children){
   if(!c.isMesh)yield* visit(c)
   base.add(c)
  }
  for(const [material,items] of batches){
   const size=items.reduce((n,[g])=>n+g.attributes.position.count,0)
   const count=items.reduce((n,[g])=>n+(g.index?g.index.count:g.attributes.position.count),0)
   const v=new Float32Array(size*3),n=new Float32Array(size*3),c=new Uint8Array(size*3)
   const u=material.map?new Float32Array(size*2):null
   const i=size<65535?new Uint16Array(count):new Uint32Array(count)
   let off=0,offset=0
   for(const [g,col] of items){
    const idx=g.index,attr=g.attributes,len=attr.position.count,clr=attr.color?.array
    const a=attr.position.array
    n.set(attr.normal.array,off*3)
    for(let k=0;k<len*3;k++)v[off*3+k]=a[k]*.001
    for(let j=0;j<len;j++){
     const q=(off+j)*3
     c[q]=min(255,Math.round(255*col.r*(clr?clr[j*3]:1)))
     c[q+1]=min(255,Math.round(255*col.g*(clr?clr[j*3+1]:1)))
     c[q+2]=min(255,Math.round(255*col.b*(clr?clr[j*3+2]:1)))
    }
    if(u){
     if(attr.uv&&material.name!=='Legend'||material.name==='Legend'&&g.userData.stamp)u.set(attr.uv.array,off*2)
     else for(let j=0;j<len;j++){u[2*(off+j)]=whiteUV[0];u[2*(off+j)+1]=whiteUV[1]}
    }
    for(let k=0;k<(idx?idx.count:len);k++)i[offset++]=off+(idx?idx.getX(k):k)
    off+=len
   }
   const g=new T.BufferGeometry()
   g.setAttribute('position',new T.BufferAttribute(v,3));g.setAttribute('normal',new T.BufferAttribute(n,3))
   g.setAttribute('color',new T.BufferAttribute(c,3,true))
   if(u)g.setAttribute('uv',new T.BufferAttribute(u,2))
   g.setIndex(new T.BufferAttribute(i,1))
   if(material.normalMap)g.computeTangents()
   const o=new T.Mesh(g,material)
   o.name=base.name+'_'+material.name.replaceAll(' ','')
   o.castShadow=o.receiveShadow=true
   base.add(o)
   yield
  }
 }
 yield* visit(root)
 root.updateMatrixWorld(true)
 return root
}
