import * as T from 'three'

const V=T.Vector3,Q=T.Quaternion
const {abs,min,max,hypot,PI}=Math
const {clamp,smoothstep,lerp}=T.MathUtils
const notes=['G','D','A','E','B']

// Read the centre of each terminal ring from the actual tube. Different
// builders can wind strings in either order and have different saddle offsets.
export function stringPicker(a,instrument,profile) {
  let mesh
  instrument.traverse(o=>{if(o.userData.openStrings)mesh=o})
  const lines=[]
  if(mesh) {
    const pos=mesh.geometry.attributes.position, count=pos.count/5
    const endpoint=(start,step)=>{
      const p=new V(),v=new V(),y=pos.getY(start)
      let n=0
      for(let j=start;abs(pos.getY(j)-y)<.00025;j+=step){
        p.add(v.fromBufferAttribute(pos,j));n++
      }
      return p.multiplyScalar(1/n)
    }
    mesh.userData.openStrings.forEach((name,i)=>{
      lines[notes.indexOf(name)]=[endpoint(i*count,1),endpoint((i+1)*count-1,-1)]
    })
  }
  const local=new V(),from=new V(),to=new V(),pick=new V(),rayPoint=new V(),normal=new V()
  function identify(ray,hit,inspect){
    local.copy(hit.point);instrument.worldToLocal(local)
    const body=local.y<profile.tip*.35||abs(local.x)>.01&&local.y<profile.tip*.46
    const empty={body,stringIndex:null}
    if(!lines.length||local.y<.01||local.y>.226)return empty
    normal.set(0,0,1).applyQuaternion(instrument.quaternion)
    if(ray.direction.dot(normal)>-.075)return empty
    const [x,y]=a.project(hit.point)
    let best=Infinity,index=-1,step=0
    for(let i=0;i<5;i++){
      const line=lines[i]
      from.copy(line[0]).applyMatrix4(instrument.matrixWorld)
      to.copy(line[1]).applyMatrix4(instrument.matrixWorld)
      ray.distanceSqToSegment(from,to,rayPoint,pick)
      if(rayPoint.distanceTo(ray.origin)>hit.d+.0012*instrument.scale.x)continue
      const [u,v]=a.project(pick),d=hypot(x-u,y-v)
      if(d>=best)continue
      const t=from.distanceTo(pick)/from.distanceTo(to)
      const other=lines[i===4?3:i+1]
      to.lerpVectors(other[0],other[1],t).applyMatrix4(instrument.matrixWorld)
      const [nx,ny]=a.project(to)
      best=d;index=i;step=hypot(u-nx,v-ny)
    }
    // In the overview, resolving subpixel gaps would steal a body tap.
    if(index===-1||!inspect&&step<6.5)return empty
    if(best>min(inspect?21:9,step*(inspect?.56:.44)))return empty
    return {body:false,stringIndex:index}
  }
  return {identify,lines}
}

// Bring the model in front of the current shot. Interpolate projected size
// and centre, so the hand-off is smooth even from the distant desk camera.
export function examine(a,instrument,profile,shadow) {
  const backing=new T.Mesh(new T.PlaneGeometry(2,2),new T.MeshBasicMaterial({
    color:0xedece8,transparent:true,opacity:0,toneMapped:false,depthWrite:false
  }))
  backing.visible=false
  backing.name='Closeup_'+instrument.name
  backing.raycast=()=>{}
  backing.renderOrder=200
  a.scene.add(backing)
  const origin=new V(),centre=new V(),destination=new V(),forward=new V(),offset=new V()
  const axis=new V(0,0,1),start=new Q(),finish=new Q(),spin=new Q()
  const rotation=new Q(),angles=new T.Euler(0,0,0,'YXZ')
  let amount=0,wanted=false,unit=1,pitch=0,yaw=0
  function drag(dx,dy){
    if(!wanted)return
    const [w,h]=a.size
    const speed=PI/Math.max(155,Math.min(w,h)*.53)
    yaw+=dx*speed
    pitch+=dy*speed
    a.invalidate()
  }
  function open(){
    if(wanted)return
    if(!amount){
      pitch=yaw=0
      origin.copy(instrument.position)
      start.copy(instrument.quaternion)
      unit=instrument.scale.x
      centre.set(0,.5*profile.tip,0).multiplyScalar(unit).applyQuaternion(start).add(origin)
    }
    wanted=true
    shadow.visible=false
    a.invalidate()
  }
  function close(){
    if(!wanted)return
    wanted=false
    a.invalidate()
  }
  function tick(dt){
    const camera=a.camera
    const [w,h]=a.size
    amount=a.reduced?Number(wanted):clamp(amount+dt*(wanted?2.66:-3.45),0,1)
    if(amount===0){
      backing.visible=false
      shadow.visible=true
      instrument.position.copy(origin)
      instrument.quaternion.copy(start)
      instrument.scale.setScalar(unit)
      return
    }
    const wide=w>h*1.07
    const m=camera.projectionMatrix.elements
    const depth=max(.10,4.2*camera.near)
    const left=depth*2/m[0],height=depth*2/m[5]
    const f=smoothstep(amount,0,1)
    camera.getWorldDirection(forward)
    const d0=offset.subVectors(centre,camera.position).dot(forward)
    const z=clamp(d0,.026,camera.far)
    const blend=f*z/lerp(depth,z,f)
    const aim=a.pointer(w*.5,h*.482).ray
    aim.at(depth/aim.direction.dot(forward),destination)
    const radius=2*profile.width/profile.tip
    // A portrait phone needs room between the strings. Move the bridge
    // toward the foot of the frame and let the neck continue above it.
    const portrait=!wide&&w<720
    const reach=portrait?min(height*.79*profile.tip/.151,left*.86/radius):
      wide?min(left*.865,height*.74/(radius+.175)):min(height*.82,left*.85/radius)
    spin.setFromAxisAngle(axis,wide?-PI/2+.145:.026)
    rotation.setFromEuler(angles.set(pitch,yaw,0)).multiply(spin)
    const towards=abs(offset.set(0,1,0).applyQuaternion(rotation).z)
    // Keep the headstock clear of the near plane when viewed along the neck.
    const extent=reach*(.5*towards+profile.width/profile.tip)
    const fit=min(1,(depth-camera.near*1.3)/extent)
    const scale=lerp(unit,reach*fit/profile.tip,blend)
    finish.copy(camera.quaternion).multiply(rotation)
    if(portrait){
      const shift=reach/2-height*.357
      destination.add(offset.set(0,shift*fit,0).applyQuaternion(finish))
    }
    instrument.quaternion.slerpQuaternions(start,finish,f)
    instrument.scale.setScalar(scale)
    offset.set(0,.5*profile.tip*scale,0).applyQuaternion(instrument.quaternion)
    instrument.position.lerpVectors(centre,destination,blend).sub(offset)
    backing.position.lerpVectors(centre,destination,blend).addScaledVector(forward,(.065+.5*profile.tip*towards)*scale)
    backing.quaternion.copy(camera.quaternion)
    backing.scale.setScalar(max(1,left,height,z)*2)
    if(a.touch)a.renderer.getClearColor(backing.material.color)
    backing.visible=true
    backing.material.opacity=f*.957
  }
  return {open,close,drag,tick,get active(){return wanted||amount>0},get visible(){return wanted},get moving(){return amount!==Number(wanted)}}
}
