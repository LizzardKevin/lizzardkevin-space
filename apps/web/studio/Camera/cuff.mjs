import * as T from 'three'
import {PI,tau,cos,sin,V,geometry,mesh,frame,contour,box,ball,lathe,ring,rim,tube,joint,press,rect,shell} from './shape.mjs'
import {label} from './finish.mjs'
function lug(root,m,s){
 const bracket=frame(root,s*64.45,66.29,s>0?4.32:-2.41,[0,s*PI/2,0])
 ring(bracket,m.seam,3.84,-1,1.34,0,.18,30)
 ring(bracket,m.steel,3.42,1.29,2.53,0,.16,34)
 const loop=frame(bracket,0,.14,4.38,[0,PI/2,0])
 ring(loop,m.silver,3.19,-1.25,1.25,1.74,.21,36)
 box(loop,m.silver,2.55,0,0,2.82,5.95,2.29,.89,.28)
 ring(loop,m.gun,1.82,-1.31,1.31,1.56,.09,32)
 const bale=frame(bracket,.14,-1.96,5.39,[0,0,-.26])
 const path=[[-1.86,1.78,-1.31],[-1.84,2.31,.17],[.11,2.61,2.77],[1.98,1.19,3.65],[2.99,-2.53,3.64],[3.17,-4.6,3.08],[2.15,-5.43,2.33],[-2.33,-5.65,1.88],[-3.25,-4.48,1.36],[-3.05,-1.26,.08]]
 tube(bale,m.steel,path,.65,8,38,true)
 tube(bale,m.rubber,path.slice(3,10),1.07,9,22)
}
function anchor(parent,m,offset){
 const p=frame(parent,0,0,offset)
 ring(p,m.redEdge,7.91,-1.84,1.96,0,.35,54)
 ring(p,m.accent,7.87,-.72,.06,7.5,.09,48)
 ring(p,m.key,7.68,1.74,2.71,0,.32,56)
 ring(p,m.black,7.56,-2.51,-1.57,0,.35,54)
 label(p,m.typeMetal,'@pd',0,-1.85,2.755,7.71,4.46,[0,0,-.23])
 label(p,m.rim,'@pd',0,-1.96,-2.555,7.34,4.06,[0,PI,-.23])
 box(p,m.redEdge,0,7.36,.16,5.64,1.45,3.12,.66,.38)
}
function ribbon(path,width,thick,from,to,steps,mat,parent,lift=0,endRadius=0){
 const len=path.getLength()
 const v=[],i=[],uv=[]
 const half=thick/2
 function point(s,w,h){
  const u=Math.min(1,Math.max(0,s/len))
  const c=path.getPointAt(u),t=path.getTangentAt(u)
  const across=V(t.z,0,-t.x).normalize()
  if(t.z<0)across.negate()
  // Preserve the selvedge through the folded tip.
  if(Math.abs(t.z)<.5)across.set(1,0,0)
  const normal=t.clone().cross(across).normalize()
  return c.addScaledVector(across,w).addScaledVector(normal,h)
 }
 const prof=rect(width,thick,Math.min(.36,half*.83),2),n=prof.length
 for(let a=0;a<=steps;a++){
  const u=a/steps,s=from+(to-from)*u,d=Math.min(s-from,to-s)
  const cut=endRadius&&d<endRadius?endRadius-Math.sqrt(endRadius**2-(endRadius-d)**2):0
  for(let j=0;j<n;j++){
   const [w,h]=prof[j]
   const b=w*(1-(2*cut/width))
   const k=a*n+j,l=a*n+(j+1)%n
   v.push(...point(s,b,h+lift).toArray());uv.push(b/mat.project,s/mat.project)
   if(a<steps)i.push(k,l,l+n,k,l+n,k+n)
  }
 }
 for(let j=1;j<n-1;j++){
  let a=steps*n;i.push(0,j+1,j,a,a+j,a+j+1)
 }
 const o=mesh(parent,geometry(v,i,uv),mat)
 o.userData.mapped=true
 return point
}
function woven(parent,m){
 const guide=[[0,16.36,35.53],[.22,10.02,40.38],[.51,6.85,46.38],[1.11,4.86,58.38],[3.05,5.62,79],[7.35,7.92,105],[11.46,9.48,129],[10.58,14.4,153],[6.43,18.68,170.91],[4.9,19.16,177.12],[4.21,17.38,182.56],[4.01,13.27,186.06],[3.91,8.61,186.53],[3.83,4.68,184.9],[3.99,2.16,181.71],[4.22,1.03,175.95],[5.34,1.12,164.96],[8.56,1.36,131],[6.74,1.38,105],[3,1.17,77],[1.05,1.87,56],[.67,3.6,46.16],[.03,9.42,39.55],[0,16.34,35.36]]
 const path=new T.CatmullRomCurve3(guide.map(a=>V(...a)),false,'centripetal')
 path.arcLengthDivisions=560
 const len=path.getLength()
 const point=ribbon(path,19,1.74,0,len,190,m.ash,parent)
 for(let side of [-1,1]){
  const curve=Array.from({length:97},(_,i)=>point(len*i/96,side*9.42,0).toArray())
  tube(parent,m.hem,curve,.15,5,148)
 }
 // Tan facing, its turned corners, the embossed wordmark and two rows of saddle stitching.
 const a=37,b=161
 ribbon(path,16.45,.97,a,b,108,m.tan,parent,1.24,2.18)
 for(const side of [-1,1]){
  for(let k=a+2.35;k<b-1.81;k+=2.65){
   const u=side*7.11
   tube(parent,m.stitch,[point(k,u,1.75).toArray(),point(k+1.78,u,1.75).toArray()],.172,5,1)
   const q=point(k,u,1.682);ball(parent,m.emboss,q.x,q.y,q.z,.232,.167,.24,6)
  }
 }
 for(let s of [a+1.17,b-1.19]){
  for(let j=-2;j<=2;j++)tube(parent,m.stitch,[point(s,2.33*j-.79,1.744).toArray(),point(s,2.33*j+.79,1.744).toArray()],.145,5,1)
 }
 label(parent,m.emboss,'peak design',0,0,0,33.54,4.36,null,(x,y)=>point(135.16-x,-y,1.78).toArray(),64,5)
 const slider=frame(parent,1.52,3.42,60.34,[0,.085,0])
 rim(slider,m.silver,0,0,-6.58,21.49,6.8,2.54,1.17,13.16,null,7)
 label(slider,m.key,'@pd',5.32,3.46,2.21,5.81,3.16,[-PI/2,0,.04])
 const folded=frame(parent,0,13.62,38.83,[-.66,0,0])
 box(folded,m.hem,0,0,.69,18.94,11.21,1.72,1.64,.4)
 box(folded,m.rubber,0,1.96,1.08,19.08,6.73,2.51,1.06,.4)
 for(let j=-8;j<=8;j++)tube(folded,m.blue,[[j*.87-.41,-4.42,1.56],[j*.87+.4,-2.09,1.62]],.245,6,1)
}
export function wrist(root,m){
 const rig=joint(root,'Wrist',0,0,0,'accessory',null,null)
 lug(rig,m,1);lug(rig,m,-1)
 const strap=joint(rig,'Cuff',71.98,0,6.24,'rest',[0,1,0],null,[0,.644,0])
 const buckle=frame(strap,0,38.78,18.59,[-.682,0,0])
 const outside=contour([[-11.18,-21.86],[-11.61,-13.56],[-11.65,1.94],[-10.34,7.72],[-7.17,10.97],[0,12.54],[7.17,10.97],[10.34,7.72],[11.65,1.94],[11.61,-13.56],[11.18,-21.86],[9.93,-25.24],[7.76,-26.48],[-7.76,-26.48],[-9.93,-25.24]],4)
 const shrink=d=>outside.map(([x,y])=>[x*(1-d/11.65),(y+7)*(1-d/19.52)-7])
 shell(buckle,m.rubber,[[-4.31,shrink(1.29)],[-3.59,shrink(.29)],[-2.41,shrink(0)],[1.65,shrink(0)],[2.5,shrink(.61)],[2.71,shrink(.91)]])
 box(buckle,m.seam,0,-5.6,2.72,17.84,28.91,.69,7.32,.23)
 box(buckle,m.black,0,-13.7,3.19,17.08,11.35,.52,2.13,.17)
 for(let s of [-1,1]){
  const side=contour([[8.22,-20.1],[7.66,-14.66],[7.72,-4.3],[7.86,2.13],[5.22,6.58],[3.83,8.24],[4.62,10.21],[8.39,8.75],[10.81,3.77],[11.18,-16.37],[10.31,-23.68],[9.61,-24.92]],3)
  const edge=t=>side.map(([x,y])=>[s*(x*(1-t)+9*t),y*(1-t*.16)])
  const section=t=>s<0?edge(t).reverse():edge(t)
  shell(buckle,m.rubber,[[2.17,section(0)],[3.21,section(0)],[4.38,section(.16)],[4.71,section(.37)]])
 }
 box(buckle,m.seam,0,-22.89,2.78,18.97,5.91,.61,1.23,.16)
 box(buckle,m.hem,0,-23.79,3.57,18.49,6.44,2.8,1.4,.72)
 const q=press(buckle,'AnchorRelease',0,0,4.05,1.12)
 anchor(q,m,0)
 for(let s of [-1,1]){
  tube(strap,m.cord,[[s*1.22,46.97,17.54],[s*1.33,50.5,15.84],[s*1.37,54.21,11.97],[s*1.27,58.72,6.71],[s*.72,59.34,3.59],[0,59.43,1.8]],1.03,8,24)
 }
 tube(strap,m.cord,[[1.85,57.95,5.78],[1.39,60.31,1.27],[-.65,61.92,.21],[-2.03,59.41,2.75],[-1.3,57.63,5.81],[0,57.86,6.39]],1.09,7,26,true)
 woven(strap,m)
 const other=joint(rig,'Anchor',-71.61,60.48,-2.46,'swing',[0,0,1],null,[0,-1.03,-.15])
 for(let s of [-1,1]){
  tube(other,m.cord,[[0,.1,0],[s*1.2,-1.9,2.04],[s*1.14,-7.32,3.69],[s*1.1,-15.1,4.11],[s*1.17,-20.1,4.26]],.94,8,19)
 }
 anchor(frame(other,0,-27.08,4.17,[.06,.21,-.06]),m,0)
}
