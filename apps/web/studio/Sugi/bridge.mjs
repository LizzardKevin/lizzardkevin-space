import * as T from 'three'
import {batch,block,rounded,plate,disc,lathe,tube} from '../Bass/form.mjs'
import {MM} from '../Bass/placement.mjs'
import {saddle,terminal,radius} from './design.mjs'
import {screw} from './body.mjs'
import {mark} from './marks.mjs'
import {roundwounds} from './finish.mjs'

const nickel=0xdddcd6,steel=0x89878b,black=0x1a191d
const {PI,cos,sin,exp}=Math

// Cast one continuous lip around the bridge bed. The tail is higher than
// the leading rail, with a radiused return around all four bore corners.
function bridgeLip(out){
  const wall=0x48464a
  let last
  for(const [w,h,r,z,bevel] of [
    [99.27,56.2,3.31,24.42,0],[99.27,56.2,3.31,33.49,0],
    [99.17,56.1,3.26,33.77,.38],[98.88,55.81,3.11,34.01,.73],
    [98.47,55.4,2.91,34.15,1.16],[97.9,54.83,2.62,34.195,PI/2],
    [92.6,45.75,2.42,34.195,PI/2],[92.09,45.24,2.16,34.14,1.98],
    [91.71,44.86,1.97,34.03,2.33],[91.38,44.53,1.81,33.81,2.8],
    [91.22,44.37,1.73,33.53,PI],[91.22,44.37,1.73,25.44,PI]
  ]){
    const row=[]
    for(let k=0;k<4;k++){
      const sx=k===0||k===3?1:-1,sy=k<2?1:-1
      const a=sx*(w/2-r),b=66.8+sy*(h/2-r)
      for(let j=0;j<=10;j++){
        const theta=(k+j/10)*PI/2
        const x=a+r*cos(theta),y=b+r*sin(theta)
        const v=(y-44.8)*.048
        row.push(out.vertex(x,y,z-Math.max(0,v),cos(theta)*cos(bevel),
          sin(theta)*cos(bevel)+(v>0?.048*sin(bevel):0),sin(bevel),wall))
      }
    }
    if(last)out.join(last,row)
    last=row
  }
}

function tensioner(out,x,y,z,i){
  const start=45.13,stop=y-9.8,turns=12+i*.5,steps=Math.ceil(turns*15)
  const coil=.595
  lathe(out,[x,0,z],[[1.03,44],[1.03,y-3.1]],nickel,16,[0,1,0])
  lathe(out,[x,0,z],[[2.54,44.4],[2.54,start-coil+.04,68],[1.06,start-coil+.04,90]],steel,20,[0,1,0])
  lathe(out,[x,0,z],[[1.06,stop+coil-.03,-90],[2.45,stop+coil-.03,-71],
    [2.47,stop+coil+.43,26],[1.52,stop+coil+.85,65],[1.52,y-3.1]],steel,20,[0,1,0])
  const spring=Array.from({length:steps+1},(_,j)=>{
    const t=j/steps,q=turns*2*PI*t
    return [x+2.03*cos(q),T.MathUtils.lerp(start,stop,t),z+2.03*sin(q)]
  })
  tube(out,spring,coil,0x464347,7)
}

function barrel(parts,x,y,crown,r){
  const {chrome,black:poly}=parts,axis=[1,0,0],z=crown-5.45
  const shoulder=r+.63
  // One machined barrel per string, with a recessed central saddle and
  // two grub screws that rest on the bridge plate.
  lathe(chrome,[x,y,z],[[0,-8.73,-90],[5.7,-8.73,-90],[5.97,-8.64,-57],
    [6.11,-8.48,-25],[6.17,-8.23],[6.17,-shoulder-.25],
    [6.13,-shoulder,-21],[5.8,-r*.84,-38],[5.52,-r*.41,-16],[5.45,0],
    [5.52,r*.41,16],[5.8,r*.84,38],[6.13,shoulder,21],[6.17,shoulder+.25],
    [6.17,8.23],[6.11,8.48,25],[5.97,8.64,57],[5.7,8.73,90],[0,8.73,90]],0x666469,36,axis)
  for(const k of [-1,1]){
    const xx=x+k*5.83
    lathe(chrome,[xx,y,0],[[1.43,25.5],[1.43,z+6],[1.68,z+6.24,32],[1.59,z+6.41,54],
      [1.23,z+6.5,89],[1.01,z+6.5,90],[.93,z+6.35,134]],nickel,20)
    disc(poly,xx,y,z+6.17,.96,.22,0x0b090b,6,.04)
  }
}

export function bridgeWork(parts){
  const {chrome,black:poly,frets,rim,print}=parts
  block(poly,0,66.8,21.44,100.8,57.6,.91,3.84,0x0e0b0f,0,.23,7)
  plate(chrome,rounded(0,66.8,99.4,56.35,3.34,9),21.22,25.66,.66,0x484749,{steps:3})
  plate(chrome,rounded(0,66.7,92.92,46,1.74,6),25.5,25.74,.1,0x77767a)
  bridgeLip(chrome)
  mark(print,[6,536,787,798],32.74,41.55,34.264,15.2,4.86)
  for(const x of [-24,-6,12,30]){
    lathe(chrome,[x,49,25.74],[[3.54,0],[3.4,.12,70],[3.04,.11,91],[2.9,.06,146]],0x444246,24)
    screw(parts,x,49,25.73,3.05,steel)
  }
  for(let i=0;i<5;i++){
    const [x,y,z]=saddle(i),r=radius(i)
    const col=[0x099c62,0x141315,0x8d1726,0xbba268,0x724691][i]
    const spindle=x+6.1
    tensioner(chrome,spindle,y,29.81,i)
    barrel(parts,x,y,z-r,r)
    const down=[0,-1,0]
    lathe(chrome,[spindle,38.7,29.81],[[2.32,0],[2.53,.21],[2.33,.57,47],
      [1.86,.72,78],[1.42,.73,90],[1.35,.57,145],[0,.56,90]],0x474649,20,down)
    disc(poly,spindle,38.11,29.81,1.18,.11,black,6,.033,down)
    lathe(chrome,[x,38.77,28.89],[[3.91,0],[3.9,.29,34],[3.59,.48,76],[3.36,.52,91],
      [3.01,.41,136],[2.94,.19,174],[0,.18,90]],0x29272a,26,down)
    lathe(rim,[x,38.53,28.89],[[2.48,-.12],[2.4,.06],[2.02,.23,69],[1.26,.23,90],[1.09,.09,115],[0,.085,90]],col,22,down)
    const tail=[[x,43.8,28.82],[x,46.5,29.65],[x,y-8.42,z-1.64],[x,y-3.85,z-.52],
      [x,y-2.25,z-.206],[x,y-.86,z-.038],[x,y,z]]
    tube(frets,tail,r,0xbcb9b2,12)
  }
}

// Keep both endpoints fixed; only the selected speaking length moves.
// A visual envelope at frame rate is separate from the recorded open note.
export function wireSet(instrument){
  const steel=roundwounds(MM)
  const strings=batch(instrument,'Sugi_Strings',steel,MM)
  const count=46,sides=12
  const age=new Float64Array(5).fill(Infinity)
  const direction=[]
  for(let i=0;i<5;i++){
    const low=new T.Vector3(...saddle(i)), high=new T.Vector3(...terminal(i))
    const v=high.clone().sub(low).normalize()
    direction.push([v.y,-v.x])
    tube(strings,Array.from({length:count+1},(_,k)=>low.clone().lerp(high,k/count).toArray()),radius(i),null,sides)
  }
  const wire=strings.finish()
  const position=wire.geometry.getAttribute('position')
  const rest=position.array.slice()
  position.setUsage(T.DynamicDrawUsage)
  const ids=['G','D','A','E','B']
  wire.userData.openStrings=ids
  function pluck(i){
    if(Number.isInteger(i)&&i>=0&&i<5)age[i]=0
  }
  function tick(dt){
    let dirty=false
    for(let i=0;i<5;i++){
      if(!Number.isFinite(age[i]))continue
      dirty=true
      const t=age[i]+=dt
      const duration=i===4?1.16:.78
      const a=(1.63+i*.21)*MM*exp(-4.65*t)*Math.max(0,1-t/duration)
      const phase=t*PI*2*(13.67-i*1.38)
      const [vx,vy]=direction[i]
      for(let j=1;j<count;j++){
        const k=PI*j/count
        const dx=a*(cos(phase)*sin(k)+.26*sin(2.01*phase)*sin(k*2)+.12*cos(phase*3.04)*sin(3*k))
        const dz=a*.45*sin(phase)*sin(k)
        for(let n=0;n<sides;n++){
          const o=3*(sides*((count+1)*i+j)+n)
          position.array[o]=rest[o]+vx*dx
          position.array[o+1]=rest[o+1]+vy*dx
          position.array[o+2]=rest[o+2]+dz
        }
      }
      if(t>=duration)age[i]=Infinity
    }
    if(dirty)position.needsUpdate=true
    return dirty
  }
  return {pluck,tick}
}
