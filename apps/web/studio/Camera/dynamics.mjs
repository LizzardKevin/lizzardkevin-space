import {Vector3 as V,Matrix4 as M,Quaternion as Q,DynamicDrawUsage,MathUtils} from 'three'

import {playerBounds} from './placement.mjs'
const {clamp,smoothstep}=MathUtils
const vx=new V(1,0,0),vz=new V(0,0,1),worldUp=new V(0,1,0)
const mm=([x,y,z])=>new V(x*.001,y*.001,z*.001)
// Through the cord, snap, slider and mid-plane of the doubled webbing.
// Each section is a rigid frame, so leather, stitches and the return layer bend together.
const outline=[[0,60.3,1.3],[0,46.96,17.5],[0,13.62,38.83],[.55,5.2,46.5],
 [2.15,3.42,69],[4.6,3.67,89],[7.5,4.87,109],[10,5.55,129],[9.5,7.53,149],
 [6.4,9.56,167],[4.1,9.8,184]].map(mm)
const radius=[0,6,6,2.6,3.35,3.45,4.74,5.47,7.45,9.5,9.79].map(a=>a*.001)

function axes(dst,at,tip,right,along,up){
 along.subVectors(tip,at).normalize()
 up.crossVectors(along,right)
 if(up.lengthSq()<1e-9)up.crossVectors(along,Math.abs(along.z)<.85?vz:worldUp)
 up.normalize()
 right.crossVectors(up,along).normalize()
 return dst.makeBasis(right,up,along).setPosition(at)
}
const getLocal=(geo,attr)=>geo.getAttribute(attr)?.array.slice()

function prepare(cuff){
 const origin=new M().copy(cuff.matrixWorld).invert()
 const meshes=[]
 const position=new V()
 cuff.traverse(object=>{
  if(!object.isMesh)return
  const g=object.geometry
  const local=new M().multiplyMatrices(origin,object.matrixWorld),back=local.clone().invert()
  const P=getLocal(g,'position'),N=getLocal(g,'normal'),U=getLocal(g,'tangent')
  const seg=new Uint8Array(P.length/3),weight=new Float32Array(P.length/3)
  for(let j=0;j<seg.length;j++){
   position.fromArray(P,j*3).applyMatrix4(local)
   const {y,z}=position
   // Keep the metal adjuster and the entire latch rigid. Blend only over fabric and cord.
   let f=0
   if(y>.0465)f=smoothstep(.050-y,0,.0037)
   else if(z<.037)f=1
   else if(z<.049)f=1+smoothstep(z,.037,.042)+smoothstep(z,.043,.049)
   else if(z<.073)f=3+smoothstep(z,.066,.073)
   else{
    for(let k=4;k<outline.length-1;k++){
     f=k+smoothstep(z,outline[k+1].z-.010,outline[k+1].z+.010)
     if(z<outline[k+1].z+.010)break
    }
   }
   f=Math.min(outline.length-2,f)
   seg[j]=Math.floor(f);weight[j]=f-seg[j]
  }
  for(const a of ['position','normal','tangent'])g.attributes[a]?.setUsage(DynamicDrawUsage)
  meshes.push({g,P,N,U,seg,weight,local,back,matrices:outline.map(()=>new M())})
 })
 return meshes
}
function deform(o,bones,world,floor){
 const {g,P,N,U,seg,weight,matrices,local,back}=o
 const p=g.attributes.position,n=g.attributes.normal,u=g.attributes.tangent
 const up=world.elements
 const ix=up[1],iy=up[5],iz=up[9],bias=up[13]-floor
 const scale2=1/(ix*ix+iy*iy+iz*iz)
 for(let k=0;k<bones.length;k++)matrices[k].multiplyMatrices(back,bones[k]).multiply(local)
 for(let j=0,i=0;j<seg.length;j++,i+=3){
  const a=matrices[seg[j]].elements,b=matrices[seg[j]+1].elements,t=weight[j],s=1-t
  const xx=a[0]*s+b[0]*t,xy=a[4]*s+b[4]*t,xz=a[8]*s+b[8]*t
  const yx=a[1]*s+b[1]*t,yy=a[5]*s+b[5]*t,yz=a[9]*s+b[9]*t
  const zx=a[2]*s+b[2]*t,zy=a[6]*s+b[6]*t,zz=a[10]*s+b[10]*t
  const x=P[i],y=P[i+1],z=P[i+2]
  const x0=xx*x+xy*y+xz*z+a[12]*s+b[12]*t
  const y0=yx*x+yy*y+yz*z+a[13]*s+b[13]*t
  const z0=zx*x+zy*y+zz*z+a[14]*s+b[14]*t
  const dh=Math.max(0,-(ix*x0+iy*y0+iz*z0+bias))*scale2
  p.setXYZ(j,x0+ix*dh,y0+iy*dh,z0+iz*dh)
  const r=N[i],q=N[i+1],h=N[i+2]
  n.setXYZ(j,xx*r+xy*q+xz*h,yx*r+yy*q+yz*h,zx*r+zy*q+zz*h)
  if(u){
   const k=j*4,r=U[k],q=U[k+1],h=U[k+2]
   u.setXYZ(j,xx*r+xy*q+xz*h,yx*r+yy*q+yz*h,zx*r+zy*q+zz*h)
  }
 }
 p.needsUpdate=n.needsUpdate=true;if(u)u.needsUpdate=true
 g.boundingBox=null;g.boundingSphere=null
}
function reset(o){
 for(const [a,data] of [['position',o.P],['normal',o.N],['tangent',o.U]]){
  if(!data)continue
  const attr=o.g.attributes[a]
  attr.array.set(data);attr.needsUpdate=true
 }
 o.g.boundingBox=null;o.g.boundingSphere=null
}
export function bindStrap(root,nodes,limit=playerBounds){
 const {Cuff:cuff,Anchor:tab}=nodes
 root.updateWorldMatrix(true,true)
 const meshes=prepare(cuff)
 const up=new V(),along=new V(),width=vx.clone()
 const count=outline.length
 const rest=outline.slice(1).map((p,i)=>axes(new M(),outline[i],p,width,along,up).invert())
 const bone=rest.map(()=>new M()),current=outline.map(()=>new V()),prior=outline.map(()=>new V())
 const lengths=outline.map((p,i)=>i?p.distanceTo(outline[i-1]):0)
 const span=outline.map((p,i)=>i>1?p.distanceTo(outline[i-2]):0)
 const tether=outline.map(()=>new V())
 const start=new V(),temp=new V(),dir=new V(),diff=new V(),v=new V(),world=new M(),inv=new M(),bodyInv=new M()
 const looseQ=tab.quaternion.clone(),looseLocal=new V(0,-.027,.00417),down=looseLocal.clone().normalize()
 const pin=new V(),loose=new V(),old=new V(),localDir=new V(),part=new Q(),qinv=new Q()
 let asleep=true,timer=0,lastDt=1/120
 const oldRoot=new M().copy(root.matrixWorld)
 const drift=new V(),pinStart=new V(),pinEnd=new V()
 const laid=new M(),yawMatrix=new M(),centre=new V(),motion=new V(),axisTmp=new V()
 let adjusted=false
 const pts=outline.map(()=>new V())
 function constraint(i,j,target,amount){
  diff.subVectors(current[j],current[i])
  const length=diff.length()
  if(length<1e-9)return
  diff.multiplyScalar((length-target)/length*amount*(i===0?1:.5))
  if(i)current[i].add(diff)
  current[j].sub(diff)
 }
 function settle(){
  for(let i=0;i<count;i++)current[i].copy(prior[i].copy(tether[i]))
  pin.copy(tab.position).applyMatrix4(tab.parent.matrixWorld)
  old.copy(loose.copy(looseLocal).applyQuaternion(looseQ).add(tab.position).applyMatrix4(tab.parent.matrixWorld))
 }
 // Find the smallest change of direction in which the folded loop can rest on the table.
 // Rotate about the actual eyelet, never about the model origin.
 function lay(flat,k){
  tether.forEach((p,i)=>p.copy(outline[i]).applyMatrix4(world))
  laid.identity();adjusted=false
  if(!flat||!limit)return
  centre.copy(tether[0])
  const {left,right,front,back}=limit
  function clear(angle){
   const s=Math.sin(angle),c=Math.cos(angle)
   for(let i=2;i<count;i++){
    const x=tether[i].x-centre.x,z=tether[i].z-centre.z
    const u=centre.x+c*x+s*z,w=centre.z-s*x+c*z
    const margin=k*(i===2?.012:.014)
    if(u>left-margin&&u<right+margin&&w>back-margin&&w<front+margin)return false
    if(i===3){
     temp.set(u,tether[i].y,w).applyMatrix4(bodyInv)
     if(temp.x<.066&&temp.z<.042&&temp.z>-.041)return false
    }
   }
   return true
  }
  if(clear(0))return
  for(let j=1;j<=90;j++){
   const a=j*Math.PI/90
   const yaw=clear(-a)?-a:clear(a)?a:0
   if(!yaw)continue
   yawMatrix.makeRotationY(yaw)
   motion.copy(centre).sub(axisTmp.copy(centre).applyMatrix4(yawMatrix))
   yawMatrix.setPosition(motion)
   for(const p of tether)p.applyMatrix4(yawMatrix)
   laid.multiplyMatrices(inv,yawMatrix).multiply(world);adjusted=true
   return
  }
 }
 function restPose(floor){
  if(!adjusted){for(const o of meshes)reset(o);return}
  for(const b of bone)b.copy(laid)
  for(const o of meshes)deform(o,bone,world,floor)
 }
 function contacts(i,floor,k){
  const p=current[i]
  const height=floor+radius[i]*k
  if(p.y<height){
   p.y=height
   prior[i].y=Math.min(prior[i].y,height)
   prior[i].x+=.19*(p.x-prior[i].x);prior[i].z+=.19*(p.z-prior[i].z)
  }
  temp.copy(p).sub(drift).applyMatrix4(bodyInv)
  if(temp.x<.077&&temp.x>-.076&&temp.z>-.033&&temp.z<.028&&temp.y>-.009&&temp.y<.076){
   temp.x=.077
   p.copy(temp).applyMatrix4(root.matrixWorld).add(drift)
  }
  const x=temp.x-.0128,y=temp.y-.0409,r=Math.hypot(x,y)
  if(temp.z>.022&&temp.z<.136&&r<.044&&r>1e-8){
   temp.x=.0128+x*.044/r;temp.y=.0409+y*.044/r;p.copy(temp).applyMatrix4(root.matrixWorld).add(drift)
  }
  if(limit&&i>1&&p.y<limit.top+.011*k){
   const margin=k*(i<3?.012:.011)
   const a=p.x-limit.left+margin,b=limit.right+margin-p.x,c=p.z-limit.back+margin,d=limit.front+margin-p.z
   const gap=Math.min(a,b,c,d)
   if(gap>0){
    if(gap===a)p.x-=a
    else if(gap===b)p.x+=b
    else if(gap===c)p.z-=c
    else p.z+=d
   }
  }
 }
 tether.forEach((p,i)=>p.copy(outline[i]).applyMatrix4(cuff.matrixWorld))
 settle()
 function tick(dt=1/60,floor=0,reduced=false){
  root.updateWorldMatrix(true,true)
  world.copy(cuff.matrixWorld);inv.copy(world).invert();bodyInv.copy(root.matrixWorld).invert()
  const size=dir.setFromMatrixColumn(world,0).length()
  const lift=Math.max(0,root.matrixWorld.elements[13]-floor)
  const grounded=lift<size*.00036&&root.matrixWorld.elements[5]>size*.9996
  const moved=oldRoot.elements.some((a,j)=>Math.abs(a-root.matrixWorld.elements[j])>1e-6)
  if(asleep&&grounded){
   if(moved){
    lay(true,size);restPose(floor);settle();oldRoot.copy(root.matrixWorld)
   }
   return false
  }
  asleep=false
  lay(lift<size*.049,size)
  dt=clamp(dt,1/480,.048)
  if(moved)timer=0
  else timer+=dt
  oldRoot.copy(root.matrixWorld)
  if(grounded&&timer>(reduced?.06:.79)){
   restPose(floor)
   tab.quaternion.copy(looseQ)
   settle();asleep=true
   return true
  }
  if(!grounded&&!moved&&timer>2.7)return false
  // Integrate by eyelet travel as well as elapsed time. A pointer can cross the
  // stage between frames, while each segment is only about two centimetres.
  const travel=current[0].distanceTo(tether[0])
  const sub=Math.min(32,Math.max(Math.ceil(dt*120),Math.ceil(travel/(.020*size)))),h=dt/sub
  start.copy(current[0])
  const damp=Math.exp(-h*(reduced?36:grounded?18:4.26)),flat=1-smoothstep(lift/size,.001,.042)
  pinStart.copy(pin);pinEnd.copy(tab.position).applyMatrix4(tab.parent.matrixWorld)
  for(let step=1;step<=sub;step++){
   current[0].lerpVectors(start,tether[0],step/sub)
   drift.subVectors(current[0],tether[0])
   pin.lerpVectors(pinStart,pinEnd,step/sub)
   for(let i=1;i<count;i++){
    const p=current[i],last=prior[i]
    v.subVectors(p,last).multiplyScalar(damp*h/lastDt).clampLength(0,2.7*h)
    last.copy(p);p.add(v);p.y-=9.81*h*h
    if(flat>0)p.lerp(tether[i],flat*(1-Math.exp(-h*(11+35*smoothstep(timer,.04,.38)))))
   }
   for(let t=0;t<10;t++){
    for(let i=2;i<count;i++)constraint(i-2,i,span[i]*size,i===2?.065:i===3?.055:.31)
    for(let i=1;i<count;i++){
     constraint(i-1,i,lengths[i]*size,1);contacts(i,floor,size)
    }
   }
   // Finish at the free end so resolving one span cannot stretch its predecessor.
   // Preserve its direction and use the horizontal reach left by table contact.
   for(let i=1;i<count;i++){
    const a=current[i-1],b=current[i],length=lengths[i]*size
    diff.subVectors(b,a)
    if(diff.lengthSq()<1e-16)diff.subVectors(tether[i],tether[i-1])
    diff.setLength(length)
    const minY=floor+radius[i]*size
    if(a.y+diff.y<minY){
     const rise=Math.min(length,minY-a.y)
     diff.y=0
     if(diff.lengthSq()<1e-16)diff.set(0,0,1)
     diff.setLength(Math.sqrt(Math.max(0,length*length-rise*rise)))
     diff.y=rise
    }
    b.addVectors(a,diff)
   }
   // The unused red quick-release is a second, short pendulum at the opposite lug.
   v.subVectors(loose,old).multiplyScalar(damp*h/lastDt).clampLength(0,1.6*h)
   old.copy(loose);loose.add(v);loose.y-=9.81*h*h
   dir.subVectors(loose,pin).setLength(looseLocal.length()*size)
   loose.copy(pin).add(dir);loose.y=Math.max(floor+.008*size,loose.y)
   if(flat>0)loose.lerp(temp.copy(looseLocal).applyQuaternion(looseQ).add(tab.position).applyMatrix4(tab.parent.matrixWorld),flat*.28)
   lastDt=h
  }
  tab.parent.getWorldQuaternion(qinv)
  qinv.multiply(looseQ).invert()
  localDir.subVectors(loose,pin).normalize().applyQuaternion(qinv)
  tab.quaternion.copy(looseQ).multiply(part.setFromUnitVectors(down,localDir))
  width.copy(vx)
  for(let i=0;i<count;i++)pts[i].copy(current[i]).applyMatrix4(inv)
  for(let i=0;i<bone.length;i++){
   axes(bone[i],pts[i],pts[i+1],width,along,up).multiply(rest[i])
   if(grounded&&timer>.44){
    const s=smoothstep(timer,.44,.77),e=bone[i].elements
    for(let j=0;j<16;j++)e[j]+=((laid.elements[j])-e[j])*s
   }
  }
  for(const o of meshes)deform(o,bone,world,floor)
  return true
 }
 return Object.assign(tick,{points:current,radius})
}
