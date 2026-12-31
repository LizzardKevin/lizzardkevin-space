import {Box3,Matrix4,Vector3} from 'three'
import assembly from '../assembly.json' with {type:'json'}

// A solid is a union of convex prisms. Store one polygon at the centre of
// each prism and its extrusion vector. This keeps a thin tilted face thin
// even when its world bounding box spans most of the table.
const V=Vector3,{abs,min,max,cos,sin,PI}=Math
const eps=1e-10,normal=new V(),displacement=new V()
const vector=()=>new V()
function prism(local,half){
  // Parallel polygon edges contribute the same separating direction.
  const indices=[],directions=[]
  for(let i=0;i<local.length;i++){
    const edge=new V().subVectors(local[(i+1)%local.length],local[i]).normalize()
    if(!edge.lengthSq()||directions.some(d=>abs(d.dot(edge))>1-1e-12))continue
    directions.push(edge)
    indices.push(i)
  }
  const points=local.map(vector),edges=indices.map(vector),axial=vector()
  edges.push(axial)
  const faces=edges.map(vector),depth=vector(),bounds=new Box3()
  function update(matrix){
    bounds.makeEmpty()
    for(let i=0;i<local.length;i++)bounds.expandByPoint(points[i].copy(local[i]).applyMatrix4(matrix))
    depth.copy(half).applyMatrix4(matrix).sub(normal.setFromMatrixPosition(matrix))
    bounds.expandByVector(normal.set(abs(depth.x),abs(depth.y),abs(depth.z)))
    axial.copy(depth).normalize()
    for(let i=0;i<indices.length;i++){
      const j=indices[i]
      edges[i].subVectors(points[(j+1)%points.length],points[j]).normalize()
      faces[i].crossVectors(edges[i],axial).normalize()
    }
    faces[indices.length].crossVectors(edges[0],edges[1]).normalize()
  }
  return {points,depth,edges,faces,bounds,update}
}

export function solidShape(id,object){
  const bounds=new Box3(),groups=new Map(),parts=[]
  // The pad's root already scales its millimetre geometry to metres.
  const unit=id==='pad'?1:.001
  const paper=id.startsWith('paper')&&object.geometry?.attributes.position
  let paperVersion=-1,sheet,thickness
  function section(axis,low,high,outline,node=object,yaw=0){
    const c=cos(yaw)*unit,s=sin(yaw)*unit
    function place(u,v,h){
      const x=axis==='x'?h:u,y=axis==='z'?v:axis==='y'?h:u,z=axis==='z'?h:v
      return new V(c*x+s*z,unit*y,c*z-s*x)
    }
    const vertices=outline.map(([u,v])=>place(u,v,(low+high)/2))
    const half=place(0,0,(high-low)/2)
    if(paper){sheet=vertices;thickness=half}
    const part=prism(vertices,half)
    if(!groups.has(node))groups.set(node,{node,matrix:new Matrix4(),list:[]})
    groups.get(node).list.push(part)
    parts.push(part)
  }
  profiles(id,object,section)
  const frames=Array.from(groups.values())
  let shifted=true
  function sync(){
    // While a sheet flutters its vertices can leave the plane by several
    // millimetres. Settled ink stays within the nominal 0.32 mm stack pitch.
    if(paper&&paper.version!==paperVersion){
      let lo=-.00016,hi=.00016
      for(let i=0;i<paper.count;i++){
        const z=paper.getZ(i)
        lo=min(lo,z);hi=max(hi,z)
      }
      for(const v of sheet)v.z=(lo+hi)/2
      thickness.z=(hi-lo)/2
      paperVersion=paper.version
      shifted=true
    }
    let changed=false
    for(const frame of frames){
      const {node,matrix,list}=frame
      node.updateWorldMatrix(true,false)
      if(!shifted&&matrix.equals(node.matrixWorld))continue
      matrix.copy(node.matrixWorld)
      for(const part of list)part.update(matrix)
      changed=true
    }
    if(changed){
      bounds.makeEmpty()
      for(const part of parts)bounds.union(part.bounds)
    }
    shifted=false
    return shape
  }
  function shift(dx,dy,dz){
    displacement.set(dx,dy,dz)
    bounds.translate(displacement)
    for(const part of parts){
      part.bounds.translate(displacement)
      for(const point of part.points)point.add(displacement)
    }
    shifted=true
    return shape
  }
  const shape={bounds,parts,sync,shift}
  return sync()
}

// Clip the three world-axis translations against the Minkowski difference
// of two prisms. Each face normal and edge cross product gives a slab.
// A stationary coordinate must already be inside its slab. In particular,
// testing only a vertical line gives the two heights at the shared footprint.
const X=1,Y=2,Z=4,PATH=8
const xAxis=new V(1,0,0),yAxis=new V(0,1,0),zAxis=new V(0,0,1)
const path={delta:new V(),normal:new V(),enter:0,leave:0,limit:0,ray:false,tolerance:0}

// Clip one directed interval, retaining the last plane crossed on entry.
// A ray can pick a tangent edge. Sliding two solids along their shared
// boundary must not generate a second impact or prevent tangential motion.
function interval(lo,hi,n){
  const speed=path.delta.dot(n)
  if(abs(speed)<1e-14)return path.ray?lo<=eps&&hi>=-eps:lo< -eps&&hi>eps
  const enter=(speed>0?lo:hi)/speed
  if(enter>path.enter){
    path.enter=enter
    path.normal.copy(n).multiplyScalar(speed>0?-1:1)
  }
  path.leave=min(path.leave,(speed>0?hi:lo)/speed)
  return path.leave>path.tolerance&&path.enter<=path.limit+path.tolerance&&
    (path.ray?path.enter<=path.leave+eps:path.enter<path.leave-path.tolerance)
}
const range={x0:0,x1:0,y0:0,y1:0,z0:0,z1:0,mask:0}
function clip(a,b,n,margin){
  const {x,y,z}=n
  let lowA=Infinity,highA=-Infinity,lowB=Infinity,highB=-Infinity
  for(let i=0;i<a.points.length;i++){
    const d=n.dot(a.points[i])
    lowA=min(lowA,d);highA=max(highA,d)
  }
  for(let i=0;i<b.points.length;i++){
    const d=n.dot(b.points[i])
    lowB=min(lowB,d);highB=max(highB,d)
  }
  const pad=abs(a.depth.dot(n))+abs(b.depth.dot(n))+margin
  const lo=lowB-highA-pad,hi=highB-lowA+pad
  if(range.mask===PATH)return interval(lo,hi,n)
  const apart=lo>=-eps||hi<=eps
  if(range.mask&X){
    if(abs(x)>1e-12){
      range.x0=max(range.x0,(x>0?lo:hi)/x)
      range.x1=min(range.x1,(x>0?hi:lo)/x)
      if(range.x0>=range.x1-eps)range.mask&=~X
    }else if(apart)range.mask&=~X
  }
  if(range.mask&Y){
    if(abs(y)>1e-12){
      range.y0=max(range.y0,(y>0?lo:hi)/y)
      range.y1=min(range.y1,(y>0?hi:lo)/y)
      if(range.y0>=range.y1-eps)range.mask&=~Y
    }else if(apart)range.mask&=~Y
  }
  if(range.mask&Z){
    if(abs(z)>1e-12){
      range.z0=max(range.z0,(z>0?lo:hi)/z)
      range.z1=min(range.z1,(z>0?hi:lo)/z)
      if(range.z0>=range.z1-eps)range.mask&=~Z
    }else if(apart)range.mask&=~Z
  }
  return range.mask
}

function sweep(a,b,margin,mask){
  const u=a.bounds,v=b.bounds
  range.x0=v.min.x-u.max.x-margin;range.x1=v.max.x-u.min.x+margin
  range.y0=v.min.y-u.max.y-margin;range.y1=v.max.y-u.min.y+margin
  range.z0=v.min.z-u.max.z-margin;range.z1=v.max.z-u.min.z+margin
  if(mask===PATH){
    if(!interval(range.x0,range.x1,xAxis)||!interval(range.y0,range.y1,yAxis)||!interval(range.z0,range.z1,zAxis))return 0
  }else{
    if(range.x0>=-eps||range.x1<=eps)mask&=X
    if(range.y0>=-eps||range.y1<=eps)mask&=Y
    if(range.z0>=-eps||range.z1<=eps)mask&=Z
    if(!mask)return 0
  }
  range.mask=mask
  for(const n of a.faces)if(!clip(a,b,n,margin))return 0
  for(const n of b.faces)if(!clip(a,b,n,margin))return 0
  // Parallel prismatic faces (stacked records, paper) already supply
  // every possible edge-cross direction. Skip the quadratic rim pairs.
  if(abs(a.edges.at(-1).dot(b.faces.at(-1)))>1-1e-14&&
     abs(b.edges.at(-1).dot(a.faces.at(-1)))>1-1e-14&&
     abs(a.faces.at(-1).dot(b.faces.at(-1)))>1-1e-14)return range.mask
  for(const e of a.edges)for(const f of b.edges){
    normal.crossVectors(e,f)
    if(normal.lengthSq()<1e-22)continue
    if(!clip(a,b,normal.normalize(),margin))return 0
  }
  return range.mask
}

const point={points:[new V()],depth:new V()},intervals=[]
export function surfaceHit(shape,ray){
  if(!ray.direction.lengthSq()||!ray.intersectsBox(shape.bounds))return Infinity
  path.ray=true
  path.delta.copy(ray.direction).normalize()
  path.limit=Infinity
  path.tolerance=eps
  point.points[0].copy(ray.origin)
  range.mask=PATH
  let nearest=Infinity,inside=0,count=0
  sections:for(const part of shape.parts){
    if(!ray.intersectsBox(part.bounds))continue
    path.enter=-Infinity;path.leave=Infinity
    for(const n of part.faces)if(!clip(point,part,n,0))continue sections
    if(path.enter<=eps)inside=max(inside,path.leave)
    else{
      nearest=min(nearest,path.enter)
      intervals[count++]=path.enter
      intervals[count++]=path.leave
    }
  }
  if(!inside)return nearest
  // An origin inside a compound solid exits only after its last contiguous
  // section. A seam inside the grip or the book is not an exposed surface.
  let previous
  do{
    previous=inside
    for(let i=0;i<count;i+=2)if(intervals[i]<=inside+eps)inside=max(inside,intervals[i+1])
  }while(previous<inside)
  return inside
}

const firstNormal=new V(),sweptBounds=new Box3()
export function sweepHit(a,b,delta,margin=0){
  const length=delta.length()
  if(length<=eps)return null
  sweptBounds.copy(a.bounds).translate(delta).union(a.bounds).expandByScalar(margin+eps)
  if(!sweptBounds.intersectsBox(b.bounds))return null
  path.ray=false
  path.delta.copy(delta)
  path.tolerance=eps/length
  path.limit=1
  let hit=false
  for(const u of a.parts)for(const v of b.parts){
    path.enter=-Infinity;path.leave=Infinity
    if(!sweep(u,v,margin,PATH))continue
    // An existing overlap has no entry plane on this segment. The contact
    // solver resolves it, even if another section would hit later.
    if(path.enter< -path.tolerance)return null
    if(hit&&path.enter>=path.limit)continue
    path.limit=max(0,min(1,path.enter))
    firstNormal.copy(path.normal)
    hit=true
  }
  return hit?{time:path.limit,normal:firstNormal.clone()}:null
}

function over(a,b,gap){
  return a.max.x+gap>b.min.x&&b.max.x+gap>a.min.x&&a.max.z+gap>b.min.z&&b.max.z+gap>a.min.z
}
export function supportRise(a,b,margin=0){
  if(!over(a.bounds,b.bounds,margin-eps))return -Infinity
  let rise=-Infinity
  for(const u of a.parts)for(const v of b.parts){
    if(v.bounds.max.y-u.bounds.min.y+margin<=rise)continue
    if(sweep(u,v,margin,Y))rise=max(rise,range.y1)
  }
  return rise
}

// Each convex pair blocks a single interval on an axis. Only the interval
// connected to zero determines the nearest exit. Skip the second pass over
// separated components unless the two solids actually touch.
const blocked=[[],[],[]],counts=[0,0,0]
function record(mask){
  if(mask&X){
    blocked[0][counts[0]++]=range.x0
    blocked[0][counts[0]++]=range.x1
  }
  if(mask&Y){
    blocked[1][counts[1]++]=range.y0
    blocked[1][counts[1]++]=range.y1
  }
  if(mask&Z){
    blocked[2][counts[2]++]=range.z0
    blocked[2][counts[2]++]=range.z1
  }
}
function exit(axis,sign){
  const spans=blocked[axis]
  let distance=0,previous
  do{
    previous=distance
    for(let i=0;i<counts[axis];i+=2){
      const near=sign>0?spans[i]:-spans[i+1]
      if(near<distance-eps)distance=max(distance,sign>0?spans[i+1]:-spans[i])
    }
  }while(distance>previous)
  return distance
}
function overlaps(a,b,gap){
  return over(a,b,gap)&&a.max.y+gap>b.min.y&&b.max.y+gap>a.min.y
}
export function contactSpan(a,b,margin=0){
  const gap=margin-eps
  if(!overlaps(a.bounds,b.bounds,gap))return null
  counts.fill(0)
  let collision=false
  for(const u of a.parts)for(const v of b.parts){
    if(!overlaps(u.bounds,v.bounds,gap))continue
    const mask=sweep(u,v,margin,X|Y|Z)
    record(mask)
    if(mask===(X|Y|Z)&&range.x0< -eps&&range.x1>eps&&range.y0< -eps&&range.y1>eps&&range.z0< -eps&&range.z1>eps)collision=true
  }
  if(!collision)return null
  if(a.parts.length>1||b.parts.length>1){
    for(const u of a.parts)for(const v of b.parts){
      if(!overlaps(u.bounds,v.bounds,gap))record(sweep(u,v,margin,X|Y|Z))
    }
  }
  return {up:exit(1,1),down:exit(1,-1),left:exit(0,-1),right:exit(0,1),front:exit(2,1),back:exit(2,-1)}
}

// Dimensions below use the construction frames of the actual parts, in mm.
// Only material surfaces are represented. Shadow planes, decals, the wrist
// strap, text/particle groups and the flexible headphone lead are separate.
function rect(a,b,c,d,k=0){
  return k?[[a+k,b],[c-k,b],[c,b+k],[c,d-k],[c-k,d],[a+k,d],[a,d-k],[a,b+k]]:
    [[a,b],[c,b],[c,d],[a,d]]
}
function circle(x,y,r,count=16){
  // Tangent flats, including all four cardinal planes.
  const radius=r/cos(PI/count)
  return Array.from({length:count},(_,i)=>{
    const t=PI*(2*i+1)/count
    return [x+radius*cos(t),y+radius*sin(t)]
  })
}
const sides=[-1,1]
const mirror=(path,s)=>path.map(([x,y])=>[s*x,y])
export function profiles(id,o,add){
  if(id.startsWith('vinyl')){
    const {diameter,thickness}=assembly.vinyl.disc
    add('x',-500*thickness,500*thickness,circle(0,0,diameter*500,48))
  }else if(id.startsWith('paper')){
    // The visible sheet has no mesh depth. Use the actual printed stack pitch.
    add('z',-.16,.16,rect(-38,-19,38,19))
  }else if(id==='journal')journal(o.name,add)
  else if(id==='bass'||id==='sugi')instrument(id==='sugi',add)
  else if(id==='bassStand'||id==='sugiStand')stand(id.slice(0,-5),o,add)
  else if(id==='finder')camera(o,add)
  else if(id==='pad')controller(o,add)
  else if(id==='headset')headset(o,add)
  else if(id==='jack'){
    const [x,,z]=assembly.headphones.directionsGLB.jackAxis
    const yaw=Math.atan2(-z,x)
    for(const [a,b,r] of [[0,8,3],[8,28,4.8],[28,31,4.48],[31,33,2.72],[33,47.4,1.75]])
      add('x',a,b,circle(0,0,r,12),o,yaw)
  }else{
    const media=assembly.cards.find(c=>c.node==='Carry_'+id.toUpperCase())
    if(!media)throw Error('请为桌面物件 '+id+' 指定碰撞轮廓')
    // The tray heading is already baked into Carry's vertices.
    const yaw=media.angle*PI/180
    if(media.kind==='sd'){
      add('y',-1.05,1.05,[[-12,-16],[9.12,-16],[12,-13.12],[12,16],[-12,16]],o,yaw)
    }else{
      add('y',-3.4,3.62,[[-7.35,-12.67],[7.35,-12.67],[7.35,18.5],[6.03,19.82],[-6.03,19.82],[-7.35,18.5]],o,yaw)
      add('y',-1.83,1.83,rect(-4.85,-13.19,4.85,-12.67),o,yaw)
      add('y',-1.2,1.2,rect(-4.13,-19.82,4.13,-13.19),o,yaw)
    }
  }
}

function journal(name,add){
  if(name==='Archive_drive'){
    add('y',0,22,rect(-46.4,-67.87,46.4,67.87,7.5))
    add('y',22,23.65,rect(-38.5,-59,38.5,59,3.8))
  }else if(name==='Archive_recorder'){
    add('y',0,24.68,rect(-29.6,-52,29.6,78.1,3))
    for(const s of sides)add('y',6,24,mirror([[-1,-49],[15,-77.5],[31.5,-69],[17,-43]],s))
    add('y',24,27.6,rect(-23.8,8,23.8,27.8,4))
    add('y',24,27.13,circle(0,46,16.4))
  }else{
    add('y',.5,15.6,rect(-62,-85,62,85,1.7))
    add('y',0,16,rect(38.5,-85.86,47.5,85.86))
    add('y',4.1,4.5,rect(-38,78,-28,98))
    add('z',-74.3,74.3,circle(-61.2,9.78,9.78))
  }
}

function instrument(sugi,add){
  // Separate the two cutaways, the raised bridge and knobs, the thin taper
  // of the neck and the rear tuners. Dimensions precede the display scale.
  const shell=sugi?5.3:5,face=sugi?6.3:5.84
  add('z',-shell,face,sugi?
    [[-39.7,30],[-36.2,19],[-26,11],[-8,3.7],[12,1.58],[23,3],[34.5,8.8],[38.7,19],[38.6,31],[35,41],[25,60],[-30,60],[-38.9,41]]:
    [[-40.5,27],[-37.8,18],[-29.5,9],[-18,4],[-9,2.4],[14,2.23],[23,4.5],[34.7,11.6],[39.2,23],[39,33],[36,40],[26.9,60],[-29.8,60],[-38.6,45],[-40.5,34]])
  add('z',-shell,face,[[-31.8,56],[27,56],[27,72],[-25.5,78]])
  add('z',-shell,face,[[-25,71],[11,71],[7,90],[-14.6,94.5],[-25.5,82]])
  add('z',-shell,face,sugi?
    [[-26,74],[-12,87],[-22,115],[-26,117],[-30.6,114.6],[-32,106],[-31,97]]:
    [[-25.3,75],[-13,90],[-20,119],[-24.5,119],[-30,113],[-32,101],[-30,91]])
  add('z',-shell,face,sugi?[[12,70],[25,59],[33,80],[32,85],[28,85]]:[[13,70],[26,58],[31.6,77],[31,83],[27,85]])
  add('z',-1.8,1.8,rect(-1.8,0,1.8,4))
  add('z',-1.9,1.9,rect(-28,113,-20.5,sugi?119:120.6))
  add('z',-5.48,-4.5,rect(-9,65,9,73))
  add('z',-5.68,shell,rect(sugi?-21:12,sugi?49:9,sugi?18:26,sugi?68:26,2))
  add('z',5,sugi?9.8:9.24,rect(-12.5,8.5,12.5,58.5,1))
  add('z',4,sugi?9.5:9.3,sugi?[[15,7],[31,10],[35,28],[26,46],[15,46]]:[[17,12],[30,12],[35,30],[28,48],[17,48]])
  add('z',5.3,sugi?9.75:9.2,rect(-9,55,9,70))
  add('z',-.3,sugi?9.6:9,rect(-9,63,9,103))
  const nut=sugi?224:219
  add('z',1.35,sugi?9.3:8.8,[[-8.4,99],[8.4,99],[5.65,nut],[-5.65,nut]])
  add('z',sugi?-3.4:-.1,sugi?6.3:7.7,[[-6,nut-4],[6,nut-4],[13.9,nut+7],[10,256],[4,262.4],[-5,262.4],[-10,255],[-14,nut+7]])
  add('z',sugi?-5.45:-3.36,sugi?8.3:7.6,rect(-10,nut+6,10,253.4,2))
  for(const s of sides)add('z',sugi?-5.46:-3.4,4,mirror([[8,nut+5],[18.5,nut+5],[18.5,nut+14],[15.8,253.4],[8,253.4]],s))
}

function stand(id,o,add){
  const hinge=o.getObjectByName(id+'_Fold')??o
  const feet=o.getObjectByName(id+'_Feet')?.geometry
  if(feet&&!feet.boundingBox)feet.computeBoundingBox()
  const edge=feet?feet.boundingBox.max.z*1000:26.44,nose=edge<30?26.5:34.1
  for(const s of sides){
    add('z',-edge,edge,circle(s*31.3,3.61,3.69,12))
    add('z',-15.8,-10.4,mirror([[29,3],[33.7,4.5],[5.9,91],[1.2,89.5]],s),hinge)
    const arm=(path)=>add('x',s*26-2.1,s*26+2.1,path,hinge)
    arm([[13.5,0],[14,-4],[30,-14],[32.1,-13],[32.1,-2],[17.7,2]])
    arm([[13.5,-2],[17.7,-2],[22,nose],[15.7,nose],[13.5,21]])
    arm(rect(15.7,nose-2.2,24.4,nose+2.1))
  }
  add('z',-17.4,-9.5,rect(-15,54.5,15,59.3),hinge)
  add('z',-17.3,-6,rect(-9.1,84,9.1,94.1,1),hinge)
}

function camera(o,add){
  add('y',0,72.1,rect(-66.8,-23.7,66.8,17.8,3))
  add('y',61,72.7,rect(-57,3,-31,38,5))
  add('y',61.5,69.2,rect(-28,15,-10,21.2))
  add('y',0,69.7,rect(-66.8,9,-27.6,44.9,6))
  add('y',1,69.7,rect(-63.5,-27.9,-9,-21,2))
  add('y',3.5,58,rect(57,-26.1,64,-21))
  add('z',-29.2,-25,circle(-29.54,51.1,5.2))
  add('z',17.5,20.4,circle(-14.3,18.74,6.1))
  add('z',42.5,46.6,rect(43,46.2,48.2,51.1))
  add('z',-37.5,23.5,rect(-10.6,61.5,36.4,94.3,2))
  add('y',90,96.25,rect(0,-13,26,11))
  add('y',70,82.7,circle(-22,0,13.8))
  add('y',70,76.8,rect(-64.6,-20.3,-30,1,4.8))
  add('z',16,50.4,circle(12.8,40.9,32.5,20))
  add('z',50.2,94.5,circle(12.8,40.9,35.6,24))
  // The focusing barrel translates. The fold-out display also swivels
  // in a second frame, including when the camera is back on the table.
  const barrel=o.getObjectByName('A7_Barrel'),screen=o.getObjectByName('A7_ScreenTilt')
  if(barrel){
    add('z',34,72.5,circle(0,0,35.65,24),barrel)
    add('z',71.2,77.78,circle(0,0,40.72,32),barrel)
  }
  if(screen)add('z',-2.67,2.67,rect(-1.1,-26.36,79.82,26.36,1.3),screen)
}

function controller(o,add){
  add('y',-16.32,11.75,[[-75.9,17],[-65,-39],[-58,-44],[58,-44],[65,-39],[75.9,17],[75.9,23],[-75.9,23]])
  add('y',-20.3,10.9,rect(-34,-51.5,34,-34,3))
  for(const s of sides){
    add('y',-23.4,11.2,mirror([[23,-53.1],[48,-53.1],[61,-49.5],[63.5,-41],[54,-31],[34,-31]],s))
    add('y',-15.8,11.5,mirror([[37,21],[72,-3],[77,35],[75.8,45],[67,53.2],[58,53],[51,48]],s))
    add('y',-22.9,4,mirror([[42,23],[76,20.5],[76.5,40],[70.6,51.9],[57.6,53.8],[51.6,46]],s))
    const stick=o.getObjectByName(s<0?'Pad_LeftStick':'Pad_RightStick')
    if(stick){
      add('y',-1,4,circle(0,0,12),stick)
      add('y',3,15.2,circle(0,0,10),stick)
    }
    add('y',11.5,13.65,s<0?circle(-42,-21,14.2):circle(20,0,14.2))
  }
  for(const [x,z] of [[52.2,-21],[40.3,-10.35],[40.3,-31.67],[28.3,-21]])add('y',11,15.4,circle(x,z,6.3,12))
  add('y',11,15,rect(-35.9,-12.6,-11,12.6,4))
  add('y',11,14.2,rect(-23.2,-36.3,23.2,-16.4,1))
}

function headset(o,add){
  // HP_Headset is a single swinging assembly. Its 8° yaw is baked into
  // the vertices. Leave the opening under the arch and between cups free.
  const yaw=-8*PI/180
  add('x',-17.5,17.5,[[-3,-21],[18.5,-21],[20.2,-7],[20.2,7],[18.5,21],[-3,21]],o,yaw)
  for(const s of sides){
    const arch=path=>add('x',-17.5,17.5,path.map(([y,z])=>[y,s*z]),o,yaw)
    arch([[-2,17],[19,17],[12.5,40],[6,51],[-22,51]])
    arch([[-11,44],[9,44],[-2,62],[-22,79],[-40,75],[-27.1,56]])
    arch([[-25,69],[-9,69],[-31,86],[-53,91.15],[-84,91.15],[-84,81]])
    add('z',s*82-6.5,s*82+6.5,rect(-35.3,-103.4,35.3,-82,7),o,yaw)
    for(const d of sides)add('z',s*73-11.2,s*73+11.2,mirror([[26.4,-95],[38.3,-92.2],[53,-118],[58,-147],[44,-147]],d),o,yaw)
    add('z',s*69.5-16.85,s*69.5+16.85,circle(0,-141,45.6,24),o,yaw)
    add('z',s*44-13.3,s*44+13.3,circle(0,-141,49.06,24),o,yaw)
  }
  add('y',-222.1,-185,circle(0,69.5,6.25,12),o,yaw)
}
