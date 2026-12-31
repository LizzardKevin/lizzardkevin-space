import * as T from 'three'

const V=T.Vector3,Q=T.Quaternion
const {lerp,clamp,smoothstep}=T.MathUtils
const back=new Q().setFromAxisAngle(new V(0,1,0),Math.PI)

// Supporting points of the rigid body, grip, eyecup and round barrel.
// Flexible lugs are intentionally outside this fit: a swinging strap must not
// change magnification or move the control under the photographer's finger.
function silhouette(){
 const points=[]
 function box(x0,x1,y0,y1,z0,z1){
   for(const x of [x0,x1])for(const y of [y0,y1])for(const z of [z0,z1])
      points.push(new V(x,y,z).multiplyScalar(.001))
 }
 box(-66,66,0,72,-26,16)
 box(-66,-25,0,72,7,39)
 box(-10,34,58,96.5,-37,11)
 box(-60,-10,67,79,-19,11)
 box(-79,-66,24,69,-10,7)
 box(66,76,35,69,-8,10)
 for(let j=0;j<16;j++){
   const a=j*Math.PI/8
   for(const [z,r] of [[.032,.033],[.091,.036],[.132,.041]])
      points.push(new V(.0128+r*Math.cos(a),.0409+r*Math.sin(a),z))
 }
 return points
}

// Fit against all four frustum planes. Each lower or upper bound on camera X
// (or Y) is affine in distance. The intersection gives the closest distance
// at which the body and the moving monitor both fit, including view offsets.
export function grip(a,root,nodes,scale){
 const points=silhouette()
 const monitor=[]
 for(const x of [0,.079])for(const y of [-.027,.027])for(const z of [-.003,.003]){
   monitor.push(new V(x,y,z));points.push(new V())
 }
 const {camera}=a,{ScreenTilt,ScreenHinge,EntrancePupil,Barrel,Planar}=nodes
 const rotation=new Q(),relative=new Q(),spin=new Q(),euler=new T.Euler(0,0,0,'YXZ')
 const matrix=new T.Matrix4(),point=new V(),origin=new V(),localEye=new V()
 const eye=new V(),subject=new V(),up=new V(),forward=new V()
 function place(k,aim){
   const [w,h]=a.size,aspect=w/h
   const m=camera.projectionMatrix.elements
   const xSpace=lerp(.80,.852,smoothstep(1.25-aspect,0,.81))
   const ySpace=Math.min(.743,Math.max(.46,1-137/h))
   const x0=(m[8]-xSpace)/m[0],x1=(m[8]+xSpace)/m[0]
   const y0=(m[9]-ySpace)/m[5],y1=(m[9]+ySpace)/m[5]
   for(let i=0;i<monitor.length;i++){
     points[points.length-monitor.length+i].copy(monitor[i])
       .applyQuaternion(ScreenTilt.quaternion).add(ScreenTilt.position)
       .applyQuaternion(ScreenHinge.quaternion).add(ScreenHinge.position)
   }
   localEye.copy(EntrancePupil.position).add(Barrel.position).add(Planar.position)
   const distance=camera.position.distanceTo(a.controls.target)
   const wide=smoothstep(distance,1.25,2.62)
   if(a.pose==='home')subject.set(lerp(.215,.151,wide),lerp(.367,.236,wide),-.068)
   else subject.copy(a.controls.target)

   up.set(0,1,0).applyQuaternion(camera.quaternion)
   spin.setFromEuler(euler.set(aim.x,aim.y,0,'YXZ'))
   camera.getWorldDirection(forward)
   eye.copy(camera.position).addScaledVector(forward,.21*distance)
   let factor=scale
   // Close focus on a small object: keep the entrance pupil in front of the
   // subject and the grip on the viewer's side of it, even in a macro view.
   for(let pass=0;pass<3;pass++){
     rotation.setFromRotationMatrix(matrix.lookAt(eye,subject,up)).multiply(back).multiply(spin)
     relative.copy(camera.quaternion).invert().multiply(rotation)
     let left=-Infinity,right=Infinity,bottom=-Infinity,top=Infinity,near=-Infinity,far=Infinity
     for(const p of points){
       point.copy(p).applyQuaternion(relative)
       left=Math.max(left,-point.x-x0*point.z)
       right=Math.min(right,-point.x-x1*point.z)
       bottom=Math.max(bottom,-point.y-y0*point.z)
       top=Math.min(top,-point.y-y1*point.z)
       near=Math.max(near,point.z);far=Math.min(far,point.z)
     }
     let depth=Math.max((left-right)/(x1-x0),(bottom-top)/(y1-y0))
     factor=Math.min(scale,.62*distance/(depth-far))
     depth=Math.max(depth,near+(camera.near+.004)/factor)
     origin.set(((x0+x1)*depth+left+right)*.5,((y0+y1)*depth+bottom+top)*.5,-depth)
       .multiplyScalar(factor).applyQuaternion(camera.quaternion).add(camera.position)
     eye.copy(localEye).multiplyScalar(factor).applyQuaternion(rotation).add(origin)
   }
   root.position.lerp(origin,k)
   const arc=Math.sin(k*Math.PI)*Math.min(1,distance/.64)
   root.position.y+=.078*arc
   root.position.z+=.054*arc
   root.quaternion.slerp(rotation,k)
   root.scale.setScalar(lerp(scale,factor,k))
 }
 return place
}
