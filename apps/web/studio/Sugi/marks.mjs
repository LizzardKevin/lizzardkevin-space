import * as T from 'three'
import {plate,rounded} from '../Bass/form.mjs'
import {boardTop,fret} from './design.mjs'

const {cos,sin,PI}=Math
const circle=(p,x,y,r)=>{p.beginPath();p.arc(x,y,r,0,2*PI);p.stroke()}
export function shellLayers(){
  // Uneven nacre lamellae shift the thin-film tint as the neck is turned.
  const side=128,rgba=new Uint8Array(side*side*4)
  for(let j=0;j<side;j++)for(let i=0;i<side;i++){
    const x=PI*2*i/side,y=PI*2*j/side
    const q=x+sin(y*2+x*2)*.42+.17*sin(2*x-3*y)+.05*cos(x*7+y)
    const thickness=128+53*sin(4*q+y)+39*sin(7*q-2*y)+20*sin(17*x+12*y)
    rgba.set([255,thickness,255,255],4*(j*side+i))
  }
  const layers=new T.DataTexture(rgba,side,side)
  layers.name='Sugi_Nacre_Lamellae'
  layers.wrapS=layers.wrapT=T.RepeatWrapping
  layers.generateMipmaps=true
  layers.minFilter=T.LinearMipmapLinearFilter
  layers.magFilter=T.LinearFilter
  layers.needsUpdate=true
  return layers
}
export function printTexture(){
  const texture=new T.Texture()
  texture.name='Sugi_Screenprint'
  texture.colorSpace=T.SRGBColorSpace
  texture.anisotropy=4
  if(typeof document==='undefined')return texture
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=1024
  const p=canvas.getContext('2d')
  p.lineCap=p.lineJoin='round'
  p.save()
  p.translate(203,8)
  p.strokeStyle='#faf8f0'
  p.lineWidth=10.6
  p.stroke(new Path2D('M -40 119 C -53 75 -96 22 -102 58 C -111 106 -89 208 -78 266 Q -66 346 -58 392 Q -101 370 -111 334 M -34 268 Q -30 346 -8 367 Q 20 391 10 311 L 7 247 Q 7 307 28 364 M 63 237 C 27 214 29 355 52 353 Q 70 356 70 324 M 70 232 Q 69 488 48 489 Q 41 490 39 478 L 27 416 L -70 447 M 94 139 L 104 182 M 88 313 Q 102 291 108 247 L 108 320 Q 108 340 122 344 L 169 359 Q 186 366 164 373 L 87 394'))
  p.restore()
  p.save()
  p.translate(753,260)
  p.fillStyle=p.strokeStyle='#837457'
  p.lineWidth=8
  circle(p,0,0,226)
  circle(p,0,0,215)
  circle(p,0,0,147)
  p.lineWidth=7
  p.stroke(new Path2D('M -125 -77 Q -62 -108 -17 -94 Q -62 -42 -40 0 L -3 -37 L 20 -3 Q 58 -67 129 -60 Q 87 -31 96 23 Q 38 19 7 95 Q -4 67 -35 64 Q -49 25 -83 13 Q -72 -46 -125 -77 Z M -84 12 L -44 -12 L -30 36 L -15 13 L 5 91 M 22 -5 Q 58 -44 95 22 M 20 -5 L -15 13 L 0 -32'))
  p.font='700 51px Arial'
  p.textAlign='center'
  p.textBaseline='middle'
  for(const [s,h] of [['Sugi Guitars',1],['Made in Japan',-1]]){
    const angles=[...s].map(ch=>p.measureText(ch).width/175)
    let a=-angles.reduce((a,b)=>a+b,0)/2
    for(let j=0;j<s.length;j++){
      p.save();p.rotate((a+angles[j]*.5)*h)
      p.fillText(s[j],0,-179*h)
      p.restore();a+=angles[j]
    }
  }
  for(const x of [-182,182])p.fillText('✦',x,0)
  p.restore()
  p.save()
  p.fillStyle=p.strokeStyle='#e1d9c9'
  p.lineWidth=8.3
  p.textAlign='center'
  p.font='italic 900 156px Arial'
  p.strokeText('GOTOH',464,677,636)
  p.stroke(new Path2D('M 92 593 L 26 655 L 26 567 L 133 567 L 133 672 L 103 672 L 103 600 L 62 600'))
  p.font='bold 100px Arial'
  p.fillText('JAPAN',465,775,550)
  p.fillStyle='#373337'; p.font='bold 142px Arial';p.fillText('GOTOH',384,969,725)
  p.restore()
  texture.image=canvas
  texture.needsUpdate=true
  return texture
}

export function mark(out,rect,x,y,z,w,h,back=false){
  const [u,v,a,b]=rect
  const s=back?-1:1
  const q=out.vertex(x-s*w/2,y-h/2,z,0,0,s,null,[u*2,b*2])
  out.vertex(x+s*w/2,y-h/2,z,0,0,s,null,[a*2,b*2])
  out.vertex(x+s*w/2,y+h/2,z,0,0,s,null,[a*2,v*2])
  out.vertex(x-s*w/2,y+h/2,z,0,0,s,null,[u*2,v*2])
  out.indices.push(q,q+1,q+2,q,q+2,q+3)
}

// Pearl fragments follow the ebony radius. Different wing shapes and inclinations
// break the symmetry of the flock between the third and twenty-fourth frets.
function silhouette(x,y,segments,samples=5){
  const path=new T.Path()
  path.moveTo(x,y)
  for(const seg of segments){
    if(seg.length===2)path.lineTo(...seg)
    else if(seg.length===4)path.quadraticCurveTo(...seg)
    else path.bezierCurveTo(...seg)
  }
  return path.getPoints(samples).map(p=>[p.x,p.y])
}

const wide=silhouette(-.51,-.16,[
  [-.405,.015,-.18,.144,-.065,.115],[-.041,.174],[-.019,.111],[.017,.111],[.036,.186],[.063,.135],
  [.192,.17,.343,.073,.493,-.033],[.427,-.021,.36,-.12],[.257,-.063,.164,-.143],
  [.124,-.069,.06,-.112],[.019,-.154,0,-.22],[-.037,-.152,-.073,-.102],[-.163,-.038,-.239,-.148],
  [-.312,-.093,-.4,-.174],[-.467,-.12,-.51,-.16]
])
const swoop=silhouette(-.38,.41,[
  [-.14,.359,.075,.21,.081,.058],[.175,.094],[.139,.018],[.204,-.043],[.082,-.041],
  [.06,-.219,-.16,-.321,-.373,-.368],[-.248,-.276,-.231,-.174],[-.151,-.125,-.187,-.026],
  [-.109,.012,-.059,.012],[-.144,.015,-.197,.083],[-.18,.213,-.284,.263],[-.295,.354,-.38,.41]
])
const bank=silhouette(-.32,.43,[
  [-.19,.197,.211,.194,.272,-.032],[.197,-.2,.08,-.308,-.17,-.401],
  [-.109,-.317,-.123,-.208],[-.064,-.152,-.109,-.062],[-.225,-.057],[-.15,.006],[-.236,.104],[-.202,.259,-.32,.43]
])
const profile=silhouette(-.5,.16,[
  [-.272,.175,-.138,.125,-.063,.08],[-.014,.178],[.02,.099],[.081,.1],[.13,.18],[.14,.111],
  [.233,.056,.358,.104,.5,.19],[.45,.105,.458,-.043],[.346,.031,.281,-.054],[.18,-.043,.122,-.168],
  [.063,-.085,-.011,-.129],[-.112,.018,-.249,.022],[-.32,.131,-.5,.16]
])
const side=silhouette(-.4,.2,[
  [-.35,.42,-.205,.512],[-.088,.475,-.037,.425],[-.127,.367],[.018,.374],[-.03,.298],
  [-.058,.094,.197,-.173,.495,-.273],[.304,-.263,.229,-.21],[.011,-.308,-.084,-.173],
  [-.255,-.114,-.281,-.027],[-.41,.025,-.4,.2]
])
const shard=silhouette(-.54,.01,[
  [-.355,.095,-.141,.106],[-.036,.248],[.039,.095],[.274,.102,.521,.279],
  [.417,.124,.314,.069],[.235,.05,.194,-.088],[.078,-.052,.011,-.182],[-.122,-.055,-.219,-.063],[-.402,.071,-.54,.01]
])
const marks=[
  [3,-3,.48,10,.46,3],[3,5,.77,6,.85,5],[3,6,.92,5.3,.96,2],
  [4,-1,.15,8,-.3,5],[5,-3,.69,8,.5,1],[5,-2,.49,10,-.3,2],[5,4,.18,6,.25,0],
  [6,4,.36,10,-.55,4],[7,0,.45,22,-.17,1],[7,13,.78,5,.22,5],
  [8,3,.35,6,.45,5],[9,3,.5,21,-.12,2],[9,10,.79,6,.36,0],
  [11,10,.37,8,-.78,5],[12,0,.48,30,.33,0],[13,-2,.42,11,-.83,5],
  [14,8,.25,8,-.85,2],[15,1,.32,16,-.52,4],[17,-11,.37,11,-.78,1],
  [18,7,.29,11,-.98,0],[19,-1,.41,15,.72,3],[20,-6,.54,6,.54,0],
  [21,5,.34,18,-.19,3],[22,7,.2,5,.2,5],[23,-8,.53,8,-1.15,5],
  [24,-12,.44,13,.61,0],[24,15,.57,7,-.29,3]
]
const opals=[0xc1e3df,0x95cdd6,0xc8d4e8,0x8bb1b4,0xb6a5ce,0xace8d1]
function gem(out,outline,colour,height,shimmer=.12){
  const poly=outline.map(q=>new T.Vector2(...q))
  const cells=T.ShapeUtils.triangulateShape(poly,[])
  const sample=({x,y})=>{
    const striation=sin(.78*x+.48*y+sin(x*.31))*sin(.19*y-.56*x)
    const mottle=sin(4*x+3*y)*cos(1.4*x-2.3*y)
    const tone=new T.Color(colour).multiplyScalar(1-.32*shimmer+shimmer*(striation+.35*mottle))
    const h=height(x,y)
    return out.vertex(x,y,h,-(height(x+.01,y)-h)*100,-(height(x,y+.01)-h)*100,1,tone.getHex(),[x*110,y*95])
  }
  const ids=poly.map(sample)
  const edges=new Map()
  // Cap chord length so the centre of a broad wing cannot dip below the
  // radiused fingerboard. Shared midpoints keep the curled webbing closed.
  for(let i=0;i<cells.length;i++){
    let [a,b,c]=cells[i]
    const ab=poly[a].distanceToSquared(poly[b]),bc=poly[b].distanceToSquared(poly[c]),ca=poly[c].distanceToSquared(poly[a])
    const longest=Math.max(ab,bc,ca)
    if(longest<=15){out.indices.push(ids[a],ids[b],ids[c]);continue}
    if(longest===bc)[a,b,c]=[b,c,a]
    else if(longest===ca)[a,b,c]=[c,a,b]
    const key=Math.min(a,b)*65536+Math.max(a,b)
    let j=edges.get(key)
    if(j===undefined){
      const point=poly[a].clone().lerp(poly[b],.5)
      j=poly.push(point)-1
      ids.push(sample(point))
      edges.set(key,j)
    }
    cells.push([a,j,c],[j,b,c])
  }
}
export function pearls({pearl,black}){
  for(const [n,x,t,w,q,style] of marks){
    const y=T.MathUtils.lerp(fret(n),fret(n-1),t)
    const path=[wide,swoop,bank,profile,side,shard][style]
    const shape=path.map(([u,v])=>[x+w*(u*cos(q)-v*sin(q)),y+w*(u*sin(q)+v*cos(q))])
    const colour=w>=12?0xe4e7ee:opals[(n+style)%opals.length]
    gem(pearl,shape,colour,(u,v)=>boardTop(u,v)+.115,w>=12?.13:.26)
  }
  // The large bat is a mosaic. Control points are traced on the nearly
  // normal view of the top, with each piece retaining its own shell tint.
  const facet=(colour,x0,y0,curves)=>{
    const pts=silhouette(x0,y0,curves,12).map(([u,v])=>[(u-482+.021*(v-320))/12.25,235.25+(666-v)/12.55])
    gem(pearl,pts,colour,(x,y)=>21.65-.5*((y-184)/256)**2,.18)
  }
  facet(0xd9d8c9,210,135,[[264,119,356,147,407,208],[338,223,282,263],[297,198,269,151,210,135]])
  facet(0xa29c99,282,263,[[338,223,407,208],[333,300,281,346],[262,326,267,299,282,263]])
  facet(0xcabca8,281,346,[[333,300,407,208],[367,241,350,312,370,380],[348,414,327,452],[321,400,305,374,281,346]])
  facet(0x658785,327,452,[[348,414,370,380],[391,354,408,335],[402,377],[381,427],[416,403],[379,470],[359,486],[335,466]])
  facet(0xdbd4c1,402,377,[[429,357],[416,403]])
  facet(0x928f84,327,452,[[335,466],[305,474]])
  facet(0xeae4db,359,486,[[379,470],[371,515]])
  facet(0xb5afa1,379,470,[[404,392,500,372,552,376],[492,409,461,468],[414,459,379,480]])
  facet(0xd9d5ca,461,468,[[492,409,552,376],[584,394,611,425,557,469],[530,447,480,445,461,468]])
  facet(0x9a9994,552,376,[[588,374,631,409,646,438],[599,416,573,433,557,469],[611,425,584,394,552,376]])
  // Only the impression of the stamp is retained.
  for(let j=-3;j<=3;j++){
    const x=j*3.6
    for(const k of [-1,1])plate(black,rounded(x+.81*k,293.4,.18,2.77,.085,1),boardTop(x,293)-.2,boardTop(x+.81*k,293)+.033,.028,0x31302e,{steps:1})
  }
}
