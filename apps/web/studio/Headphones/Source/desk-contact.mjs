import {Box3,Matrix4,Quaternion,Vector3 as V,MathUtils} from 'three'
import {propProfile,headsetProfile} from './lead-profiles.mjs'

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
    if(s.field){best=s.field(p,n,best);continue}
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

function body(node,owner,shapes,scale=.001,extent=Math.max(...shapes.map(s=>s.extent))){
  const matrix=new Matrix4(),end=new V(),next=new Quaternion(),size=new V()
  const from=new V(),rotation=new Quaternion(),center=new V(),q=new Quaternion(),inverse=new Quaternion()
  const p=new V(),normal=new V()
  const sheets=shapes.filter(s=>s.half<=4),distances=[]
  let active=false,ratio=1,previous=1,originRatio=1,r=0,travel=0,pressed=false,bearing=false
  function sample(space){
    pressed=bearing
    bearing=false
    if((owner&&!owner.cableActive)||!node.visible){
      const removed=active
      active=false
      travel=0
      return removed
    }
    node.updateWorldMatrix(true,false)
    matrix.multiplyMatrices(space,node.matrixWorld).decompose(end,next,size)
    ratio=Math.abs(size.x)*scale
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
    if(!near(point,radius)||previous<1e-10)return 0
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
    if(owner)end.y-=owner.root.position.y-owner.home.y
    if(factor<1e-10||end.y>floor+extent*factor+.008)return 0
    const matrixQ=qTemp.copy(next)
    next.invert()
    let lift=0
    for(const point of points){
      if(point.y>floor+radius*3||point.distanceToSquared(end)>(extent*factor+.008)**2)continue
      if(!owner){
        // Probe UP from beneath the desk. At its nominal landing height
        // a sheet can already be thinner than the radius of the wire.
        // A strand riding over the top must not start a feedback loop.
        if(point.y>floor+radius+.00025)continue
        foot.copy(point).setY(floor-.0007).sub(end).applyQuaternion(next).multiplyScalar(1/factor)
        const gap=field(foot,shapes,normal,.006/factor)*factor
        if(gap>=.006)continue
        normal.applyQuaternion(matrixQ)
        if(normal.y<-.58)lift=Math.max(lift,2*radius+.00155+gap/normal.y)
        continue
      }
      foot.copy(point).setY(floor+radius).sub(end).applyQuaternion(next).multiplyScalar(1/factor)
      const depth=radius-field(foot,shapes,normal,radius/factor)*factor
      if(depth<=0)continue
      normal.applyQuaternion(matrixQ)
      if(normal.y<-.62)lift=Math.max(lift,depth/-normal.y+.0008)
    }
    bearing=lift>0
    return Math.min(.005,lift)
  }
  // An entire run inside one thin footprint has to be on the same side.
  // Checking only individual clear rings can leave the chord between two
  // of them piercing a record, especially where the cord crosses itself.
  function route(points,prev,locked,floor,radius){
    if(!active||previous<1e-10)return
    for(const sheet of sheets){
      const axis=normal.copy(sheet.normal).applyQuaternion(q)
      const clearance=sheet.half*previous+radius+.00032
      let first=0,balance=0,sides=0
      for(let i=0;i<=points.length;i++){
        if(i<points.length&&near(points[i],radius)){
          p.subVectors(points[i],center).applyQuaternion(inverse).multiplyScalar(1/previous)
          const d=sheet.face(p)*previous
          if(Number.isFinite(d)){
            distances[i]=d
            balance+=d>=0?1:-1
            sides|=d>=0?1:2
            continue
          }
        }
        if(sides===3){
          let side=balance>=0?1:-1
          if(first<locked)side=Math.sign(distances[first])||1
          else if(i>points.length-locked)side=Math.sign(distances[i-1])||1
          else if(Math.abs(axis.y)>.9){
            const above=Math.sign(axis.y)
            const under=points[first].y-(distances[first]+above*clearance)*axis.y
            if(under<floor+radius)side=above
            else if(pressed)side=-above
          }
          for(let j=Math.max(first,locked);j<Math.min(i,points.length-locked);j++){
            if(side*distances[j]>=clearance)continue
            points[j].addScaledVector(axis,side*clearance-distances[j])
            if(prev)prev[j].addScaledVector(axis,p.subVectors(points[j],prev[j]).dot(axis))
          }
        }
        first=i+1;balance=0;sides=0
      }
    }
  }
  function overlaps(bounds){return active&&bounds.distanceToPoint(center)<=r+travel}
  function top(){
    const up=p.set(0,1,0).applyQuaternion(inverse)
    let height=-Infinity
    for(const shape of shapes)height=Math.max(height,shape.top(up))
    return center.y+height*previous
  }
  return {owner,sample,pose,near,penetration,support,overlaps,top,route,
    get active(){return active},get travel(){return travel}}
}

function suspension(pivot,start,node){
  const shell=headsetProfile(pivot,start),nearby=[]
  const shapes=propProfile('headset',node).get(node)
  const middle=pivot.clone().add(new V(0,-.10,0))
  const center=new V(),local=new V(),rotation=new Quaternion(),inverse=new Quaternion()
  const arm=new V(),normal=new V(),gradient=new V(),force=new V()
  const bounds=new Box3()
  function update(position,q){
    center.copy(position)
    rotation.copy(q)
    inverse.copy(q).invert()
    bounds.makeEmpty()
    for(const p of shell){
      p.center.copy(p.offset).applyQuaternion(q).add(position)
      bounds.expandByPoint(p.center)
    }
    bounds.expandByScalar(.016)
  }
  function include(b){
    if(!b.near(middle,.17+b.travel))return false
    nearby.push(b)
    return true
  }
  function touches(b){return shell.some(p=>b.penetration(p.center,p.radius,normal)>0)}
  // Only angular impulses are possible at the saddle. Project onto the
  // tangent of the struck cup's orbit and leave the stops to the hinge.
  function deflect(position,q,theta,omega){
    update(position,q)
    let depth=0
    for(const b of nearby)for(const p of shell){
      const d=b.penetration(p.center,p.radius,normal)
      if(d<=depth)continue
      gradient.crossVectors(arm.subVectors(p.center,position),normal)
      if(gradient.lengthSq()<.0004)continue
      depth=d
      force.copy(gradient)
    }
    if(!depth)return false
    const length=force.length()
    force.divideScalar(length)
    theta.addScaledVector(force,Math.min(.018,(depth+.00002)/length))
    omega.addScaledVector(force,-1.08*Math.min(0,omega.dot(force)))
    return true
  }
  function penetration(point,radius,out){
    if(point.y+radius<bounds.min.y||bounds.distanceToPoint(point)>radius)return 0
    local.subVectors(point,center).applyQuaternion(inverse).multiplyScalar(1000)
    const gap=field(local,shapes,normal,radius*1000)
    if(gap>=radius*1000)return 0
    out.copy(normal).applyQuaternion(rotation)
    return radius-gap*.001
  }
  return {update,include,touches,deflect,penetration,reset(){nearby.length=0}}
}

export function deskContact(root,pad,finder,floor,radius,extras,head){
  const phones=head&&suspension(head.pivot,head.start,head.node)
  if(phones)phones.update(head.pivot,head.quaternion)
  // Controller meshes use a millimetre-scaled parent; camera vertices
  // are already in metres. The broad-phase radii below are in mm.
  const padBody=body(pad.root,pad,controller,1,102)
  const cameraBody=body(finder.root,finder,camera,.001,113)
  const barrel=body(finder.nodes.Barrel,finder,lens,.001,90)
  const fixed=[
    padBody,
    body(pad.root.getObjectByName('Pad_LeftStick'),pad,stick,1,21),
    body(pad.root.getObjectByName('Pad_RightStick'),pad,stick,1,21),
    cameraBody,barrel,
    body(finder.nodes.ScreenTilt,finder,display,.001,85)
  ]
  const bodies=fixed.slice(),props=new Map()
  let frame=0
  function prop(object,id){
    let entry=props.get(object)
    if(entry)return entry
    id??=extras?.().find(item=>item.object===object)?.id
    if(!id)return
    const parts=[]
    for(const [node,shapes] of propProfile(id,object))parts.push(body(node,null,shapes))
    props.set(object,entry={parts,frame})
    return entry
  }
  function support(object,points){
    if(!object.visible)return 0
    root.updateWorldMatrix(true,false)
    space.copy(root.matrixWorld).invert()
    let height=0
    for(const b of prop(object)?.parts??[])height=Math.max(height,b.support(space,points,floor,radius))
    return height
  }
  function refresh(points,tip){
    if(!extras)return false
    frame++
    let wake=false
    bodies.length=fixed.length
    for(const {object,id} of extras()){
      if(!object?.visible||object===pad.root||object===finder.root)continue
      const entry=prop(object,id)
      entry.frame=frame
      bodies.push(...entry.parts)
    }
    // Removing an item from the desk must also wake a cord/plug resting
    // on it. Discard its pose so a subsequent pickup starts a new sweep.
    for(const [node,entry] of props){
      if(entry.frame===frame)continue
      for(const b of entry.parts)if(b.near(tip,.06)||points.some(p=>b.near(p,.008)))wake=true
      props.delete(node)
    }
    return wake
  }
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
  const nearby=[],bounds=new Box3()
  let peak=0,sweep=0,prepared=false
  // Set the two legacy rest heights before the rigid solver adds any
  // support from other objects. The strand then sees their final pose.
  function prepare(points,port){
    root.updateWorldMatrix(true,false)
    space.copy(root.matrixWorld).invert()
    seat(pad,padBody,null,points)
    seat(finder,cameraBody,barrel,points,port)
    prepared=true
  }
  function sample(points,tip,resting,port,reach=0){
    if(!prepared)prepare(points,port)
    prepared=false
    let motion=refresh(points,tip)&&!resting
    sweep=0
    bounds.setFromPoints(points).expandByPoint(tip).expandByScalar(.088+reach)
    nearby.length=0
    phones?.reset()
    for(const b of bodies){
      const moved=b.sample(space)
      if(b.overlaps(bounds))nearby.push(b)
      const ear=b.active&&phones?.include(b)
      if(!moved)continue
      if(!b.active){if(!resting)motion=true;continue}
      if(ear||b.near(tip,.066+b.travel)||points.some(p=>b.near(p,.008+b.travel))){
        // A responsive layout or a distant prop can move through the broad
        // phase without touching anything. Preserve the authored slack.
        if(resting){
          const count=Math.min(64,Math.max(1,Math.ceil(b.travel/.003)))
          let touching=false
          for(let i=0;i<=count&&!touching;i++){
            b.pose(i/count)
            touching=ear&&phones.touches(b)||points.some(p=>b.penetration(p,.0028,n)>0)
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
    let depth=phones?.penetration(point,radius+margin,delta)??0,blocker
    for(const b of nearby){
      const d=b.penetration(point,radius+margin,n)
      if(d>depth){depth=d;blocker=b;delta.copy(n)}
    }
    if(!depth)return 0
    // Do not squeeze a strand through the desk when a body settles on it.
    // Keep a tangential component and let the links route around the rim.
    if(delta.y<0&&point.y+(depth+.00001)*delta.y<floor+radius){
      const drop=Math.max(0,point.y-floor-radius)
      // The leading edge of a low object can slip under a strand on the
      // desk. Clear that edge vertically instead of shooting sideways to
      // a distant edge of a flat underside.
      if(blocker&&!blocker.owner){
        search.copy(point)
        for(let i=0;i<6;i++){
          const d=blocker.penetration(search,radius+margin,n)
          if(!d){delta.subVectors(search,point);return depth}
          search.y+=d+.00001
          if(search.y-point.y>.012)break
        }
      }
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
          for(const b of nearby)residual=Math.max(residual,b.penetration(search,radius+margin,n))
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
  const knot=new V(),stride=new V()
  function sweepKnot(point,old,radius){
    stride.subVectors(point,old)
    if(stride.lengthSq()<.0024**2)return
    const steps=Math.min(8,Math.ceil(stride.length()/.0024))
    stride.divideScalar(steps)
    knot.copy(old)
    let hit=false
    for(let i=0;i<steps;i++){
      knot.add(stride)
      const depth=project(knot,radius,.00075,dir)
      if(!depth)continue
      hit=true
      peak=Math.max(peak,depth)
      knot.add(dir)
      // Keep tangential travel; remove only speed into the face.
      const normal=stride.dot(dir)
      if(normal<0)stride.addScaledVector(dir,-normal/dir.lengthSq())
    }
    if(hit){
      point.copy(knot)
      old.copy(knot).addScaledVector(stride,-steps)
    }
  }
  function links(x,prev,radius,record,edges,integrating=record){
    if(edges){
      for(const b of nearby)b.route(x,prev,2,floor,radius)
      chords(x,radius,.00048,2)
    }
    for(let i=2;i<x.length-2;i++){
      if(integrating)sweepKnot(x[i],prev[i],radius)
      const depth=project(x[i],radius,.00075,dir)
      if(!depth)continue
      x[i].add(dir)
      if(record){
        peak=Math.max(peak,depth)
        prev[i].addScaledVector(dir,.88)
        if(!integrating){
          // A dragged prop can cross several diameters in one frame. Its
          // intermediate projections must not accumulate launch velocity.
          const speed=stride.subVectors(x[i],prev[i]).dot(dir.normalize())
          if(speed>.0009)prev[i].addScaledVector(dir,speed-.0009)
        }
      }
    }
  }
  // Interpolate the prop pose too: the thin hinge and the lip of the
  // lens can travel more than a cord diameter between rendered frames.
  function advance(t,steps,x,prev,radius,tip,axis,movable){
    const parts=Math.min(64,Math.ceil(sweep/(steps*.0024)))
    for(let j=1;j<parts;j++){
      pose(t-(1-j/parts)/steps)
      links(x,prev,radius,true,false,false)
      if(movable)plug(tip,axis)
    }
    pose(t)
  }
  function surface(points,radius){
    for(let pass=0;pass<3;pass++){
      if(pass===1)for(const b of nearby)b.route(points,null,1,floor,radius)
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
          const top=b.owner===pad?pad.root.position.y+.042:b.owner===finder?finder.root.position.y+.108:Math.max(to.y+.006,b.top()+.012)
          height=Math.max(height,top)
        }
      }
    }
    return height
  }
  const prior=new V(),swept=new V(),spin=new V(),travel=new V()
  // Independently sweep the tip and rear grip. Fast throws and changes
  // of pitch travel further than a record's thickness in one fixed step.
  // Advance by increments so a resolved normal can't be undone by the
  // next sample on the far side of the surface.
  function sweepPlug(start,previous,tip,axis,velocity){
    const span=start.distanceTo(tip)+.06*previous.distanceTo(axis)
    if(start.y+span+.067<.09&&!nearby.some(b=>b.near(start,span+.067)))return 0
    const count=Math.min(24,Math.ceil(span/.0024))
    if(count<=1)return plug(tip,axis,velocity)
    swept.copy(start)
    travel.subVectors(tip,start).divideScalar(count)
    let hit=0
    for(let i=1;i<=count;i++){
      swept.add(travel)
      spin.lerpVectors(previous,axis,i/count).normalize()
      hit=Math.max(hit,plug(swept,spin,velocity))
    }
    if(hit)tip.copy(swept)
    return hit
  }
  function plug(tip,axis,velocity){
    let hit=0
    for(let pass=0;pass<8;pass++){
      let d=0
      for(let j=0;j<=30;j++){
        probe.copy(tip).addScaledVector(axis,-.002*j)
        const radius=j<7 ? .0018 : j<8 ? .00272 : j<10 ? .00448 : j<20 ? .0048 : j<24 ? .003 : .00192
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
  return {prepare,sample,pose,advance,links,surface,plug,sweepPlug,guideHeight,support,phones,takeImpact(){const d=peak;peak=0;return d}}
}
