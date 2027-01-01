import * as T from 'three'
import {assemble} from '../Web/assemble.mjs'
import {batch,contour,rounded,plate,block,lathe,disc,tube} from './form.mjs'
import {body,guard,knobs,posts,bolts,screws,head,frontUV,backUV,headUV,guardUV,mapleUV,boardUV} from './design.mjs'
import {MM} from './placement.mjs'

const {PI,cos,sin,exp,sqrt,abs,pow,hypot}=Math
const {lerp,clamp,smoothstep}=T.MathUtils
const silver=0xe6e4df,nickel=0xcac6ba,brass=0xc89b52,black=0x101013,coal=0x222124
const span=774, unit=863.6*MM/span, R=400*MM/unit
const radii=[1.45,1.19,.95,.73,.515]
const saddles=[54.3,56,56.4,57.3,58]
const fret=i=>58+span*pow(2,-i/12)
const width=y=>20.63+(832-y)*.0218
const boardZ=x=>8.72+sqrt(R*R-x*x)-R
const cross=(i,y)=>(i-2)*lerp(16.65,8.95,(y-58)/span)
const wireZ=(i,y)=>lerp(14.1,10.55,(y-58)/span)+radii[i]+boardZ(cross(i,y))-8.72

function finish(name,roughness,metalness=0,map=null,colour=0xffffff) {
  const m=new T.MeshStandardMaterial({name,roughness,metalness,map,color:colour,vertexColors:!map})
  return m
}
function shell({lacquer,guardBatch,metal,polymer}) {
  const relief=(x,y,s)=>{
    if(s===1) {
      // The forearm bevel slopes away from the bridge at the lower left.
      const u=clamp((-x-.79*y+2)/83,0,1)
      return -10.3*u*u
    }
    const scoop=smoothstep(-x-abs(y-223)*.38,34,128)
    return 16*scoop+6.6*smoothstep(y,267,352)*smoothstep(x,-64,22)
  }
  plate(lacquer,contour(body,5.5),-38,0,8.6,null,{
    steps:6,subdivide:true,seam:true,relief,
    texture(x,y,sign,down,nx,ny){
      const wrap=Math.max(0,down-5)*1.38
      return (sign===1?frontUV:backUV)(x+nx*wrap,y+ny*wrap)
    }
  })
  plate(guardBatch,contour(guard,4),.04,1.94,.56,null,{texture:guardUV})
  for(const [x,y] of screws) screw(metal,polymer,x,y,1.91,2.53,0xe1cc9f)
  for(const [x,y] of bolts) {
    const h=-38+relief(x,y,-1)
    lathe(metal,[x,y,h],[[0,-.6,-90],[5.9,-.55,-78],[6,-.25,10],[5.45,.58,63],[4.6,.48,130],[4.4,.02,179],[0,.02,90]],nickel,20,[0,0,-1])
    screw(metal,polymer,x,y,h,3.93,0xbba57c,-1)
  }
  // Dual battery doors, central spine and individual thumb releases.
  block(polymer,72,68,-38.34,48,56,1.13,3.4,coal)
  for(const x of [62.35,81.65]){
    block(polymer,x,67,-38.97,18.5,41.5,.4,1.2,0x050507)
    block(polymer,x,67.3,-39.19,16.2,38.1,.61,1,0x292729)
    block(polymer,x,50.5,-39.72,10,3.9,.77,.45,black)
    block(polymer,x,51.9,-40.05,8.5,.7,.65,.22,0x383639)
  }
  for(const x of [51.2,92.8])for(const y of [43.6,92.4])screw(metal,polymer,x,y,-38.97,1.22,coal,-1)
  for(const [x,y,axis] of [[0,9,[0,-1,0]],[-86.4,449, [.2,.98,0]]]){
    const centre=[x,y,-19]
    lathe(polymer,centre,[[0,-1,-90],[6.7,-.9],[6.7,1],[6.4,1.25,90],[0,1.25,90]],black,20,axis)
    lathe(metal,centre,[[4.8,1.1,-70],[4.9,1.4],[3.2,2.6],[3.2,4.8],[6,6,-58],[6.5,6.8],[6.5,8.3],[5.9,9,90],[2.65,9,90],[2.3,8.4,180],[0,8.3,90]],silver,24,axis)
  }
}

function screw(m,p,x,y,z,r,c,s=1) {
  const h=.4*r
  lathe(m,[x,y,z],[[r,0,8],[r*.9,h*.61,51],[.58*r,.93*h,78],[0,h,90]],c,12,[0,0,s])
  const angle=sin(x+y)*1.3
  for(const t of [angle,angle+PI*.5]){
    const u=r*.58*cos(t),v=r*.58*sin(t),d=r*.128
    const a=p.vertex(x-u-d*sin(t),y-v+d*cos(t),z+s*(h+.18),0,0,s,black)
    p.vertex(x-u+d*sin(t),y-v-d*cos(t),z+s*(h+.18),0,0,s,black)
    p.vertex(x+u+d*sin(t),y+v-d*cos(t),z+s*(h+.18),0,0,s,black)
    p.vertex(x+u-d*sin(t),y+v+d*cos(t),z+s*(h+.18),0,0,s,black)
    if(s>0)p.indices.push(a,a+1,a+2,a,a+2,a+3)
    else p.indices.push(a+2,a+1,a,a+3,a+2,a)
  }
}

function neck({wood,frets,pearl,polymer}) {
  // D profile gradually flattens at the heel and flows into the headstock.
  let back,top
  const stations=[241,244,248,263,281,320,333,340,350,358,370,390,428,480,560,645,720,765,793,808,816,825,830,832,835,841,846,852]
  for(const y of stations) {
    const w=width(y), row=[],face=[]
    const heel=1-smoothstep(y,332,391),volute=smoothstep(y,797,849)
    const d=14.5+3.2*(832-y)/591+heel*3.7+volute*6
    const power=lerp(.79,.29,Math.max(heel,volute))
    const roll=smoothstep(y,832,852)
    const z0=2.72-7.4*roll, radius=w-.12+roll*3.3
    for(let j=0;j<=22;j++){
      const t=PI*(j/22-.5),x=radius*sin(t),q=Math.max(0,cos(t))
      const z=z0-(d-7*roll)*pow(q,power)
      row.push(wood.vertex(x,y,z,d/radius*power*sin(t),-.014,-pow(q,2-power),null,mapleUV(x,y)))
    }
    if(back)wood.join(back,row,true,true)
    back=row
    if(y>832)continue
    const f=smoothstep(y,241,243)
    const headZ=boardZ(w-1.4)
    for(const k of [-1,1]){
      if(k===1) {
        for(let j=1;j<12;j++){
          const x=(w-1.4)*(j/6-1)
          face.push(wood.vertex(x,y,boardZ(x)-1.1*(1-f),x/R,-.56*(1-f),1,null,boardUV(x,y)))
        }
      }
      const edge=[[0,2.15,0],[0,headZ-1.5,0],[.19,headZ-.76,.49],[.6,headZ-.24,.83],[1.4,headZ,1]]
      if(k===1)edge.reverse()
      for(const [b,z,n] of edge){
        const x=k*(w-b)
        face.push(wood.vertex(x,y,z-1.1*(1-f),k*(sqrt(1-n*n)+n*abs(x)/R),-.56*(1-f),n,null,boardUV(x,y)))
      }
    }
    if(top)wood.join(top,face,false,true)
    else {
      const bottom=face
      const end=wood.vertex(0,y,.18,0,-1,0,null,boardUV(0,y))
      for(let i=0;i<bottom.length-1;i++)wood.indices.push(end,bottom[i+1],bottom[i])
    }
    top=face
  }
  for(let i=1;i<=24;i++){
    const y=fret(i), w=width(y)-.08
    let prev
    for(let j=-6;j<=6;j++){
      const row=[],x=(w-1)*j/6
      for(let k=0;k<=5;k++){
        const a=PI*k/5,u=cos(a)
        row.push(frets.vertex(x,y+u*1.03,boardZ(x)+sin(a)*1.03-.03,x/R,u,sin(a),0xeae5d7))
      }
      if(prev)frets.join(prev,row,false,true)
      prev=row
    }
    for(const k of [-1,1]){
      const x=k*(w-1)
      tube(frets,[[x,y,boardZ(x)],[w*k,y,boardZ(x)-.58],[w*k,y,4.2]],.73,nickel,6)
    }
  }
  let shell=0
  for(const i of [3,5,7,9,12,15,17,19,21,24]){
    const y=(fret(i)+fret(i-1))/2
    for(const x of i%12===0?[-.591*width(y),.591*width(y)]:[0]){
      const k=shell++%9
      const uv=(u,v)=>[1395+112*(k%3)+u*17,1471+224*Math.floor(k/3)-v*34]
      const r=i%12?2.83:2.42
      lathe(pearl,[x,y,boardZ(x)+.024],[[r,-.23],[r,0,90],[0,0,90]],null,20,[x/R,0,1],uv)
    }
    for(const h of i%12===0?[y-3.2,y+3.2]:[y])disc(polymer,-width(h)-.09,h,4.8,1.21,.26,0x9ec8b4,10,.06,[-1,0,0])
  }
  plate(polymer,rounded(0,833.8,41.28,4.45,1.15),-3.3,10.73,.54,0xe8d8a3,
    {relief:(x,y,s)=>s>0?boardZ(x)-8.72:0})
}

function machines({lacquer,guardBatch,wood,metal,polymer}) {
  const blank=contour(head,3.6)
  const slope=(x,y)=>8.2*(1-smoothstep(y,833,855))
  plate(wood,blank,-18.8,-5.43,1.01,null,{texture:(x,y)=>[1866+x*3.82,2031-3.82*(y-829)],relief:(x,y,s)=>s>0?slope(x,y):0,subdivide:true})
  plate(lacquer,blank,-5.55,-4.38,.51,null,{texture:headUV,relief:(x,y)=>slope(x,y),subdivide:true})
  const cap=contour([[-13,836],[13,836],[11,848],[6,867],[0,879.3],[-6,867],[-11,848]],2.6)
  plate(guardBatch,cap,-4.35,-3.05,.53,null,{texture:(x,y)=>guardUV(59+x,(y-836)*.82+196),relief:slope,subdivide:true})
  for(const [x,y] of [[0,873],[-8.45,840.2],[8.45,840.2]])screw(metal,polymer,x,y,slope(x,y)-3.04,1.89,nickel)
  posts.forEach(([x,y,side],i)=>{
    const p=[x,y,-4.52]
    lathe(metal,p,[[7.9,0],[7.9,.61],[7.55,1,86],[4.9,1,90]],silver,24)
    lathe(metal,p,[[6.33,.8],[6.53,1.12],[6.53,3.58],[5.82,4.08,80],[4.2,4.08,90]],silver,6)
    lathe(metal,p,[[4.25,3.12],[4.24,5.1],[3.49,5.62],[3.44,11.44],[4.28,12.1],[4.24,12.45,87],[0,12.45,90]],nickel,20)
    const theta=[.24,.79,.88,-.02,-.27][i]
    for(const k of [-1,1]){
      const lip=[]
      for(let j=0;j<=9;j++){
        const t=theta+.176+j/9*(PI-.352)
        lip.push([x+k*4.1*cos(t),y+k*4.1*sin(t)])
      }
      plate(metal,lip,7.92,9.68,.14,silver,{steps:1})
    }
    block(polymer,x,y,7.98,7.8,1.57,.15,.11,0x242320,theta)
    const arm=[x,y,-18.82]
    lathe(metal,arm,[[8.58,-.53,-65],[8.71,.25],[8.6,6.2],[8.28,7.62,29],[7.54,8,88],[7.08,7.67,113],[6.87,8,85],[0,8.1,90]],nickel,24,[0,0,-1])
    plate(metal,contour([[x-7.3,y-4],[x-2.5,y-13],[x,y-14.3],[x+2.5,y-13],[x+7.3,y-4],[x,y-1]],3),-20.46,-18.6,.54,silver)
    screw(metal,polymer,x,y-10.9,-20.5,1.86,brass,-1)
    const a=[side,0,0],q=[x,y+5.2,-22.76]
    lathe(metal,q,[[0,-7,-90],[3.2,-7,-90],[3.6,-6.7],[3.64,11],[2.85,22],[2.56,23.1,72],[0,23.1,90]],silver,12,a)
    lathe(polymer,q,[[2.93,22.6],[3,24.71],[2.4,25.5,66]],black,16,a)
    lathe(metal,q,[[3.02,23.21],[3.02,23.75]],brass,16,a)
    const wing=contour([[24.6,-2.7],[29,-4.3],[33,-8.3],[36,-11.5],[40,-11.35],[44,-8.65],[45.3,-5.4],
      [44.28,0],[45.3,5.4],[44,8.65],[40,11.35],[36,11.5],[33,8.3],[29,4.3],[24.6,2.7]]
      .map(([u,v])=>[x+side*u,y+5.2+v]),2.65)
    const tilt=[-.61,.54,-.4,.27,-.48][i]
    plate(metal,wing,-1.58,1.58,1.09,0xc8c6c0,{steps:3,transform:(X,Y,Z,A,B,C)=>{
      const t=Y-y-5.2,u=X-x-37*side
      const B2=B+.028*C*t,A2=A+.015*C*u
      const H=Z-.012*t*t-.0075*u*u
      return [X,y+5.2+t*cos(tilt)-H*sin(tilt),q[2]+H*cos(tilt)+t*sin(tilt),A2,B2*cos(tilt)-C*sin(tilt),C*cos(tilt)+B2*sin(tilt)]
    }})
    const wind=Math.min(.98,radii[i]),r=3.48+wind
    const start=cross(i,832),dy=y-833,dx=start-x
    // Approach the barrel tangentially. The winding exits at the slot angle
    // and its tail tucks into the split post. Low strings taper past the nut.
    const first=Math.atan2(-side*dx,dy)-Math.asin(r/hypot(dx,dy))
    const end=(side<0?theta:PI-theta)+4*PI
    const turns=[],base=wind-.15
    for(let k=0;k<=46;k++){
      const t=lerp(first,end,k/46)
      turns.push([x-side*r*cos(t),y+r*sin(t),base+wind*1.09*(t-first)/PI])
    }
    const split=[start,832,wireZ(i,832)]
    const taper=split.map((v,j)=>lerp(v,turns[0][j],.26))
    tube(metal,[split,taper],radii[i],nickel)
    turns.unshift(taper)
    const last=turns.at(-1)
    turns.push([last[0],last[1],7.23],[x,y,7.98])
    tube(metal,turns,wind,0xb5aa94,7)
  })
}

function pickups({polymer,metal,labels}) {
  for(const [y,w,h] of [[130,93,8.2],[211,90,8.06]]){
    block(polymer,0,y,h*.39,w+1.4,18.72,h*.87,2.85,0x070709)
    block(polymer,0,y,h*.5,w,17.65,h,2.46,black,0,.73,4)
    for(const s of [-1,1])for(const k of [-1,1]){
      disc(polymer,s*22.5,y+k*7.75,.2,5.76,4,black)
      screw(metal,polymer,s*22.5,y+k*10.33,4.22,1.52,0x312e2b)
    }
    for(let i=0;i<5;i++)for(const k of [-1,1])
      disc(metal,cross(i,y)+k*3.56,y,h-.05,2.57,.56,0xebe0cc,16,.18)
    // Printed witness mark on the actual rounded pickup casing.
    const x=w*.5-6.36
    const j=labels.vertex(x-5.54,y-7.15,h+.185,0,0,1,null,[1520,1216])
    labels.vertex(x+5.54,y-7.15,h+.185,0,0,1,null,[1860,1216])
    labels.vertex(x+5.54,y-2.54,h+.185,0,0,1,null,[1860,1080])
    labels.vertex(x-5.54,y-2.54,h+.185,0,0,1,null,[1520,1080])
    labels.indices.push(j,j+1,j+2,j,j+2,j+3)
  }
  for(const [x,y] of knobs){
    lathe(metal,[x,y,1.8],[[7.57,0],[7.55,.64],[7.13,.96,90],[3.1,.96,90]],silver,18)
    disc(metal,x,y,2.52,6.15,2.45,nickel,6)
    lathe(polymer,[x,y,4.13],[[0,0,-90],[6.19,0,-90],[6.81,.44],[6.81,9.49],[6.69,9.88,37],[6.2,10.12,88],[0,10.12,90]],black,32)
    // Fine knurling goes around the cylinder; the dial line is inset on top.
    let last
    for(const z of [5.14,13.43]){
      const ring=[]
      for(let k=0;k<104;k++) {
        const t=2*PI*k/104,d=k%2?.28:-.28,r=k%2?6.87:6.80
        ring.push(polymer.vertex(x+r*cos(t),y+r*sin(t),z,cos(t+d),sin(t+d),0,k%2?0x1e1e21:0x070709))
      }
      if(last)polymer.join(last,ring)
      last=ring
    }
    block(polymer,x-2.3,y+2.35,14.31,5.97,.79,.27,.16,0xefeee8,-.799,.035,2)
    disc(polymer,x-4.8,y-4.8,7.03,1.08,.28,0x040404,8,.09,[-1,-1,0])
  }
  const p=[102.5,54,1.9]
  lathe(metal,p,[[7,0],[7,.66],[6.42,.86,90],[4.26,.86,90]],silver,24)
  lathe(metal,p,[[6.5,.47],[6.65,2.1],[5.86,2.72,79],[4.4,2.72,90]],nickel,6)
  lathe(metal,p,[[4.92,2.46],[4.92,3.08,4],[4.5,3.51,90],[3.23,3.51,90],[2.9,3.16,139],[2.9,-.1,180]],silver,20)
  disc(polymer,p[0],p[1],1.91,3.34,.1,0x030302,16,.03)
}


function bridge({metal,polymer}) {
  block(metal,0,56,1.55,90,46,3.2,6.33,0x9f9d98,0,.76,5)
  // Through bores open into five narrow slots. The frustum of each brass
  // ball end sits behind the polished tail rather than on the front surface.
  const bores=saddles.map((y,i)=>cross(i,y))
  const notch=(x,s)=>[[1.7,3],[1.7,4.2],[2.38,4.6],[3.22,5.62],[3.48,7.03],[3.1,8.47],[2.43,9.36],[1.7,9.83],[1.7,12.11]]
    .map(([u,z])=>[x+s*u,z])
  for(let i=0;i<=5;i++) {
    const left=i?notch(bores[i-1],1):[[-43.36,3],[-43.36,12.11]]
    const right=i<5?notch(bores[i],-1):[[43.36,3],[43.36,12.11]]
    plate(metal,left.concat(right.reverse()),-9.8,0,.29,0xdad8d3,{steps:2,
      transform:(u,v,w,A,B,C)=>[u,33.45-w,v,A,-C,B]})
    if(i<5){
      const p=[bores[i]+5.6,33.37,6.9]
      lathe(polymer,p,[[0,-.26,-90],[1.94,-.21,-80],[2.02,.02],[1.63,.17,90],[0,.17,90]],0x191919,12,[0,-1,0])
      lathe(metal,p,[[1.61,0],[1.61,.19],[1.35,.36,81],[.7,.36,90],[.56,.24,165]],0xbba779,10,[0,-1,0])
    }
  }
  for(const x of [-41.94,41.94]) {
    const pts=rounded(x,56.7,6.12,42.1,2.92,5)
    plate(metal,pts,2.04,12.13,.54,silver)
  }
  for(let i=0;i<5;i++) {
    const x=cross(i,saddles[i]),y=saddles[i],z=wireZ(i,y)-radii[i]-3.93
    const end=[x,35.84,7]
    lathe(polymer,end,[[0,-2,-90],[3.54,-2,-90],[3.54,.04],[3.27,.36,90],[0,.36,90]],black,14,[0,-1,0])
    lathe(metal,end,[[2.49,0],[2.65,1.13],[2.54,1.55,42],[2.03,1.67,81],[1.08,1.67,90],[.85,1.16,160],[.85,.2,180]],brass,14,[0,-1,0])
    const rod=x+4.49
    tube(metal,[[rod,40.12,6.23],[rod,y+2,6.23]],1.28,0x645f57)
    const helix=Array.from({length:61},(_,j)=>{
      const t=j*PI/4
      return [rod+1.73*cos(t),lerp(42,y-2,j/60),6.29+1.73*sin(t)]
    })
    tube(metal,helix,.51,nickel,5)
    const curve=[[x,35.9,7]]
    const rr=3.93+radii[i]
    const sweep=Math.atan2(z-7,y-35.9)+Math.asin(rr/hypot(z-7,y-35.9))
    for(let k=0;k<=5;k++){
      const t=sweep*(1-k/5)
      curve.push([x,y-rr*sin(t),z+rr*cos(t)])
    }
    tube(metal,curve,radii[i],0xc9c5ba)
    lathe(metal,[x,y,z],[[0,-7.61,-90],[3.64,-7.61,-86],[4.23,-7.17],[4.23,-1.42],[3.9,0],[4.23,1.42],[4.23,7.06],[3.69,7.65,77],[0,7.65,90]],silver,16,[1,0,0])
    for(const q of [-4.75,4.75]){
      lathe(metal,[x+q,y,z+3.88],[[1.39,0],[1.41,.34,18],[1.27,.59,68],[.92,.59,90],[.83,.39,161]],0x948a7c,12)
      disc(polymer,x+q,y,z+4.1,.9,.33,0x100f0f,6,.04)
      disc(metal,x+q,y,3.1,1.12,3.4,nickel,8)
    }
  }
}

function speakingLength(parent) {
  const nickelWire=finish('Wound nickel',.265,.88)
  // The wrap pitch is about a third of a millimetre on the full-size B.
  // Fade the grooves before they become subpixel in the wide camera.
  nickelWire.onBeforeCompile=shader=>{
    const vary='varying float winding;\n'
    shader.vertexShader=vary+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      winding=position.y / ${(.38*unit).toFixed(8)};
    `)
    shader.fragmentShader=vary+shader.fragmentShader.replace('#include <opaque_fragment>',`
      float wireMix=1.-smoothstep(.24,.88,fwidth(winding));
      float groove=sin(6.2831853*winding);
      outgoingLight*=1.+wireMix*(.28*groove-.46*pow(max(0.,-groove),4.));
      #include <opaque_fragment>
    `)
  }
  const wire=batch(parent,'STR_Strings',nickelWire,unit,[0,0,19])
  const ranges=[]
  for(let i=0;i<5;i++){
    const ends=[]
    for(let j=0;j<=32;j++){
      const y=lerp(saddles[i],832,j/32)
      ends.push([cross(i,y),y,wireZ(i,y)])
    }
    tube(wire,ends,radii[i],(x,y,z)=>z<.18?0x5d554a:x<-.42?0x85796a:x>.5?0xb2ab9e:0xe3ded0,8)
    ranges[4-i]={start:i*264,age:Infinity}
  }
  const mesh=wire.finish(),pos=mesh.geometry.attributes.position
  mesh.userData.openStrings=['B','E','A','D','G']
  const rest=pos.array.slice()
  pos.setUsage(T.DynamicDrawUsage)
  function pluck(i) {
    if(ranges[i])ranges[i].age=0
  }
  function tick(dt) {
    let active=false
    for(let i=0;i<5;i++){
      const r=ranges[i]
      if(!Number.isFinite(r.age))continue
      active=true
      r.age+=dt
      const t=r.age
      const v=(1.54+i*.21)*unit*exp(-5.35*t)*Math.max(0,1-t/.83)
      const phase=t*2*PI*(13.37-i*1.15)
      for(let j=1;j<32;j++){
        const a=PI*j/32, u=v*(sin(a)*cos(phase)+.3*sin(2*a)*sin(phase*2.01))
        const w=.53*v*sin(a)*sin(phase)
        for(let k=0;k<8;k++){
          const index=(r.start+j*8+k)*3
          pos.array[index]=rest[index]+u
          pos.array[index+2]=rest[index+2]+w
        }
      }
      if(!v)r.age=Infinity
    }
    if(active)pos.needsUpdate=true
    return active
  }
  return {pluck,tick}
}

export function createSTR(skin,pause){return assemble(buildSTR(skin),pause)}
function* buildSTR(artwork) {
  const instrument=new T.Group()
  instrument.name='STR_TE548_499'
  instrument.userData.pickups='JJ'
  const atlas=new T.Texture()
  atlas.name='STR_499_HandDrawn'
  atlas.colorSpace=T.SRGBColorSpace
  atlas.anisotropy=8
  const ready=typeof Image==='undefined'?Promise.resolve():new Promise((resolve,reject)=>{
    const img=new Image()
    img.onload=()=>{atlas.image=img;atlas.needsUpdate=true;resolve()}
    img.onerror=()=>reject(Error('无法读取 #499 琴身纹理'))
    img.src=artwork
  })
  const make=(name,r,m,tex)=>batch(instrument,'STR_'+name,finish(name,r,m,tex),unit,[0,0,19])
  const parts={
    lacquer:make('Satin_Tochi',.54,0,atlas),
    guardBatch:make('Cobalt_Marble',.278,.048,atlas),
    wood:make('Maple_Ebony',.48,0,atlas),
    pearl:make('Abalone',.23,.26,atlas),
    metal:make('Aged_Chrome',.247,.915),
    frets:make('JESCAR',.23,.83),
    polymer:make('Controls',.425,.069),
    labels:make('HotJazz_5',.43,.06,atlas)
  }
  for(const build of [shell,neck,machines,pickups,bridge]){
    build(parts)
    yield
  }
  for(const b of Object.values(parts)){b.finish();yield}
  return {instrument,ready,...speakingLength(instrument)}
}
