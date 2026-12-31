import * as T from 'three'
const V=T.Vector3,{clamp}=T.MathUtils

// The cabinet front defines both display axes. The neutral lens locates the
// plane in the scene. Orbit, pitch, roll and distortion stay on the real camera.
export function surface(a,panel,which){
 const anchor=new V(),offset=new V(),point=new V(),rayDirection=new V()
 const basis=new T.Quaternion(),inverse=new T.Matrix4(),local=new T.Ray()
 a.root.add(panel);panel.visible=false
 let layout='',dx=0,dy=0,metres=0
 function place(ratio,cx,cy,maxW,maxH){
    const [w,h]=a.size,l=a.settings.lens
    const work=which==='work'&&w/h>=.91?a.cam.workLens():null
    const key=[w,h,work?.yaw,work?.pitch,work?.scale,l.follow,l.fov,l.yaw,l.pitchDeg,l.roll,l.distance,l.shiftX,l.shiftY,ratio].join('|')
    if(layout!==key){
       layout=key
       const ref=a.cam.reference(which),cam=ref.cam
       let limit=1
       if(work){
          // Keep a left orbit margin even at close zoom. The resting
          // headset bounds the other edge, not any movable prop.
          limit=Math.max(.28,ref.left-.014-.023*h/w)
          maxW=Math.min(maxW,w*(limit-.067))
       }
       dx=ref.x;dy=ref.y
       basis.copy(cam.quaternion)
       // Put the larger work surface in front of the resting camera and pad.
       const depth=ref.distance*(work?.85:w/h<.91?.93:1.045)
       metres=2*Math.tan(T.MathUtils.degToRad(l.fov*.5))*depth/h
       anchor.set(cx*2-1,1-cy*2,0).unproject(cam).sub(cam.position)
       anchor.multiplyScalar(depth/anchor.dot(cam.getWorldDirection(rayDirection))).add(cam.position)
       let sw=(work?Math.min(maxW,maxH*ratio):maxW)*metres,sh=sw/ratio,projected=0
       for(let j=0;j<(work?6:4);j++){
          let left=Infinity,right=-Infinity,top=-Infinity,bottom=Infinity
          for(const x of [-1,1])for(const y of [-1,1]){
             point.set(.5*sw*x,.5*sh*y,0).add(anchor).project(cam)
             left=Math.min(left,point.x);right=Math.max(right,point.x)
             bottom=Math.min(bottom,point.y);top=Math.max(top,point.y)
          }
          projected=(right-left)*.5*w
          const scale=Math.min(2*maxW/w/(right-left),2*maxH/h/(top-bottom))
          sw*=clamp(scale,.55,1.65);sh=sw/ratio
          const centre=work?Math.min(cx,limit-.5*projected/w):cx
          offset.set((centre-.5-.25*(left+right))*w*metres,(.5-cy-.25*(top+bottom))*h*metres,0)
          anchor.add(offset.applyQuaternion(cam.quaternion))
       }
       panel.scale.set(sw,sh,1)
       panel.userData.projectedWidth=work?projected:0
    }
    panel.position.copy(anchor)
    if(which==='work'&&a.pose==='home'&&!a.moving&&(dx!==a.cam.framing||dy!==a.cam.lower)){
       offset.set((dx-a.cam.framing)*w*metres,(a.cam.lower-dy)*h*metres,0)
       panel.position.add(offset.applyQuaternion(basis))
    }
    panel.updateWorldMatrix(true,false)
 }
 function intersect(ray){
    local.copy(ray.ray).applyMatrix4(inverse.copy(panel.matrixWorld).invert())
    if(local.direction.z>=-1e-7)return null
    const t=-local.origin.z/local.direction.z
    return t>=0?local.at(t,point):null
 }
 function hit(ray,id){
    const p=intersect(ray)
    if(!p||Math.abs(p.x)>.5||Math.abs(p.y)>.5)return null
    const uv=new T.Vector2(.5+p.x,.5+p.y)
    const d=p.applyMatrix4(panel.matrixWorld).distanceTo(ray.ray.origin)
    return {id,d,uv}
 }
 function dragV(ray){
    const p=intersect(ray)
    return p?p.y+.5:null
 }
 return {place,hit,dragV}
}
