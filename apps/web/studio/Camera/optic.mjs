import * as T from 'three'
import {PI,tau,cos,sin,sqrt,rad,min,max,abs,geometry,mesh,frame,box,ring,roller,knurl,lathe,ball,joint,press,spin} from './shape.mjs'
import {label,band} from './finish.mjs'
import {cx,cy,flange} from './body.mjs'
const seat=flange+27.5,front=64.4
function adapter(root,m){
 const p=frame(root,cx,cy,0)
 lathe(p,m.black,[[0,15.6],[31.51,15.6],[31.92,16.86],[31.92,17.77],[31.3,18.1],[29.8,22.55],[0,22.55]],112)
 lathe(p,m.copper,[[30.31,17.65],[31.54,17.67],[31.67,17.9],[31.67,21.92],[31.26,22.34],[29.3,22.38]],112)
 ring(p,m.orange,31.55,18.02,21.64,31.3,.1,112)
 ring(p,m.silver,31.21,22.26,flange,28.3,.09,112)
 ring(p,m.black,30.89,flange,26.91,0,.14,112)
 ring(p,m.orange,31.09,23.22,25.64,30.65,.15,112)
 ball(p,m.redEdge,30.14,7.85,24.56,.76,.87,.86)
 lathe(p,m.matte,[[27.61,26.44],[30.65,26.44],[30.91,26.66],[30.91,27.9],[31.84,28.35],[31.84,48.82],[31.55,49.18],[28.36,49.18],[27.61,26.44]],112)
 ring(p,m.silver,30.35,49.04,seat,23.55,.13,100)
 ring(p,m.jet,31.64,35.72,41.34,30.45,.16,112)
 for(let a of [28.46,41.31])roller(p,m.black,0,0,a,a+7.19,32.41,161,.59,-.133)
 // Both registration dots and the spring-loaded C/Y latch are on the adapter.
 const lock=frame(p,32.31*cos(.23),32.31*sin(.23),44.58,[0,0,.23])
 lock.rotateY(PI/2)
 ring(lock,m.jet,2.22,-1.27,.1,0,.14,28)
 const pin=joint(lock,'AdapterLock',0,0,0,'slide',[-1,0,0],[0,.00115])
 ring(pin,m.steel,1.37,-.17,2.58,0,.09,24)
 ring(pin,m.silver,1.99,2.31,3.21,0,.21,32)
 ball(pin,m.silver,0,0,3.09,1.82,1.82,.47)
 const r=31.91,z=38.5
 band(p,m.chalk,'MF ADAPTER',r,z,-.811,14.02,1.44)
 band(p,m.chalk,'C/Y-E  IV',r,z,-.306,14.3,2.22)
 band(p,m.chalk,'@kf',r,z,.166,3.68,3.19)
 band(p,m.chalk,'K&F CONCEPT',r,z,.667,24.25,1.92)
 band(p,m.chalk,'@kf',r,z,PI,3.22,2.9)
 ball(p,m.redEdge,0,31.86,z,.91,.54,.91)
}
function scales(p,m){
 const a=spin(p,'Aperture',0,0,0,[-1.192,0],null,{stops:[0,-.163,-.326,-.491,-.66,-.824,-.992,-1.192],values:[1.4,2,2.8,4,5.6,8,11,16]})
 ring(p,m.seam,33.95,-.21,14.19,0,.17,100)
 ring(a,m.black,34.94,.02,1.01,31,.19,120)
 ring(a,m.jet,34.51,.94,6.21,32,.21,112)
 knurl(a,m.rubber2,35.45,1.01,6.16,134,3,.79)
 ring(a,m.matte,34.77,6.11,10.11,32.31,.13,120)
 for(let [k,s] of ['1,4','2','2,8','4','5,6','8','11','16'].entries()){
  const u=-a.userData.alpha.stops[k]
  band(a,m.paper,s,34.82,8.14,u,s.includes(',')?3.68:s.length*1.39,2.02)
 }
 ring(p,m.black,34.58,10.25,14.02,32,.09,120)
 for(let i of [-1,1]){
  for(let [s,u] of [['4',.11],['8',.219],['11',.304],['16',.443]]){
   band(p,m.paper,s,34.64,11.49,i*u,s.length*1.12,1.61)
  }
  for(let u of [.037,.059,.086,.127,.19,.282,.449]){
   band(p,m.paper,'@white',34.64,13.24,i*u,.184,.85)
  }
 }
 band(p,m.paper,'@white',34.64,12.12,0,.413,2.96)
 band(p,m.red,'@white',34.64,13.46,.153,.23,.67)
 band(p,m.paper,'Lens made in West Germany',34.64,12.15,PI,31.8,1.66)
 const f=spin(p,'Focus',0,0,0,[-.226,3.614],null,{stops:[-.226,0,.283,.642,.927,1.188,1.54,1.799,2.15,2.72,3.614],values:['∞',15,7,4,3,2.5,2,1.75,1.5,1.25,1],extension:.0078})
 ring(f,m.black,35.04,14.17,21.24,31,.14,120)
 const meter=[['∞',.226],['15',0],['7',-.283],['4',-.642],['3',-.927],['2,5',-1.188],['2',-1.54],['1,75',-1.799],['1,5',-2.15],['1,25',-2.72],['1',-3.614],['m',-3.812]]
 const feet=[['50',.006],['25',-.247],['15',-.54],['10',-.909],['8',-1.22],['6',-1.702],['5',-2.107],['4',-2.803],['3,5',-3.302],['ft',-3.812]]
 for(const [j,list] of [meter,feet].entries()) for(const [str,angle] of list){
  const w=str==='∞'?3.51:str.length*1.47-(str.includes(',')?.63:0)
  band(f,j?m.orangeType:m.paper,str,35.098,j?19.43:16.24,angle,w,str==='∞'?1.79:2.05)
 }
 ring(f,m.jet,34.62,21.18,42.51,30.2,.17,112)
 knurl(f,m.rubber2,35.55,21.21,42.46,132,13,.821)
 ring(f,m.matte,35.27,42.47,44.07,31.82,.17,128)
 return f
}
// Radiused slots through the flared annular plate, between the barrel and the rolled outer rim.
function vents(p,m,z){
 const inner=35.45,outer=40.33,middle=(inner+outer)/2,thick=.91
 const radius=(outer-inner)*.5
 const q=(a,r,t)=>[r*cos(a),r*sin(a),z+t+.26*(r-inner)]
 const v=[],ix=[]
 function patch(a,b,c,d){
  let k=v.length/3;v.push(...a,...b,...c,...d);ix.push(k,k+1,k+2,k,k+2,k+3)
 }
 for(let j=0;j<3;j++){
  const mid=j*tau/3+PI*.46,edge=.279
  const section=[]
  for(let k=0;k<=12;k++)section.push([inner+(outer-inner)*(.5-.5*cos(k*PI/12)),edge-Math.sin(k*PI/12)*radius/middle])
  for(let k=0;k<section.length-1;k++){
   const [a,w]=section[k],[b,t]=section[k+1]
   for(let h=0;h<10;h++){
    const s=h/5-1,u=(h+1)/5-1
    patch(q(mid+s*w,a,thick),q(mid+s*t,b,thick),q(mid+u*t,b,thick),q(mid+u*w,a,thick))
    patch(q(mid+s*w,a,0),q(mid+u*w,a,0),q(mid+u*t,b,0),q(mid+s*t,b,0))
   }
   patch(q(mid+w,a,0),q(mid+w,a,thick),q(mid+t,b,thick),q(mid+t,b,0))
   patch(q(mid-w,a,0),q(mid-t,b,0),q(mid-t,b,thick),q(mid-w,a,thick))
  }
 }
 mesh(p,geometry(v,ix),m.matte)
}
function uvHood(p,m){
 const z=front
 ring(p,m.jet,34.84,z,z+3.3,33.38,.17,128)
 ring(p,m.matte,34.96,z+.27,z+3.08,34.61,.14,128)
 for(let a of [.548,1.91,3.223,4.59])roller(p,m.matte,0,0,z+.31,z+3.04,35.16,19,.26,0,a+PI/2-.201,a+PI/2+.201)
 for(let [str,u,w] of [['K&F CONCEPT®',-.954,14.74],['NANO-X',-.528,9.48],['MRC',-.244,5.17],['UV',-.054,3.32],['67mm',.149,6.35]])
  band(p,m.chalk,str,35.017,z+1.66,u,w,1.48)
 ring(p,m.black,33.51,z+.06,z+1.13,32.07,.1,128)
 ring(p,m.jet,33.56,z+1.27,z+3.37,32.47,.08,128)
 ring(p,m.matte,35.54,z+3.32,z+7.75,32.55,.17,128)
 for(let j=0;j<4;j++){
  const a=z+3.41+j*.92
  lathe(p,m.black,[[32.66,a+.57],[32.24,a+.46],[32.24,a+.12],[32.66,a]],100)
 }
 band(p,m.chalk,'SIOTI',35.61,z+5.38,.032,6.62,1.79)
 band(p,m.chalk,'67mm',35.61,z+5.38,.298,6.75,1.61)
 vents(p,m,z+6.81)
 lathe(p,m.matte,[[40.06,z+8.03],[40.43,z+8.03],[40.72,z+8.39],[40.54,z+13.05],[40.26,z+13.36],[39.47,z+13.36],[39.27,z+13.14],[39.27,z+9.04],[40.06,z+8.93],[40.06,z+8.03]],144)
 ring(p,m.lip,40.31,z+13.259,z+13.38,40.09,.047,144)
}
// Spherical caps sit at different depths and have opposing curvatures. The entrance pupil
// remains visible at the centre and the coloured specular reflections move with the light.
function coating(p,id,R,z,sag,color,metal,rough,opacity,order,edges){
 const seg=96,N=sag?14:1,v=[],uv=[],ix=[],rgb=[]
 const tint=edges?.map(c=>new T.Color(c))
 const radius=sag?(R*R+sag*sag)/(2*abs(sag)):0
 for(let j=0;j<=N;j++){
  const t=j/N,r=R*t,b=z-(sag?Math.sign(sag)*(radius-sqrt(max(0,radius*radius-r*r))):0)
  for(let i=0;i<=seg;i++){
   const a=i*tau/seg
   v.push(r*cos(a),r*sin(a),b);uv.push(.5+.5*t*cos(a),.5+.5*t*sin(a))
   let k=j*(seg+1)+i
   if(j<N&&i<seg){
    ix.push(k,k+seg+1,k+seg+2)
    if(j)ix.push(k,k+seg+2,k+1)
   }
   if(tint){
    const u=t*t*(tint.length-1),q=min(tint.length-2,Math.floor(u))
    const c=tint[q].clone().lerp(tint[q+1],u-q).multiplyScalar(.87+.16*sin(a*2+1))
    rgb.push(c.r,c.g,c.b)
   }
  }
 }
 const geo=geometry(v,ix,uv)
 const normals=geo.attributes.normal
 for(let j=0;j<=N;j++)for(let i=0;i<=seg;i++){
  const r=radius?Math.sign(sag)*R*(j/N)/radius:0
  normals.setXYZ(j*(seg+1)+i,r*cos(i*tau/seg),r*sin(i*tau/seg),sqrt(1-r*r))
 }
 if(tint)geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
 const glass=new T.MeshStandardMaterial({name:id,vertexColors:!!tint,color,roughness:rough,metalness:metal,opacity,transparent:opacity<1,depthWrite:opacity===1})
 const o=mesh(p,geo,glass)
 o.userData.separate=true;o.name='A7_'+id;o.renderOrder=order
 return o
}
function barrel(p,m){
 lathe(p,m.black,[[30.41,42.17],[33.36,42.17],[33.65,42.59],[33.65,48.63],[34.99,50.24],[35.02,64.13],[34.76,front],[33.37,front],[33.37,60.54],[31.79,56.12],[30.75,55.91],[30.05,52.14],[28.46,50.83],[28.65,42.17],[30.41,42.17]],136)
 ring(p,m.matte,34.07,44.24,48.34,33.47,.13,116)
 ring(p,m.jet,34.21,48.43,49.21,33.41,.12,116)
 for(let j=0;j<5;j++){
  const z=60.61+j*.75
  lathe(p,m.black,[[33.43,z+.55],[33,z+.47],[33,z+.12],[33.43,z]],104)
 }
 // Inward-facing nameplate, on the cone below the M67 thread.
 band(p,m.chalk,'Carl Zeiss',32.36,58.14,.37,15.78,2.37,true,.357)
 band(p,m.paper,'Planar  1,4/85',32.36,58.14,2.72,25.04,2.49,true,.357)
 band(p,m.red,'T*',32.36,58.14,3.908,4.43,2.74,true,.357)
 for(let i=0;i<5;i++){
  const z=51+i*.93,inner=28.8+i*.4
  lathe(p,i%2?m.matte:m.black,[[inner+1.18,z+.77],[inner+.14,z+.77],[inner,z+.63],[inner,z],[inner+1.18,z]],100)
 }
 lathe(p,m.jet,[[23.9,28.34],[29.2,35],[30.2,51.76],[28.6,51.76],[27.1,47.42],[24.5,39.24],[23.9,28.34]],112)
 for(let j=0;j<10;j++){
  const a=23.57+.459*j,z=36.92+j*1.32
  lathe(p,j===8?m.graphite:m.black,[[a+1.47,z+.63],[a+.17,z+.63],[a,z+.49],[a,z],[a+1.47,z]],84)
 }
 for(let j=0;j<8;j++){
  const t=j*PI/4
  lathe(p,m.matte,[[16.8,29.54],[25.56,29.54],[25.56,29.62],[16.8,29.62],[16.8,29.54]],14,0,0,0,null,t,t+PI/4-.003)
 }
 coating(p,'Pupil',24.73,24.71,-3.6,0xffffff,.53,.24,1,0,[0x02030b,0x121529,0x4f2737,0x553422,0x171114])
 coating(p,'PlanarRear',24.22,35.07,-5.44,0xd99846,.91,.085,.315,1)
 coating(p,'PlanarInner',27.82,48.61,8.97,0x3148ce,.94,.086,.224,2)
 coating(p,'PlanarTStar',29.13,59.49,8.94,0x8672c8,.77,.078,.256,3)
 coating(p,'UV67',32.5,front+1.17,0,0x2fc886,.81,.076,.036,4)
 uvHood(p,m)
}
export function optics(root,m){
 adapter(root,m)
 const p=joint(root,'Planar',cx,cy,seat,'mount',[0,0,1],[0,0],null,{focalLength:.085,format:[.0359,.0239]})
 scales(p,m)
 const tube=joint(p,'Barrel',0,0,0,'slide',[0,0,1],[0,.0078])
 barrel(tube,m)
 joint(tube,'OpticalAxis',0,0,59.49,'aim',[0,0,1],null,null,{up:[0,1,0],frontRim:.01827})
 joint(tube,'EntrancePupil',0,0,59.49-68.7,'aim',[0,0,1],null,null,{up:[0,1,0],focalLength:.085})
 joint(root,'Sensor',cx,cy,flange-18,'aim',[0,0,1],null,null,{up:[0,1,0],sensor:[.0359,.0239]})
}
