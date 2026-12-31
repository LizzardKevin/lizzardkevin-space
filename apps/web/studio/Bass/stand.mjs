import * as T from 'three'
import {batch,block,disc,lathe,tube} from './form.mjs'

// Distances in metres at display scale. The two longitudinal rails stay
// still while the hinge and its linked arms respond to a touch.
export const saddle={x:.026, y:.0156, z:.0145, r:.00205}
export const pad={y:.0918,z:-.006}
const rubber=0x222326,iron=0x353639,grey=0x46474b,steel=0xd4d0c8
export const railX=.0313
export function createStand(id,deck=false){
  const stand=new T.Group(),hinge=new T.Group()
  stand.name=id+'Stand'
  hinge.name=id+'_Fold'
  stand.add(hinge)
  const coated=new T.MeshStandardMaterial({name:'A_Frame_PowderCoat',vertexColors:true,roughness:.55,metalness:.28})
  const grip=new T.MeshStandardMaterial({name:'A_Frame_EVA',vertexColors:true,roughness:.86})
  const chrome=new T.MeshStandardMaterial({name:'A_Frame_Hardware',vertexColors:true,roughness:.32,metalness:.8})
  const feet=batch(stand,id+'_Feet',coated,.001)
  const frame=batch(hinge,id+'_Struts',coated,.001)
  const pads=batch(hinge,id+'_Rubber',grip,.001)
  const rivets=batch(hinge,id+'_Rivets',chrome,.001)
  // Shorten only the outriggers on the 25 mm ledge. The original bearings
  // and clearance between the two sides of the cradle are unchanged.
  const edge=deck?16:28
  const along=(out,x0,y0,x1,y1,w,z,d,c)=>
    block(out,(x0+x1)/2,(y0+y1)/2,z,w,Math.hypot(x1-x0,y1-y0),d,.63,c,-Math.atan2(x1-x0,y1-y0),.33,1)
  for(const s of [-1,1]){
    const x=s*31.3
    disc(feet,x,3.61,-edge-6,2.55,2*edge+12,iron,12,.26)
    for(const sign of [-1,1]){
      const p=[x,3.61,sign*edge],axis=[0,0,sign]
      lathe(feet,p,[[2.5,0,-90],[3.37,.14,-74],[3.61,.46],[3.61,9.87],[3.31,10.38,77],[2.8,10.44,90],[2.75,10.13,173],[.6,10.1,90],[0,9.92,90]],rubber,12,axis)
      // Three scalloped rings on each nonslip end cap.
      for(const j of [2,4.88,7.76])
        lathe(feet,p,[[3.59,j,-46],[3.69,j+.3],[3.59,j+.55,46]],0x2c2d2f,10,axis)
    }
    along(frame,x,4,s*3.55,90,4.65,-13.1,5.34,iron)
    along(frame,s*12.75,57.82,0,56.01,2.84,-16.39,1.84,rubber)
    block(frame,s*3.32,87.8,-13.02,6.5,7.63,7.42,1.15,0x2c2d2e,0,.32,2)
    for(const [u,y,z,r] of [[3.48,88.32,-9.48,1.24],[13.82,57.88,-10.62,.99]]){
      disc(rivets,u*s,y,z,r,.8,steel,10,.125)
      disc(frame,u*s,y,z+.74,.41,.26,0x161719,6,.055)
    }
    const a=s*saddle.x*1000, b=1000*saddle.y
    const nose=z=>deck&&z>17.9?17.9+(z-17.9)*.53:z
    const curve=[[30,-12],[30,-8.1],[29.1,-5.34],[26.9,-4.3],[19,-3.62],[16.58,-2.63],
      [b,.4],[b,5],[b,11],[b,17.92],[b,20],[17.6,22.45],[18.62,24.1],[18.63,27.8],
      [17.8,30.34],[17.82,32.04],[18.6,33.44],[20.2,34.1],[24,34.1]].map(([y,z])=>[a,y,nose(z)])
    tube(pads,curve,saddle.r*1000,rubber,9)
    disc(pads,a,23.63,nose(34.1),2.09,.77,0x292929,10,.18,[0,1,0])
  }
  disc(rivets,0,56.08,-15.62,.79,.54,steel,10)
  block(frame,0,90.53,-13,16.89,6.25,8.4,1.45,iron,0,.59,2)
  block(pads,0,pad.y*1000,-9.7,18.12,4.53,7.4,1.46,rubber,0,.89,3)
  for(const b of [feet,frame,pads,rivets])b.finish()
  return {stand,hinge}
}
