import * as T from 'three'
import {stroke,toss} from './throw.mjs'
import {wrist} from './wrist.mjs'
import {spacePointer} from './pointer.mjs'

const V=T.Vector3
export function pointerInput(a,rig,spec){
 const {canvas,controls}=a
 const cursor=a.cursor=spacePointer(a,rig.lead)
 let lastFlight=null,down=null,lastWheel=-500,skip=false,queue=null,lastViewSample=-1
 const buttons=spec.controls.controls
 // Keep the full travel of a drive key pickable. Its side edge recedes
 // slightly on hover and must not slip out from under a stationary pointer.
 const driveKeys=spec.vinyl.keys.map(({node})=>{
   const button=a.chosen(node),cap=a.chosen(node+'_Cap')
   const rest=new T.Mesh(cap.geometry,cap.material)
   button.updateMatrix();cap.updateMatrix()
   rest.matrix.multiplyMatrices(button.matrix,cap.matrix)
   return {button,rest,origin:button.position.x}
 })
 let brushed
 function find(x,y){
   const ray=a.pointer(x,y)
   const instrument=rig.props.inspecting
   if(instrument){
      const hit=instrument.hit(ray)
      return hit?{...hit,bass:instrument}:null
   }
   const device=rig.finder.hit(ray,x,y)
   if(rig.finder.inspecting)return device
   const exhibit=rig.project.hit(ray)
   const paper=rig.paper.at(ray)
   const hits=device?[device]:[]
   if(paper)hits.push(paper)
   rig.props.hits(ray,hits)
   const music=rig.hand.musicHit(ray)
   if(music)hits.push(music)
   const sticker=rig.idSticker.hit(ray)
   if(sticker)hits.push(sticker)
   const stand=rig.stand.hit(ray)
   if(stand)hits.push(stand)
   const tail=rig.lead.jack.position,tip=rig.lead.tip()
   const near=new V(),p=new V(),r=ray.ray.distanceSqToSegment(tail,tip,near,p)
   if(r<.0089**2)hits.push({id:'jack',d:near.distanceTo(ray.ray.origin)-.007})
   {
      // Reject cups on the far side of the machine, even through clear acrylic.
      const mask=ray.ray.intersectBox(new T.Box3(new V(-.00633,0,-.15387),new V(.40368,.38087,-.00387)),new V())
      const nearMask=mask?ray.ray.origin.distanceTo(mask):Infinity
      const touch=rig.lead.pick(ray,nearMask,a.camera,a.size[1])
      if(touch)hits.push(touch)
      for(const hit of ray.intersectObject(rig.lead.headset,true)){
         if(hit.distance>=nearMask)break
         let node=hit.object
         if(!node.isMesh)continue
         while(node?.visible)node=node.parent
         if(node)continue
         hits.push({id:'cans',d:hit.distance})
         break
      }
   }
   const size=a.size
   const expand=size[0]<680?1.2:1
   function test(id,c,s,extra={},yaw=0){
       const b=new T.Box3(new V(...s).multiplyScalar(-.5),new V(...s).multiplyScalar(.5))
       const r=ray.ray.clone();r.origin.sub(c)
       if(yaw){const inv=new T.Quaternion().setFromAxisAngle(new V(0,1,0),-yaw);r.origin.applyQuaternion(inv);r.direction.applyQuaternion(inv)}
       const p=r.intersectBox(b,new V())
       if(p)hits.push({id,d:r.origin.distanceTo(p),...extra})
   }
   const rack=rig.vinyl.hitRack(ray.ray)
   if(rack&&!rig.busy(rack.index))hits.push({...rack,id:'medium'})
   const record=rig.floor.hit(ray.ray)
   if(record&&!rig.busy(record.index))hits.push({...record,id:'medium'})
   const picked=rig.loose.hit(ray)
   if(picked){
      const n=spec.cards[picked.index].slot
      if(!rig.busy(n))hits.push({id:'medium',d:picked.distance,index:n,point:picked.point,inserted:rig.loose.state(picked.index)==='inserted'})
   }
   const actual=[]
   for(const [id,b] of Object.entries(buttons)){
      const dial=id==='K_Dial',q=id.startsWith('Q')
      const xz=q?[.016*expand,.019*expand,.022]:id==='T_Confirm'?[.014,.032,.031]:[.013,.016,.022]
      if(dial){
         if(ray.ray.distanceSqToPoint(new V(...b.clickGLB))>.048**2)continue
         const surface=ray.intersectObject(a.chosen('K_Dial'),true)[0]
         if(surface&&a.camera.position.x>b.pivotGLB[0]-.01)actual.push({id,d:surface.distance})
         continue
      }
      if(id==='K_Play'||id==='K_Next'){
         // Side wall, never the old front cutouts or the far side of the case.
         if(ray.ray.direction.x>=0)continue
         const cap=a.chosen(b.display.cap)
         const face=ray.intersectObject(cap,false)[0]
         if(face){actual.push({id,d:face.distance});continue}
         if(a.camera.position.x<b.pivotGLB[0])continue
         test(id,new V(...b.clickGLB),b.hitBoxGLB.map((v,i)=>i?v*expand:v))
         continue
      }
      test(id,new V(...b.clickGLB),b.hitBoxGLB||xz)
   }
   // Exact geometry takes precedence over the neighbouring control's touch margin.
   if(actual.length){
      for(let i=hits.length-1;i>=0;i--)if(hits[i].id==='K_Play'||hits[i].id==='K_Next')hits.splice(i,1)
      hits.push(...actual)
   }else if(a.camera.position.x>.397&&!music&&!hits.some(h=>h.id==='K_Play'||h.id==='K_Next')){
      test('K_Dial',new V(...buttons.K_Dial.clickGLB),[.029,.068,.071])
   }
   for(const {button,rest,origin} of driveKeys){
     let hit=ray.intersectObject(button,true)[0]
     if(!hit&&button.position.x!==origin){
       rest.matrixWorld.multiplyMatrices(button.parent.matrixWorld,rest.matrix)
       hit=ray.intersectObject(rest,false)[0]
     }
     if(hit)hits.push({id:button.name,d:hit.distance})
   }
   if(!sticker)test('label',new V(.354,.350,-.004),[.081,.044,.003])
   test('speaker',new V(.189,.096,-.004),[.194,.18,.003])
   if(rig.loaded>=0||a.turnCabinet)test('show',new V(.144,.291,-.004),[.285,.165,.005])
   const mounted=rig.ports[0]
   if(mounted>=0&&!rig.busy(mounted))test('medium',new V(.404,.123,-.068),[.005,.119,.12],{index:mounted,inserted:true})
   if(exhibit)hits.push(exhibit)
   return hits.sort((p,q)=>p.d-q.d)[0]
 }
 function over(hit,keepCursor=false){
   if(!keepCursor)cursor.hover(hit)
   if(!keepCursor&&!a.touch)rig.fx.space.focus(hit?.id)
   if(!hit)brushed=null
   rig.props.over(hit)
   rig.finder.hover(hit)
   rig.stand.hover(hit?.id==='standee')
   rig.idSticker.hover(hit?.id==='idSticker')
   rig.hand.hover(hit?.id||null);rig.vinyl.hover(hit?.id||null)
   rig.lead.over(hit)
   rig.lead.hover(hit?.id==='jack')
   rig.lead.hoverHead(hit?.id==='cans')
   rig.hover(hit?.id==='medium'&&!hit.inserted&&!hit.floor?hit.index:-1)
 }
 const turns=id=>id==='K_Dial'||id==='Q_Knob1'||id==='Q_Knob2'
 const key=id=>['K_Play','K_Next','Q_Knob1','Q_Knob2','Q_Knob3','T_Confirm','VP_Eject','VP_Flip'].includes(id)
 const pulls=(dx,dy)=>dx<=-8&&dy>=8&&dy>=-.42*dx&&-dx>=.42*dy
 // One hit policy for the three front sockets. The guide and the seat have
 // different radii, so a hand can back out after feeling the guide engage.
 function portZone(act,x,y,allow=true){
    const [cx,cy]=act.mouth
    const gap=Math.hypot(x-cx,y-cy),radius=act.radius
    const d=gap/radius
    if(!allow){
       act.outside=d>1||Math.hypot(x-act.x,y-act.y)>radius*.86
       act.prevGap=gap
       return {guide:false,snap:false}
    }
    const returning=act.pulled||!act.inserted
    const guide=returning&&d<=(act.guide?1.16:1)&&(!act.pulled||act.outside||gap<act.prevGap-1)
    const snap=guide&&d<=.32&&(act.pulled||Math.hypot(x-act.x,y-act.y)>3)
    if(guide&&!act.guide)rig.fx.play('align',{gain:.86,pan:-.37})
    act.guide=guide;act.prevGap=gap
    if(!guide&&d>1)act.outside=true
    cursor.dock(guide)
    return {guide,snap}
 }
 function setupPort(act,port){
    act.mouth=a.project(port)
    const [u,v]=a.project(new V(...port).add(new V(.014,0,0)))
    act.radius=T.MathUtils.clamp(Math.hypot(u-act.mouth[0],v-act.mouth[1]),17,55)
    act.prevGap=Math.hypot(act.mouth[0]-act.x,act.mouth[1]-act.y)
 }
 function moveLead(act,x,y){
    if(act.committed)return
    const dx=x-act.x,dy=y-act.y
    const ray=a.pointer(x+act.offX,y+act.offY).ray
    const d=new V().subVectors(act.tip,ray.origin).dot(act.plane)/ray.direction.dot(act.plane)
    const target=ray.at(Math.max(.025,d),new V())
    target.y=T.MathUtils.clamp(target.y,-.0172,.49)
    if(target.x>-.015)target.z=Math.max(.013,target.z)
    const zone=portZone(act,x,y,!act.inserted||act.pulled)
    const plugged=rig.lead.plugged
    rig.lead.drag(target,{dx,dy,twist:act.twist,...zone})
    if(plugged&&!rig.lead.plugged){
       act.pulled=true;rig.fx.play('jackOut')
    }
    if(zone.snap&&rig.lead.plugged){
       act.committed=true;rig.fx.play('jackIn',{delay:.055})
    }
    a.invalidate()
 }
 function hover(x,y){
   if(down)return
   if(!rig.props.inspecting&&!rig.finder.inspecting&&(rig.pad.hovered||rig.pad.held||rig.pad.inspecting)){over(null,true);return}
   if(a.moving||rig.paper.picked||rig.motionUI.active){over(null);return}
   const hit=find(x,y)
   if(hit?.id!==brushed){
      brushed=hit?.id
      if(brushed==='banyan'||(brushed==='bass'||brushed==='sugi')&&!rig.props.inspecting){
         rig.fx.medium(brushed,'hover',{pan:2*x/a.size[0]-1})
      }
   }
   over(hit)
 }
 function stop(e){e.preventDefault();e.stopImmediatePropagation()}
 // On touch, defer picking until release or a stationary hold. Even a
 // dense record stack should cost no raycasts on a camera swipe.
 let memory=null
 function closeMemory(){
    if(!memory)return false
    const {close}=memory
    memory=null
    close()
    rig.fx.space.silence()
    a.invalidate()
    return true
 }
 function onStack(x,y,hit){
    for(const [dx,dy] of [[0,0],[-3,0],[3,0],[0,-3],[0,3]]){
      const ray=a.pointer(x+dx,y+dy).ray,top=rig.raised(ray)
      if(!top||top.d>=(hit?.d??Infinity))continue
      const point=ray.at(top.d,new V())
      const bass=rig.props.instruments.find(b=>b.instrument===top.object)
      if(bass)return {id:bass.id,bass,point,d:top.d,body:true}
      const i=spec.cards.findIndex((_,i)=>rig.loose.node(i)===top.object)
      if(i>=0&&rig.loose.state(i)==='floor'&&!rig.busy(spec.cards[i].slot))
        return {id:'medium',index:spec.cards[i].slot,d:top.d,point}
      const disc=rig.floor.hit(ray)
      if(disc&&!rig.busy(disc.index)&&top.id==='vinyl'+disc.index)
        return {...disc,id:'medium'}
    }
    return null
 }
 function press(event,hold){
    if(rig.paper.picked||rig.motionUI.active||rig.motionUI.editing){
       if(!hold)capture(event)
       return false
    }
    const [x,y]=a.local(event)
    let pad=rig.pad.find(x,y)
    let obj=pad?null:find(x,y)
    if(pad||!obj||obj.id==='journal'||obj.id==='alpha'||obj.floor||obj.id==='paper'){
       const top=onStack(x,y,obj)
       if(top){obj=top;pad=null}
    }
    if(hold&&!pad&&!obj){
       const index=rig.floor.nearby(x,y)
       if(index!=null&&!rig.busy(index))obj={id:'medium',index,floor:true}
    }
    const id=pad===rig.pad.sticker?'knight':obj?.id
    if(hold){
       if(pad===rig.pad.sticker)return false
       if(!pad&&!obj?.bass&&!obj?.grabbable&&!turns(id)&&
          !['medium','paper','journal','jack','cable','cans'].includes(id))return false
    }
    const same=memory?.id===id
    if(closeMemory()&&(same||(!pad&&!obj)))return false
    const entries={
       knight:[rig.pad.sticker.toggle,rig.pad.sticker.close],
       station:[rig.props.subway.toggle,rig.props.subway.close],
       standee:[rig.stand.greet,rig.stand.close],
       musicLabel:[rig.hand.toggleMusic,rig.hand.closeMusic],
       idSticker:[rig.idSticker.toggle,rig.idSticker.close]
    }
    if(Object.hasOwn(entries,id)){
       const [open,close]=entries[id]
       open()
       memory={id,close}
       rig.fx.space.pin(id)
       a.invalidate()
       return false
    }
    if(pad){
       rig.pad.capture(event,hold)
       return rig.pad.held
    }
    if(!obj||['show','speaker'].includes(id)){
       if(!hold)a.turnCabinet(id)
       return false
    }
    capture(event,obj,hold)
    return !!down
 }
 if(a.touch){
    window.addEventListener('studio-active',e=>{if(!e.detail)closeMemory()})
    window.addEventListener('blur',closeMemory)
    window.addEventListener('studio-select',closeMemory)
    document.addEventListener('shot',closeMemory)
 }
 function capture(e,picked,hold=false){
    if(e.button!==0||down)return
    const [x,y]=a.local(e)
    if(rig.paper.picked){
       stop(e)
       if(!rig.paper.contains(x,y))rig.paper.close()
       return
    }
    if(rig.motionUI.editing){stop(e);rig.motionUI.input.focus({preventScroll:true});return}
    const obj=picked??find(x,y)
    // Submit has already committed the new label. A tap on Print during
    // the particle animation should feed that label, even on a quick tap.
    if(rig.motionUI.active&&obj?.id!=='T_Confirm'){stop(e);return}
    rig.closeCaptions(obj?.id)
    if(!obj){
       if(rig.props.close()){stop(e);return}
       if(rig.finder.inspecting){stop(e);rig.finder.close()}
       else if(rig.archive.close())stop(e)
       else if(rig.project.visible)rig.hideCard()
       return
    }
    // Capturing the press prevents the browser's default focus transfer.
    // Inside STUDIO the player still needs Escape and page navigation keys.
    if(!a.touch&&document.activeElement!==canvas)canvas.focus({preventScroll:true})
    over(obj)
    if(e.pointerType==='touch'&&['station','standee'].includes(obj.id))rig.fx.space.focus(obj.id,true)
    cursor.press(obj)
    rig.hand.depress(obj.id,true)
    rig.vinyl.pressKey(obj.id,true)
    if(key(obj.id))rig.fx.play('press',{pan:2*x/a.size[0]-1,gain:turns(obj.id)?.55:.72})
    stop(e)
    canvas.setPointerCapture(e.pointerId)
    controls.enabled=false
    const act=down={...obj,x,y,hold,pid:e.pointerId,rotated:0,time:performance.now(),last:[x,y],grip:null,drag:false}
    if(obj.id==='jack'||obj.id==='journal'||obj.bass||obj.id==='medium'){
       act.wrist=wrist(x,y,Math.min(...a.size))
    }
    if(obj.id==='jack'||obj.id==='paper'||obj.id==='medium'&&obj.index>=10)act.stroke=stroke(x,y,e.timeStamp)
    if(obj.id==='preview'||obj.id==='archive'){
       const doc=obj.id==='archive'?rig.archive.reader:rig.project.gallery
       act.reader=doc.beginDrag(act.uv)
       act.rail=!!act.reader?.rail
       return
    }
    if(obj.id==='alpha'){rig.finder.press(act,x,y);return}
    if(rig.props.press(act,x,y))return
    if(rig.lead.press(act,a.camera)){
       if(obj.id==='cable')rig.fx.medium('cable','pick',{pan:2*x/a.size[0]-1})
       a.invalidate();return
    }
    if(obj.id==='cans'){
       rig.lead.pressHead();rig.fx.medium('cans','pick',{pan:2*x/a.size[0]-1});a.invalidate();return
    }
    if(obj.id==='jack'){
       rig.fx.medium('jack','pick',{pan:2*x/a.size[0]-1})
       act.plane=a.camera.getWorldDirection(new V())
       act.tip=rig.lead.tip()
       const pt=a.project(act.tip)
       act.offX=pt[0]-x;act.offY=pt[1]-y
       act.inserted=rig.lead.plugged
       setupPort(act,spec.hub.jack.center)
       rig.lead.hover(false);rig.lead.begin()
       a.invalidate();return
    }
    if(obj.id==='paper'){
       act.acquire=()=>{
          if(act!==down||act.lifted)return
          act.lifted=rig.paper.grab(act.paper,act.x,act.y)
          if(act.lifted)rig.paper.drag(...act.last)
       }
       if(hold)act.acquire()
       else act.timer=setTimeout(act.acquire,225)
    }
    if(obj.id==='medium'){
       if(obj.index>=10)setupPort(act,rig.aim(obj.index))
       act.acquire=()=>{
          if(act!==down||act.grip)return
          const grip=rig.grab(act.index,x,y,act.inserted)
          if(grip){act.grip=grip;grip.x=act.last[0];grip.y=act.last[1]}
       }
       if(!act.inserted||act.index<10){
          if(hold)act.acquire()
          else act.timer=setTimeout(act.acquire,235)
       }
    }
 }
 function move(e){
    if(a.touch&&!down&&e.pointerType==='touch')return
    const [x,y]=a.local(e)
    if(!down){
       if(e.buttons){queue=null;over(null);return}
       if(e.pointerType!=='touch'&&!e.buttons){
          queue=[x,y]
          if(!skip){skip=true;requestAnimationFrame(()=>{skip=false;if(queue)hover(...queue)})}
       }
       return
    }
    const act=down
    if(e.pointerId!==act.pid)return
    const shift=Math.hypot(x-act.last[0],y-act.last[1])
    stop(e);act.last=[x,y];act.stroke?.sample(x,y,e.timeStamp)
    const dx=x-act.x,dy=act.y-y
    const travel=Math.hypot(dx,dy)
    if(travel>6)act.drag=true
    if(act.committed)return
    if(act.drag&&shift>0&&(act.id==='cable'||act.id==='cans'||act.id==='jack'&&!rig.lead.plugged)){
       const speed=shift/Math.max(5,e.timeStamp-(act.rubAt??act.time))
       act.rubAt=e.timeStamp
       rig.fx.medium(act.id==='cans'?'cans':'cable','drag',{gain:Math.min(1,.18+speed),pan:2*x/a.size[0]-1})
    }
    if(act.wrist&&act.drag)act.twist=act.wrist(x,y)
    if(act.id==='preview'||act.id==='archive'){
       if(act.reader&&(act.rail||act.drag)){
          const paper=act.id==='archive'?rig.archive:rig.project
          const v=paper.dragV(a.pointer(x,y))
          const doc=paper.reader||paper.gallery
          doc.drag(act.reader,v)
       }
       return
    }
    if(act.id==='alpha'){rig.finder.move(act,x,y);return}
    if(rig.props.move(act,x,y)){cursor.dock(!!act.guide);a.invalidate();return}
    if(rig.lead.move(act,a.pointer(x,y),dx,-dy)){a.invalidate();return}
    if(act.id==='cans'){
       rig.lead.dragHead(dx,-dy,new V(1,0,0).applyQuaternion(a.camera.quaternion));a.invalidate();return
    }
    if(act.id==='jack'){moveLead(act,x,y);return}
    if(act.id==='paper'){
       if(travel>9)act.acquire()
       if(act.lifted)rig.paper.drag(x,y)
       return
    }
    if(act.id==='medium'){
       const pulling=act.index>=10&&act.inserted&&!act.grip&&pulls(dx,-dy)
       if(pulling||((!act.inserted||act.index<10)&&travel>9))act.acquire()
       if(act.grip){
          const g=act.grip;g.x=x;g.y=y;g.twist=act.twist
          if(act.index<10)cursor.dock(rig.inZone(g))
          else{
             if(pulling)act.pulled=true
             const zone=portZone(act,x,y,!pulling)
             g.guide=zone.guide
             if(zone.snap){act.committed=true;rig.release(g,false)}
          }
          a.invalidate()
       }
    }else if(turns(act.id)){
       const delta=Math.abs(dx)>Math.abs(dy)?dx:dy
       const count=Math.trunc(delta/(act.id==='K_Dial'?12:19))
       if(count!==act.rotated){
          const dir=Math.sign(count-act.rotated)
          for(let j=0;j<Math.min(45,Math.abs(count-act.rotated));j++)rig.handleButton(act.id,dir,false)
          cursor.rotate(count);act.rotated=count
       }
    }
 }
 function release(e){
    if(!down||e.pointerId!==down.pid)return
    if(e.type==='pointerup'&&down.grip?.i<10){
       down.last=a.local(e)
       ;[down.grip.x,down.grip.y]=down.last
    }
    if(e.type==='pointerup'&&(down.id==='journal'||down.id==='banyan'||down.bass)){
       const [x,y]=a.local(e)
       down.last=[x,y]
       if(Math.hypot(x-down.x,y-down.y)>6)down.drag=true
       if(down.drag)rig.props.move(down,x,y)
    }
    if(e.type==='pointerup'&&!down.committed&&!down.guide&&down.stroke){
       const [x,y]=a.local(e)
       down.stroke.sample(x,y,e.timeStamp)
       down.flight=toss(a,rig,down,e.timeStamp)
       lastFlight=down.flight
    }
    stop(e);finish(e.type!=='pointerup',e.pointerType)
 }
 function finish(cancel,pointerType){
    const act=down
    down=null
    clearTimeout(act.timer)
    rig.hand.depress(act.id,false)
    rig.vinyl.pressKey(act.id,false)
    if(canvas.hasPointerCapture(act.pid))canvas.releasePointerCapture(act.pid)
    controls.enabled=!rig.props.inspecting;cursor.release(cancel)
    if(key(act.id))rig.fx.play('release',{gain:.6,pan:2*act.last[0]/a.size[0]-1})
    queue=!cancel&&pointerType==='mouse'?act.last:null
    const cancelHover=cancel||pointerType==='touch'
    if(cancelHover||(!key(act.id)&&!['standee','station','musicLabel'].includes(act.id)))over(null)
    else over(find(...act.last))
    if(act.id==='alpha'){rig.finder.release(act,cancel);a.invalidate();return}
    if(rig.props.release(act,cancel)){a.invalidate();return}
    if(rig.lead.end(act)){a.invalidate();return}
    if(act.id==='cans'){rig.lead.releaseHead();a.invalidate();return}
    if(act.id==='jack'){
       if(cancel&&!act.committed)rig.lead.cancel()
       else {
          const commit=!!act.guide&&!act.committed&&(!act.inserted||act.pulled)
          rig.lead.release(commit,act.flight)
          if(commit)rig.fx.play('jackIn',{delay:.06})
       }
       a.invalidate();return
    }
    if(act.grip){if(!act.committed){act.grip.flight=act.flight;rig.release(act.grip,cancel)}return}
    if(act.lifted){rig.paper.drop(cancel,act.flight);return}
    if(cancel||act.drag)return
    if(act.id==='musicLabel'){rig.hand.toggleMusic();rig.fx.play('touch',{gain:.67,pan:.44})}
    else if(act.id==='standee')rig.stand.greet()
    else if(act.id==='medium')rig.mount(act.index)
    else if(act.id==='archive'&&!act.rail)rig.archive.tap(act.uv)
    else if(act.id==='preview'&&!act.rail)rig.project.toggle()
    else if(act.id==='paper')rig.paper.open(act.paper)
    else if(act.id==='label')rig.handleButton('label')
    else rig.handleButton(act.id)
 }
 document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&(down?.id==='journal'||down?.id==='medium'&&down.index<10)){stop(e);finish(true)}
 },true)
 window.addEventListener('blur',()=>{
    if(down)finish(true)
    queue=null;over(null);rig.fx.space.silence()
 })
 canvas.addEventListener('pointerdown',capture,{capture:true})
 canvas.addEventListener('pointermove',move,{capture:true})
 for(const key of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(key,release,{capture:true})
 canvas.addEventListener('pointerleave',()=>{if(!down){over(null);queue=null}})
 canvas.addEventListener('wheel',e=>{
    const obj=find(...a.local(e));if(!obj)return
    if((obj.id==='preview'||obj.id==='archive')&&!down){
       stop(e)
       const unit=e.deltaMode===1?16:e.deltaMode===2?a.size[1]*.8:1
       const doc=obj.id==='archive'?rig.archive.reader:rig.project.gallery
       doc.scroll(e.deltaY*unit)
       return
    }
    if(obj.id==='alpha'&&!down&&rig.finder.wheel(obj,e.deltaY)){stop(e);return}
    if(!turns(obj.id)||rig.paper.picked||rig.motionUI.active||rig.pad.inspecting||rig.pad.hovered||down)return
    stop(e)
    if(performance.now()-lastWheel<39)return
    lastWheel=performance.now()
    rig.handleButton(obj.id,e.deltaY<0?1:-1,false)
 },{capture:true,passive:false})
 a.onCameraFrame(now=>{
    if(queue&&!down&&now!==lastViewSample){
       lastViewSample=now
       hover(...queue)
    }
 })
 return {press,find,release,get lastFlight(){return lastFlight}}
}
