import shelf from '../shelf.json' with { type: 'json' }
import {sampleField} from './card.mjs'
export const palette=['#3153ae','#238dbc','#33bfae','#abd36e','#ffbc43','#fc725a','#ce5182','#784cc5']
export function imprint(text,variant=0,time=0){
  const points=[]
  sampleField(text,time,(i,j,rgb,r)=>{
    const hue=Math.atan2(Math.sqrt(3)*((rgb>>8&255)-(rgb&255)),2*(rgb>>16)-(rgb>>8&255)-(rgb&255))
    points.push([i,j,(Math.round(5-hue*4/Math.PI)+8)%8,r,rgb])
  })
  return points
}
// Rack addresses are stable even when a physical slot has no medium.
export const mediumCounts=[6,3,1]
export const slotOffsets=[0,13,10]
export const mediumNames=['LP','USB','SD']
const sources=mediumCounts.map((_,i)=>i).filter(i=>mediumCounts[i]>0)
export const mediaRows=mediumCounts.map((count,i)=>count?20+14*(sources.indexOf(i)-(sources.length-1)/2):-1)
export function nextSource(source,direction){
  return direction<0
    ? sources.findLast(i=>i<source)??sources.at(-1)
    : sources.find(i=>i>source)??sources[0]
}
const doubleSided = new Set(shelf.filter(row=>row.side===1).map(row=>row.slot))
export function hasSideB(slot){
  return doubleSided.has(slot)
}
export function sourceForSlot(slot){
  if(!Number.isInteger(slot))return -1
  return slotOffsets.findIndex((base,src)=>slot>=base&&slot<base+mediumCounts[src])
}
export function occupiedIndex(source,index){
  return Number.isInteger(index)&&index>=0&&index<mediumCounts[source]?index:-1
}
export const mediaBrightness=['#ffffff','#62686d','#bdc4ca']
export function media(source=0,item=0,time=0,opened=false,occupied=[-1,-1,-1]){
  const pixels=new Map()
  function put(x,y,c=0){if(x>=0&&y>=0&&x<64&&y<42)pixels.set(64*y+x,[x,y,c])}
  function rectangle(x,y,w,h,c=0){for(let a=0;a<w;a++)for(let b=0;b<h;b++)put(x+a,y+b,c)}
  const glyphs={L:['1000','1000','1000','1000','1111'],P:['1110','1001','1110','1000','1000'],C:['0111','1000','1000','1000','0111'],D:['1110','1001','1001','1001','1110'],U:['1001','1001','1001','1001','0110'],S:['0111','1000','0110','0001','1110'],B:['1110','1001','1110','1001','1110']}
  const letters=(s,x,y,c)=>[...s].forEach((ch,i)=>glyphs[ch].forEach((v,j)=>[...v].forEach((k,b)=>{if(k==='1')put(x+5*i+b,y+j,c)})))
  for(const r of sources){
    const selected=source===r,inserted=occupiedIndex(r,occupied[r]),present=inserted>=0
    const c=selected?0:present?2:1,y=mediaRows[r]
    const index=selected?(mediumCounts[r]===1?0:item):inserted
    if(c===0){rectangle(1,y-5,1,11);rectangle(2,y-4,1,9)}
    if(!r){
      for(let i=-6;i<=6;i++)for(let j=-6;j<=6;j++){
        const d=i*i+j*j
        if(d<=30&&d>4&&!(i*j<0&&Math.abs(i+j)<=1))put(12+i,y+j,c)
      }
    } else if(r===1){
      rectangle(7,y-2,11,8,c);rectangle(9,y-6,7,3,c)
      for(let k of [10,13])pixels.delete(64*(y-5)+k)
    } else {rectangle(8,y-4,10,10,c);rectangle(8,y-6,7,2,c);for(let j=0;j<3;j++)for(let k=0;k<3;k++)pixels.delete((y-4+k)*64+10+2*j)}
    letters(mediumNames[r],23,y-3,c)
    const step=r?6:3
    for(let k=0;k<mediumCounts[r];k++)rectangle(23+step*k,y+4,step-1,1,k===index?c:1)
    if(selected||present){
      const n=index+1
      const digits=['75557','26227','71747','71717','55711','74717','74757','71111','75757','75717']
      for(let t=0;t<2;t++){
        const d=digits[t?n%10:Math.floor(n/10)]
        for(let j=0;j<5;j++)for(let k=0;k<3;k++)if(d[j]&(4>>k))rectangle(46+t*8+k*2,y-5+j*2,2,2,c)
      }
    }
    if(selected&&opened){
      for(let k=0;k<6;k++){
        const h=1+Math.round(Math.sin(time*3+k*1.7+index))
        rectangle(39+k,y-h,1,2*h+1)
      }
    }
  }

  return [...pixels.values()]
}

// One monochrome matrix for the CAD diodes and the live keycaps.
export const keyDisplay={columns:32,rows:32,pitchMM:.36,emitterMM:.345}
export function keyMask(action){
  const {columns,rows}=keyDisplay
  const cells=[]
  for(let j=0;j<rows;j++)for(let i=0;i<columns;i++){
    const x=i+.5-columns/2,y=Math.abs(j+.5-rows/2)
    const lit=action==='pause'
      ? Math.abs(x)>=3&&Math.abs(x)<8&&y<10
      : action==='next'
        ? (x>-9&&x<4&&y<=(4-x)*.74)||(x>5&&x<9&&y<10)
        : x>-7&&x<10&&y<=(10-x)*.625
    if(lit)cells.push([i,j])
  }
  return cells
}
