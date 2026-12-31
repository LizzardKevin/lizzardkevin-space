import * as T from 'three'
import {plate,contour,tube,lathe,disc,rounded} from '../Bass/form.mjs'
import {nut,width,boardTop,head,pegs,fret,ebonyUV,mapleUV,headUV,radius,terminal} from './design.mjs'
import {screw,hexNut} from './body.mjs'
import {mark,pearls} from './marks.mjs'

const {sin,cos,PI,abs,pow,max}=Math
const {smoothstep,lerp}=T.MathUtils
const nickel=0xb0afa9, steel=0x9b9899, iron=0x615d60, black=0x161517
const down=[0,0,-1]
function buildNeck({maple,board,frets,ink}){
  let lastSpine,lastFace
  const stations=[287.6,288,289,292,300,310,336,363,378,384,390,397,406,422,449,
    489,530,572,617,666,715,770,830,878,909,924,932,941,945,nut,nut+5,nut+9,nut+14]
  for(const y of stations){
    const w=width(y)*.5, heel=1-smoothstep(y,374,422),volute=smoothstep(y,nut-22,nut+13)
    const z0=26.2-.0015*(y-288)
    const depth=16+2.75*(nut-y)/660+heel*3.4+volute*2.48
    const k=lerp(.9,.31,max(heel,volute))
    const spine=[]
    for(let j=0;j<=30;j++){
      const t=PI*(j/30-.5),u=sin(t),v=max(0,cos(t))
      const x=(w-.18+volute**4*2.33)*u,z=z0-depth*pow(v,k)
      spine.push(maple.vertex(x,y,z,k*u*depth/w,.0018-.07*volute,-pow(v,2-k),null,mapleUV(x,y)))
    }
    if(lastSpine)maple.join(lastSpine,spine,true,true)
    lastSpine=spine
    if(y>nut)continue
    const f=1-smoothstep(y,287.4,290.1)
    const face=[]
    for(const s of [-1,1]){
      const z1=boardTop(w-1.2,y)
      const flank=[[0,z0-.19,0],[0,z1-1.11,0],[.146,z1-.5,.55],[.66,z1-.093,.91],[1.2,z1,1]]
      if(s===1){
        for(let j=1;j<16;j++){
          const x=(w-1.2)*(j/8-1)
          face.push(board.vertex(x,y,boardTop(x,y)-f*.83,x/450,-f*.45+.00145,1,null,ebonyUV(x,y)))
        }
        flank.reverse()
      }
      for(const [u,z,nz] of flank){
        const x=s*(w-u-1.7*f)
        face.push(board.vertex(x,y,z-.83*f,s*Math.sqrt(1-nz*nz)+x/450,-f*.6+.00145,nz,null,ebonyUV(x,y)))
      }
    }
    if(lastFace)board.join(lastFace,face,false,true)
    else{
      const centre=board.vertex(0,y,24.3,0,-1,0,null,ebonyUV(0,y))
      for(let j=0;j<face.length-1;j++)board.indices.push(centre,face[j+1],face[j])
    }
    lastFace=face
  }
  for(let n=1;n<=24;n++){
    const y=fret(n),w=width(y)/2-.15
    let crown
    const span=[-w,-w+.45,-w+1.12,...Array.from({length:13},(_,k)=>(w-1.12)*(k-6)/7),w-1.12,w-.45,w]
    for(const x of span){
      const f=1-smoothstep(w-abs(x),0,1.11)
      const row=[]
      for(let j=0;j<=5;j++){
        const a=j*PI/5
        row.push(frets.vertex(x,y+cos(a)*1.19,boardTop(x,y)+sin(a)*1.14-.1-f*.96,
          x/450+f*Math.sign(x),cos(a),sin(a),nickel))
      }
      if(crown)frets.join(crown,row,false,true)
      crown=row
    }
    for(const s of [-1,1]){
      const z=boardTop(w,y)
      tube(frets,[[s*(w-1.37),y,z+.21],[s*(w-.57),y,z-.49],[s*(w-.29),y,z-1.86]],.445,steel,7)
    }
    if([3,5,7,9,12,15,17,19,21,24].includes(n)){
      const j=(y+fret(n-1))*.5
      for(const k of n%12?[j]:[j-3.23,j+3.23])disc(ink,-width(k)/2+.22,k,28.26,1.15,.42,0xe2dbc8,12,.07,[-1,0,0])
    }
  }
  plate(ink,rounded(0,nut+2.06,46.64,4.55,.95),24.75,34.57,.64,0xfff9e6,{
    relief:(x,y,s)=>s>0?boardTop(x,y)-32.55:0,steps:3
  })
}
const tilt=8.1*PI/180
const c=cos(tilt),s=sin(tilt)
const point=(x,y,z)=>[x,nut+c*y+s*z,25.57-s*y+c*z]
const facing=(x,y,z)=>[x,c*y+s*z,-s*y+c*z]
function tilted(batch){
  return {...batch,vertex:(x,y,z,nx,ny,nz,col,uv)=>batch.vertex(...point(x,y,z),...facing(nx,ny,nz),col,uv)}
}

function buildHead(parts){
  const local=Object.fromEntries(Object.entries(parts).map(([key,b])=>[key,tilted(b)]))
  const {maple,varnish,chrome,black:poly,print}=local
  const outline=contour(head,2.1)
  plate(maple,outline,-16.5,-.97,1.3,null,{texture:(x,y)=>mapleUV(x,nut+y),steps:4})
  plate(varnish,outline,-1.065,.12,.49,null,{texture:headUV,steps:3})
  const access=contour([[-14,4.1],[14,4.1],[12.6,13.4],[8.8,25.2],[3.5,38.2],[0,41.5],[-3.7,38.5],[-8.9,25],[-12.5,13]],2.35)
  plate(varnish,access,.13,1.26,.48,null,{texture:headUV,steps:2})
  screw(local,0,37.1,1.26,1.75,iron)
  for(const x of [-10,10])screw(local,x,8,1.26,1.32,iron)
  mark(print,[68,22,405,513],.4,71,.197,35.2,54.4)
  mark(print,[512,16,1000,504],0,34.8,-16.58,18.1,18.1,true)
  pegs.forEach(([x,y,side,angle],i)=>{
    const p=[x,y,.12]
    lathe(poly,p,[[8.53,0],[8.54,.46],[7.9,.72,84],[0,.72,90]],black,30)
    lathe(chrome,p,[[8.13,.35],[8.13,1.13],[7.6,1.42,76],[5.32,1.42,90]],steel,36)
    hexNut(chrome,x,y,1.37,6.95,3.31,steel)
    lathe(chrome,p,[[4.95,4.31],[4.9,5.7],[4.21,6.2,38],[3.87,7.2],[3.74,13.8],[4.24,14.35,-39],[4.24,14.86,73],[0,14.86,90]],iron,32)
    const alpha=[.68,1.68,-.5,.77,-.28][i]
    disc(poly,x,y,14.95,3.9,.12,black,18,.036)
    for(const sign of [-1,1]){
      const outline=[]
      for(let k=0;k<=14;k++){
        const t=alpha+.245+(PI-.49)*k/14
        outline.push([x+sign*4.12*cos(t),y+sign*4.12*sin(t)])
      }
      plate(chrome,outline,14.92,16.61,.18,steel,{steps:2})
    }
    lathe(chrome,[x,y,-16.38],[[8.1,0],[8.32,.35],[8.53,5.96],[8.21,7.34,46],[7.54,7.68,88],[6.86,7.68,92],[0,7.68,90]],iron,32,down)
    disc(poly,x,y,-24.03,6.97,.4,0x202026,32,.12,down)
    mark(print,[8,834,762,998],x,y,-24.49,10.7,2.53,true)
    const lug=contour([[x-7.22,y-4],[x-2.48,y-12],[x,y-13.1],[x+2.48,y-12],[x+7.22,y-4],[x,y-1.5]],2.5)
    plate(chrome,lug,-18.2,-16.4,.63,iron)
    screw(local,x,y-10.55,-18.21,1.94,iron,-1)
    const q=[x,y+5.49,-20.38],ax=[side,0,0]
    lathe(chrome,q,[[0,-7,-90],[3.08,-7,-90],[3.75,-6.6],[3.86,-5.88],[3.86,8],[2.79,23.9],
      [2.89,25.4,12],[2.58,26.1,71],[0,26.1,90]],iron,18,ax)
    lathe(poly,q,[[2.98,24.75],[3.08,26.65],[2.38,27.1,71]],black,16,ax)
    lathe(chrome,q,[[3.07,25.28],[3.07,25.71],[2.94,25.86,63]],nickel,16,ax)
    const blade=contour([[26.3,-2.46],[30,-3.6],[34.9,-8.3],[38,-11.76],[41,-12],
      [44.5,-10.6],[47.4,-7.5],[47,-4],[46.08,0],[47,4],[47.4,7.5],[44.5,10.6],
      [41,12],[38,11.76],[34.9,8.3],[30,3.6],[26.3,2.46]].map(([u,v])=>[x+side*u,q[1]+v]),1.87)
    plate(chrome,blade,-1.42,1.42,.69,0x878387,{
      relief:(u,v,k)=>k*.95*(1-((v-q[1])/12)**2),steps:3,
      transform:(u,v,z,a,b,d)=>[u,q[1]+(v-q[1])*cos(angle)-z*sin(angle),q[2]+z*cos(angle)+(v-q[1])*sin(angle),a,b*cos(angle)-d*sin(angle),b*sin(angle)+d*cos(angle)]
    })
    const r=radius(i)*.87
    const wire=[terminal(i),[terminal(i)[0],nut+3.15,terminal(i)[2]-.17]]
    const turns= i===4 ? 1.94 : i===3 ? 2.37 : 3.21
    const steps=Math.ceil(turns*24)
    for(let j=0;j<=steps;j++){
      const a=turns*2*PI*j/steps,R=3.74+r
      wire.push(point(x-side*R*cos(a),y+R*sin(a),6.5+r+6.8*j/steps))
    }
    wire.push(point(x,y,14.6))
    tube(parts.frets,wire,r,0xd4d2cd,9)
  })
}

export function makeNeck(parts){
  buildNeck(parts)
  buildHead(parts)
  pearls(parts)
}
