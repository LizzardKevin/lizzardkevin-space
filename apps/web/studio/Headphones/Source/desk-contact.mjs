import {Box3,Matrix4,Quaternion,Vector3 as V,MathUtils} from 'three'

// Rounded local solids fitted to the controller sections in Loose/gamepad
// and the millimetre profiles in Camera/body, controls and optic. Independent
// frames follow the actual sticks, focusing barrel and folding display.
const box=(x,y,z,w,h,d,r,tilt=0,turn=0)=>({
  x,y,z,a:w/2-r,b:h/2-r,c:d/2-r,r,
  co:Math.cos(tilt),si:Math.sin(tilt),u:Math.cos(turn),v:Math.sin(turn)
})
const cylinder=(x,y,z,r,h,vertical=false)=>({x,y,z,r,h:h/2,vertical})
const controller=[
  box(0,-2,-10.5,130,28.6,66.6,10),
  box(0,-5.6,-42.1,72,31.8,18.6,5.6),
  box(0,13,0,68,5,24,2),
  box(0,12,-32,45.2,4.6,8.1,2)
]
for(const s of [-1,1]){
  controller.push(
    box(42*s,-5,-42,42,32.4,22,8),
    box(41*s,4,-47.1,40,14.3,12.2,3.2),
    box(43*s,-10.3,-46,36,23,13.6,4.4),
    box(43*s,-15,-39,31,15.3,23,6),
    box(42*s,-16,-35,28,14.4,16,5),
    box(62*s,-5.3,23.5,29,30.2,36,10,.32,s*.13),
    box(53.6*s,-2,-2,36.8,28.9,66,12,0,s*.165),
    box(45*s,-2.6,15.2,25.2,28.4,17.8,5,0,s*.22),
    box(57.9*s,-6.25,27,35.1,30.3,54.5,12.5,.30,s*.31)
  )
}
for(const [x,z] of [[52.2,-21],[40.3,-10.35],[40.3,-31.67],[28.3,-21]])
  controller.push(cylinder(x,13.3,z,5.7,4.1,true))

const camera=[
  box(0,35.6,-2.8,133.6,72.1,40.4,2.6),
  box(45,66,.1,42.5,12.4,35.8,2.1),
  box(-47,34,13,38,68,60.5,7.3),
  box(-47,9,22,36,18,43,3),
  box(-48,60,28,33,17,31.2,5),
  box(-46,64,20,39.6,13,18.3,4),
  box(13,77,-1.3,46,29,47.4,5.2),
  box(-39,34,-22,48,69,10,4),
  box(-34,64,-23.5,49,11,7.6,2.8),
  box(52,64,-21.6,23,11,6.6,2.5),
  box(60,31,-21.5,12,55,11,2.4),
  cylinder(-14.3,18.74,17.9,5.8,5.6),
  box(-19.8,66,17.2,10.7,5.4,1.3,.48),
  cylinder(-29.54,51.1,-26.1,6.1,6.4),
  cylinder(-34.2,24,-25.4,11,5.1),
  box(13,80,-25,46,28,24,6),
  box(13,92,-1,26,8,24,3),
  cylinder(12.8,40.9,33,32.7,40),
  cylinder(-43.18,69.5,27.34,8.65,7.2,true),
  cylinder(-51.13,71,9.72,5.2,5,true),
  cylinder(-37.56,71,9.64,4.1,5,true),
  cylinder(-38.2,72,-12.2,8.1,7.6,true),
  cylinder(-55.6,73,-8.5,9.1,7.7,true),
  cylinder(-22,76,.23,11.8,14.3,true)
]
const lens=[cylinder(0,0,30,35.9,95.8),cylinder(0,0,74.2,41,7.4)]
const display=[box(39.44,0,0,79.2,53.2,6.1,.9)]
const stick=[cylinder(0,6,0,10.6,13,true),cylinder(0,12,0,9.9,6.6,true)]

// Closest signed distance and outward gradient of a rounded box or a
// capped cylinder. All temporary values remain in the object's local frame.
function field(p,shapes,n,limit){
  let best=limit
  for(const s of shapes){
    const x=p.x-s.x,y=p.y-s.y,z=p.z-s.z
    if(s.h!==undefined){
      const t=s.vertical?y:z,b=s.vertical?z:y
      const dr=Math.sqrt(x*x+b*b)-s.r,dt=Math.abs(t)-s.h
      const out=Math.max(dr,dt)
      if(out>=best)continue
      const value=dr>0&&dt>0?Math.sqrt(dr*dr+dt*dt):out
      if(value>=best)continue
      best=value
      const across=(dr>0&&dt>0?dr/value:dr>dt?1:0)/(dr+s.r||1)
      const along=(t<0?-1:1)*(dr>0&&dt>0?dt/value:dr>dt?0:1)
      if(s.vertical)n.set(x*across,along,b*across)
      else n.set(x*across,b*across,along)
      continue
    }
    const X=x*s.u-z*s.v,H=x*s.v+z*s.u
    const Y=y*s.co+H*s.si,Z=H*s.co-y*s.si
    const dx=Math.abs(X)-s.a,dy=Math.abs(Y)-s.b,dz=Math.abs(Z)-s.c
    const m=Math.max(dx,dy,dz)
    if(m-s.r>=best)continue
    let nx=Math.max(0,dx),ny=Math.max(0,dy),nz=Math.max(0,dz)
    const l=m>0?Math.sqrt(nx*nx+ny*ny+nz*nz):m
    if(l-s.r>=best)continue
    best=l-s.r
    if(m<=0){
      if(dx===m)nx=1
      else if(dy===m)ny=1
      else nz=1
    }else{nx/=l;ny/=l;nz/=l}
    if(X<0)nx=-nx
    if(Y<0)ny=-ny
    if(Z<0)nz=-nz
    const back=ny*s.si+nz*s.co
    n.set(nx*s.u+back*s.v,ny*s.co-nz*s.si,back*s.u-nx*s.v)
  }
  return best
}

function body(node,owner,shapes,scale,extent){
  const matrix=new Matrix4(),end=new V(),next=new Quaternion(),size=new V()
  const from=new V(),rotation=new Quaternion(),center=new V(),q=new Quaternion(),inverse=new Quaternion()
  const p=new V(),normal=new V()
  let active=false,ratio=1,previous=1,originRatio=1,r=0,travel=0
  function sample(space){
    if(!owner.cableActive||!node.visible){
      const removed=active
      active=false
      travel=0
      return removed
    }
    node.updateWorldMatrix(true,false)
    matrix.multiplyMatrices(space,node.matrixWorld).decompose(end,next,size)
    ratio=size.x*scale
    if(!active){center.copy(end);q.copy(next);previous=ratio}
    originRatio=previous
    from.copy(center)
    rotation.copy(q)
    travel=from.distanceTo(end)+extent*(Math.abs(previous-ratio)+ratio*rotation.angleTo(next))
    const moved=!active||travel>1e-7
    active=true
    r=extent*Math.max(previous,ratio)
    return moved
  }
  function pose(u){
    if(!active)return
    center.lerpVectors(from,end,u)
    q.slerpQuaternions(rotation,next,u)
    inverse.copy(q).invert()
    previous=MathUtils.lerp(originRatio,ratio,u)
    r=extent*previous
  }
  function near(point,radius){
    return active&&point.distanceToSquared(center)<(radius+r)**2
  }
  function penetration(point,radius,out){
    if(!near(point,radius))return 0
    p.subVectors(point,center).applyQuaternion(inverse).multiplyScalar(1/previous)
    const bound=radius/previous
    const gap=field(p,shapes,normal,bound)
    if(gap>=bound)return 0
    out.copy(normal).applyQuaternion(q)
    return radius-gap*previous
  }
  // At rest the underside can sit on the cord. Test the loaded footprint
  // in the same frame as the contact solve, without lifting the base twice.
  const foot=new V(),qTemp=new Quaternion()
  function support(space,points,floor,radius){
    node.updateWorldMatrix(true,false)
    matrix.multiplyMatrices(space,node.matrixWorld).decompose(end,next,size)
    const factor=size.x*scale
    end.y-=owner.root.position.y-owner.home.y
    const matrixQ=qTemp.copy(next)
    next.invert()
    let lift=0
    for(const point of points){
      if(point.y>floor+radius*3||point.distanceToSquared(end)>(extent*factor+.008)**2)continue
      foot.copy(point).setY(floor+radius).sub(end).applyQuaternion(next).multiplyScalar(1/factor)
      const depth=radius-field(foot,shapes,normal,radius/factor)*factor
      if(depth<=0)continue
      normal.applyQuaternion(matrixQ)
      if(normal.y<-.62)lift=Math.max(lift,depth/-normal.y+.0008)
    }
    return Math.min(.005,lift)
  }
  return {owner,sample,pose,near,penetration,support,get active(){return active},get travel(){return travel}}
}

export function deskContact(root,pad,finder,floor,radius){
  // Controller meshes use a millimetre-scaled parent; camera vertices
  // are already in metres. The broad-phase radii below are in mm.
  const padBody=body(pad.root,pad,controller,1,102)
  const cameraBody=body(finder.root,finder,camera,.001,113)
  const barrel=body(finder.nodes.Barrel,finder,lens,.001,90)
  const bodies=[
    padBody,
    body(pad.root.getObjectByName('Pad_LeftStick'),pad,stick,1,21),
    body(pad.root.getObjectByName('Pad_RightStick'),pad,stick,1,21),
    cameraBody,barrel,
    body(finder.nodes.ScreenTilt,finder,display,.001,85)
  ]
  const monitor=new Box3()
  function bearing(port){
    if(!port||finder.held||finder.falling||finder.home.x>=port.x)return 0
    finder.nodes.ScreenTilt.updateWorldMatrix(true,false)
    monitor.setFromObject(finder.nodes.ScreenTilt).applyMatrix4(space).expandByScalar(.0054)
    const {min,max}=monitor
    if(port.y<min.y||port.y>max.y||min.z>port.z+.044||max.z<port.z)return 0
    return MathUtils.clamp(max.x+finder.home.x-finder.root.position.x-port.x,0,.008)
  }
  function seat(owner,body,lens,points,port){
    if(!owner.cableActive||owner.root.position.y>owner.home.y+.014)return
    const h=body.support(space,points,floor,radius)
    const height=lens?Math.max(h,lens.support(space,points,floor,radius)):h
    owner.cableSupport(height,lens?bearing(port):0)
  }
  const space=new Matrix4(),n=new V(),dir=new V(),contact=new V(),probe=new V(),search=new V()
  let peak=0,sweep=0
  function sample(points,tip,resting,port){
    root.updateWorldMatrix(true,false)
    space.copy(root.matrixWorld).invert()
    seat(pad,padBody,null,points)
    seat(finder,cameraBody,barrel,points,port)
    let motion=false
    sweep=0
    for(const b of bodies){
      if(!b.sample(space))continue
      if(!b.active){if(!resting)motion=true;continue}
      if(b.near(tip,.052+b.travel)||points.some(p=>b.near(p,.008+b.travel))){
        // A responsive layout or a distant prop can move through the broad
        // phase without touching anything. Preserve the authored slack.
        if(resting){
          const count=Math.min(16,Math.max(1,Math.ceil(b.travel/.005)))
          let touching=false
          for(let i=0;i<=count&&!touching;i++){
            b.pose(i/count)
            touching=points.some(p=>b.penetration(p,.0028,n)>0)
            for(let j=0;j<=8&&!touching;j++){
              probe.lerpVectors(tip,points.at(-1),j/8)
              touching=b.penetration(probe,.005,n)>0
            }
          }
          if(!touching)continue
        }
        motion=true
        sweep=Math.max(sweep,b.travel)
      }
    }
    return motion
  }
  function pose(t){for(const b of bodies)b.pose(t)}
  function project(point,radius,margin,delta){
    let depth=0
    for(const b of bodies){
      const d=b.penetration(point,radius+margin,n)
      if(d>depth){depth=d;delta.copy(n)}
    }
    if(!depth)return 0
    // Do not squeeze a strand through the desk when a body settles on it.
    // Keep a tangential component and let the links route around the rim.
    if(delta.y<0&&point.y+(depth+.00001)*delta.y<floor+radius){
      const drop=Math.max(0,point.y-floor-radius)
      const required=depth+drop*delta.y
      delta.y=0
      const horiz=delta.lengthSq()
      if(horiz>.03){
        delta.multiplyScalar(Math.min(.006/Math.sqrt(horiz),(required+.00001)/horiz))
        delta.y=-drop
        return depth
      }else{
        let best=Infinity
        for(const axis of ['z','x'])for(const sign of [-1,1]){
          search.copy(point);search[axis]+=sign*.004
          let residual=0
          for(const b of bodies)residual=Math.max(residual,b.penetration(search,radius+margin,n))
          if(residual<best){best=residual;delta.setScalar(0);delta[axis]=sign}
        }
      }
    }
    delta.multiplyScalar(depth+.00001)
    return depth
  }
  // A chord can graze the rim even with both ends clear. Split its
  // correction across the two particles, preserving the rigid end pins.
  const midpoint=new V()
  function chords(points,radius,margin,locked){
    for(let i=locked;i<=points.length-locked;i++){
      midpoint.lerpVectors(points[i-1],points[i],.5)
      if(!project(midpoint,radius,margin,dir))continue
      if(i===locked||i===points.length-locked)dir.multiplyScalar(2)
      if(i>locked)points[i-1].add(dir)
      if(i<points.length-locked)points[i].add(dir)
    }
  }
  function links(x,prev,radius,record,edges){
    if(edges)chords(x,radius,.00048,2)
    for(let i=2;i<x.length-2;i++){
      const depth=project(x[i],radius,.00075,dir)
      if(!depth)continue
      x[i].add(dir)
      if(record){
        peak=Math.max(peak,depth)
        prev[i].addScaledVector(dir,.88)
      }
    }
  }
  // Interpolate the prop pose too: the thin hinge and the lip of the
  // lens can travel more than a cord diameter between rendered frames.
  function advance(t,steps,x,prev,radius,tip,axis,movable){
    const parts=Math.min(16,Math.ceil(sweep/(steps*.004)))
    for(let j=1;j<parts;j++){
      pose(t-(1-j/parts)/steps)
      links(x,prev,radius,true)
      if(movable)plug(tip,axis)
    }
    pose(t)
  }
  function surface(points,radius){
    for(let pass=0;pass<3;pass++){
      if(pass)chords(points,radius,.0003,1)
      for(let i=1;i<points.length-1;i++){
        if(project(points[i],radius,.0003,dir))points[i].add(dir)
      }
    }
  }
  // A snap initiated on the far side of a prop must clear it before
  // closing on the socket. No added arc for a clear line of approach.
  function guideHeight(from,to){
    const count=Math.ceil(from.distanceTo(to)/.009)
    if(count<7)return 0
    let height=0
    for(let i=0;i<count;i++){
      probe.lerpVectors(from,to,i/count)
      // Include the boot and strain relief behind the aligned pin.
      for(let j=0;j<4;j++,probe.z+=.019){
        for(const b of bodies)if(b.penetration(probe,.012,n)){
          const top=b.owner===pad?pad.root.position.y+.042:finder.root.position.y+.108
          height=Math.max(height,top)
        }
      }
    }
    return height
  }
  const prior=new V()
  function plug(tip,axis,velocity){
    let hit=0
    for(let pass=0;pass<8;pass++){
      let d=0
      for(let j=0;j<=12;j++){
        const offset=.005*j
        probe.copy(tip).addScaledVector(axis,-offset)
        const radius=j<3 ? .002 : j<9 ? .00495 : j===9 ? .00315 : .002
        const depth=project(probe,radius,.0005,dir)
        if(depth>d){d=depth;contact.copy(dir)}
      }
      if(!d)break
      hit=Math.max(hit,d)
      // A rigid shaft can touch both the grip and the barrel. Deflect
      // along the tangent shared by the two opposing faces instead of
      // oscillating between them inside a gap narrower than the shaft.
      if(pass&&contact.dot(prior)<-.65*contact.length()){
        const normalComponent=contact.dot(prior)
        const total=contact.lengthSq()
        contact.addScaledVector(prior,-normalComponent)
        const length=contact.lengthSq()
        if(length>total*.04)contact.multiplyScalar(Math.min(total/length,.011/Math.sqrt(length)))
        else contact.set(0,0,.005)
      }
      tip.add(contact)
      prior.copy(contact).normalize()
      if(velocity){
        contact.normalize()
        const v=velocity.dot(contact)
        if(v<0)velocity.addScaledVector(contact,-1.28*v)
      }
    }
    peak=Math.max(peak,hit)
    return hit
  }
  return {sample,pose,advance,links,surface,plug,guideHeight,takeImpact(){const d=peak;peak=0;return d}}
}
