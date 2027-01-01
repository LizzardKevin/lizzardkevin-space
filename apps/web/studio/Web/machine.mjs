import * as T from 'three'
import {bindControls} from '../Motion/controls.mjs'
import {bindMotion} from '../Motion/motion.mjs'
import {mediumCounts as counts,slotOffsets as base,nextSource,sourceForSlot as kind} from '../Motion/graphics.mjs'
import {bindVinyl} from '../Vinyl/Vinyl.mjs'
import {recordGrip,recordPlane} from '../Vinyl/record-grip.mjs'
import {recordFloor} from '../Vinyl/record-floor.mjs'
import {sleeveMotion} from '../Vinyl/sleeve-motion.mjs'
import {printTable} from './labels.mjs'
import {bindIDSticker} from './id-sticker.mjs'
import {alphaPlacement} from '../Camera/placement.mjs'
import {bindFinder} from '../Finder/finder.mjs'
import {viewport} from './throw.mjs'
import {desk} from './desk.mjs'
import {deskBodies} from './desk-bodies.mjs'
import {deskContacts} from './desk-contacts.mjs'
import {sound} from './sound.mjs'
import {ramp} from './paths.mjs'
import {contacts} from './contact.mjs'
import {bindGamepad} from '../Loose/gamepad.mjs'
import {bindLoose} from '../Loose/loose.mjs'
import {bindLead} from '../Headphones/Source/lead.mjs'
import {bindStandee} from './standee.mjs'
import {books} from './catalogue.mjs'
import {hologram} from './hologram.mjs'
import {notice} from './params.mjs'

const V=T.Vector3,clip=T.MathUtils.clamp,PI=Math.PI
// Sources are in the order of the left display. Keep physical rack addresses
// even when a sleeve is removed. No entry exists at addresses 6 through 9.
const LP=0,USB=1,SD=2
const local=i=>i-base[kind(i)]
const wrap=(i,n)=>(i%n+n)%n
export async function machine(a,spec,models){
 const fx=sound(a,spec),project=hologram(a,fx)
 const lead=bindLead(a.root,spec.headphones,(gain,id='cans')=>fx.medium(id,'land',{gain,pan:id==='jack'?-.4:-.55}))
 const stand=bindStandee(a,spec.standee,fx,spec.voices)
 if(a.touch)await a.yieldInput()
 const props=await desk(a,fx,project,spec.archive,models),archive=props.archive
 if(a.touch)await a.yieldInput()
 const finder=bindFinder(a,fx,alphaPlacement,models?.camera)
 if(a.touch)await a.yieldInput()
 const shadows=contacts(a,lead,spec.cards)
 const pan=pt=>clip(a.project(pt)[0]*2/a.size[0]-1,-.93,.93)
 const loose=bindLoose(a.root,spec.cards,(v,i,part)=>{
    if(v<=.035||!part)return
    const slot=part.target==='slot'
    fx.medium(spec.cards[i].slot,slot?'insert':'land',{gain:slot?.96:Math.min(1.25,.17+v*.91),pan:pan(loose.node(i).position)})
 })
 const paper=printTable(a,spec.controls.paper,fx,shadows)
 if(a.touch)await a.yieldInput()
 const hand=bindControls(a.root,{desk:a,invalidate:a.invalidate,onPrint:paper.put})
 const motionUI=bindMotion(a,hand,spec)
 const idSticker=bindIDSticker(a,fx)
 if(a.touch)await a.yieldInput()
 const vinyl=bindVinyl(a.root,spec.vinyl,a.touch)
 vinyl.levels(0,0)
 const slides=vinyl.slots
 const content=(i,b=face(i))=>books.find(p=>p.slot===i&&p.side===Number(b==='B'))
 const cardIndex=slot=>spec.cards.findIndex(card=>card.slot===slot)
 const ports=[-1,-1,-1],memory=[0,0,0],recent=[],jobs=new Map(),actions=new Set()
 const sleeves=slides.map(sleeveMotion)
 let selected=0,loaded=-1,discSide='A',angle=0,progress=0,hover=-1,feedback=-1000
 let intent=0,browsing=false,armed=null,volumeUntil=-1
 let transport=null
 function face(i){
    if(i===ports[LP])return discSide
    if(armed?.i===i&&armed.side)return armed.side
    if(transport?.i===i)return transport.side
    return floor.face(i)
 }
 const side=()=>face(loaded)
 const busy=i=>jobs.has(kind(i))
 let preview=null,carriedSleeve=-1,dispatching=null,doorGoal=null
 // The projected work can precede a physical flip. Keep the actual disc
 // orientation for the mechanism, and the requested face for both displays.
 function displayedSide(i){
    if(project.visible&&dispatching?.item.slot===i)return dispatching.item.side?'B':'A'
    return face(i)
 }
 // Trim the record and its transport together. Air and alignment recordings
 // are shared with other objects, so the mixer itself keeps its normal level.
 const vinylGain=a.touch?10**(-3/20):1
 const sleeveHoverGain=a.touch?vinylGain:10**(-6/20)
 function playVinyl(name,gain=1,pan,rate){
    fx.play(name,{gain:gain*vinylGain,pan,rate})
 }
 function mediaSound(i,action,side=face(i),gain=1,balance){
    const origin=i<10?slides[i].box:loose.node(cardIndex(i))
    const level=i>=10?1:action==='hover'?sleeveHoverGain:vinylGain
    fx.medium(i,action,{side,gain:gain*level,pan:balance??pan(origin.position)})
 }
 function previewWork(id){
    const item=books.find(row=>row.id===id)??null
    if(item===preview)return
    if(item&&item.slot===preview?.slot)sleeves[item.slot]?.changeSide()
    preview=item;hover=-1
    loose.hover(item?cardIndex(item.slot):-1,!!item)
    if(item)mediaSound(item.slot,'hover',item.side?'B':'A')
    a.invalidate()
 }
 function beatDone(){feedback=performance.now();a.invalidate()}
 function motion(seconds,render,cues=[]){
    return new Promise(resolve=>{
       const speed=a.settings.active.speed/(a.reduced?.15:1)
       const ms=Math.max(2,seconds*1000/speed)
       const act={t0:performance.now(),ms,resolve,frame:t=>{
          render(t)
          for(const event of cues)if(!event.played&&t>=event[0]){
             event.played=true
             if(typeof event[1]==='function')event[1]()
             else if(!a.reduced||event[0]===0||event[0]>.86)playVinyl(event[1],event[2],event[3],event[4])
          }
       }}
       act.frame(0);actions.add(act);a.invalidate()
    })
 }
 function start(src,fn){
    if(jobs.has(src))return false
    const task=Promise.resolve().then(fn).catch(e=>{
       console.error(e);notice(document.documentElement.lang==='en'?'Action interrupted. Select an item again.':'动作中断，请重新选取')
    }).finally(()=>{if(src===LP){carriedSleeve=-1;transport=null}jobs.delete(src);a.invalidate()})
    jobs.set(src,task);return task
 }
 a.blockProps=()=>!!(motionUI.active||paper.picked||paper.grabbed||armed||props.held||props.inspecting||finder.held||finder.inspecting)
 // The pad captures pointer events before the scene handler. Its normal
 // chassis intersection excludes the loose models attached directly to scene.
 a.deskInFront=(ray,d)=>paper.at(ray)?.d<d||floor.hit(ray.ray)?.d<d||project.hit(ray)?.d<d||archive.pageHit(ray)?.d<d||archive.journalHit(ray)?.d<d||finder.hit(ray)?.d<d||props.instruments.some(b=>b.hit(ray)?.d<d)
 if(a.touch)await a.yieldInput()
 const pad=bindGamepad(a,fx,closeCaptions,models?.pad)
 function closeCaptions(keep){
    if(keep!=='station')props.subway.close()
    if(keep!=='musicLabel')hand.closeMusic()
    if(keep!=='idSticker')idSticker.close()
    if(keep!=='knight')pad.sticker.close()
 }
 const recordShadows=[],diameter=spec.vinyl.disc.diameter
 const floor=recordFloor(a,slides,spec.vinyl.disc,
   i=>recordShadows[i]??=shadows.stain(diameter,diameter,'Shadow_'+slides[i].node,true),
   (i,speed)=>{if(!a.reduced&&speed>.18)mediaSound(i,'land','A',clip(speed*.25,.18,.85),pan(slides[i].disc.position))})
 const bodies=deskBodies({props,pad,finder,lead,paper,loose,floor},spec.cards,()=>armed,a.cam)
 const solids=deskContacts(lead,a)
 a.deskSurface=solids.surface
 const occupied=()=>ports.map((v,i)=>v<0?-1:v-base[i])
 function syncFace(){
    if(selected<10)hand.state.preview=displayedSide(selected)==='B'?1:0
 }
 function sync(){
    hand.setOccupied(occupied())
    hand.setMedia(kind(selected),local(selected),!browsing&&selected===loaded)
    syncFace()
 }
 function choose(i,preview=false){
    if(!content(i))return
    selected=i;memory[kind(i)]=local(i);browsing=preview
    hover=-1;loose.hover(-1)
    sync()
    project.preload(content(i,displayedSide(i)))
 }
 function browse(id,direction,press){
    const src=kind(selected),next=nextSource(src,direction)
    hand.feedback(id,direction,press)
    if(id==='Q_Knob2'&&counts[src]===1)return
    ++intent
    const i=id==='Q_Knob1'?(ports[next]>=0?ports[next]:base[next]+memory[next]):base[src]+wrap(local(selected)+direction,counts[src])
    choose(i,true)
    fx.play('browse',{rate:direction<0?.91:1.04})
    if(i>=10&&ports[kind(i)]!==i)loose.hover(cardIndex(i))
 }
 // A choice from the index or bio displays immediately. A later physical
 // handoff must not reopen a projection the visitor has already dismissed.
 a.openWork=async id=>{
    previewWork(null)
    if(id==='profile'||id==='journal'){
       ++intent
       archive.open(id)
       return
    }
    const item=books.find(work=>work.id===id)
    if(!item||project.visible&&project.item===item)return
    const request={item,ticket:++intent}
    dispatching=request
    try{
       archive.close()
       project.show(item)
       if(jobs.size)await Promise.all([...jobs.values()])
       if(intent===request.ticket&&project.visible)await mount(item.slot,item.side?'B':'A',true)
    }finally{
       if(dispatching===request){dispatching=null;a.invalidate()}
    }
 }
 function present(i,projected=false){
    if(i<0||ports[kind(i)]!==i)return
    loaded=i
    const j=recent.indexOf(i);if(j!==-1)recent.splice(j,1)
    recent.push(i)
    choose(i)
    if(projected)return
    archive.close()
    project.show(content(i,face(i)))
 }
 function remove(i){
    if(i<0||ports[kind(i)]!==i)return
    ports[kind(i)]=-1
    const j=recent.indexOf(i);if(j!==-1)recent.splice(j,1)
    if(loaded===i){
       loaded=recent.at(-1)??ports.find(p=>p>=0)??-1
       if(loaded<0)project.hide()
       else if(project.visible)project.show(content(loaded,face(loaded)))
       if(!browsing&&loaded>=0)choose(loaded)
    }
    sync()
 }
 function mounted(i,b,ticket,projected=false){
    ports[kind(i)]=i
    if(i<10){discSide=b;angle=progress=0}
    if(ticket===intent)present(i,projected)
    else sync()
    beatDone()
 }
 async function settle(i,returning=false){
    if(i<10&&i!==ports[LP]){
       carriedSleeve=i
       vinyl.pick(i,returning);sleeves[i].reset()
    }
    if(i>=10)loose.hover(-1)
    if(hover===i)hover=-1
 }
 async function halt(){
    const i=ports[LP]
    if(i<0)return
    const slot=slides[i],rotor=a.chosen('VP_Rotor'),arm=a.chosen('VP_Arm')
    const ta=arm.rotation.x,angle0=angle%(2*PI),target=2*PI*Math.round(angle0/(2*PI))
    await motion(.243,t=>{
       const u=1-ramp(t),val=angle0*u+target*(1-u)
       arm.rotation.x=ta*u;rotor.rotation.x=val;slot.disc.rotation.x=discSide==='B'?-val:val
    })
    angle=0;doorGoal=null
 }
 async function ejectInternal(src,replace=false,pressedKey,exchange=false){
    const i=ports[src]
    if(i<0)return
    if(src===LP){
       await halt()
       sleeves[i].reset()
       const b=discSide
       const exchangeAngle=exchange?vinyl.door():null
       const doorCues=exchange?[]:[[0,'doorOpen'],[.36,'doorClose']]
       await motion(vinyl.seconds.eject,t=>vinyl.eject(i,t,b,pressedKey,exchangeAngle),[
         ...doorCues,[.116,()=>mediaSound(i,'eject',b,.8,.43)],[.21,'air',.73,.46],[.76,'slide',.85,-.21],[.874,'lid',.68,-.1],[.94,()=>mediaSound(i,'land',b)]])
    }else{
       mediaSound(i,'eject');fx.play('air',{gain:.51,delay:.14})
       await loose.eject(cardIndex(i))
    }
    if(replace){
       const j=recent.indexOf(i);if(j>=0)recent.splice(j,1)
       if(loaded===i)loaded=-1
       ports[src]=-1;sync()
    }else remove(i)
    if(src===LP)discSide='A'
    beatDone()
 }
 function eject(src=LP,pressedKey){
    if(src===LP&&ports[LP]<0)return start(LP,async()=>{
       doorGoal=null
       const from=vinyl.door(),to=from<.5?1:0
       await motion(.49,t=>vinyl.door(from+(to-from)*ramp(t)),to?[[0,'doorOpen']]:[[0,'motorBack',.64],[.86,'doorClose']])
    })
    if(ports[src]<0)return false
    return start(src,()=>ejectInternal(src,false,pressedKey))
 }
 function flip(projected=false,pressedKey){
    if(ports[LP]<0){fx.play('press',{gain:.46,pan:.48});return false}
    if(jobs.has(LP)||!content(ports[LP],'B'))return false
    const ticket=++intent,i=ports[LP]
    choose(i)
    return start(LP,async()=>{
       await halt()
       await motion(vinyl.seconds.flip,t=>vinyl.flip(i,t,discSide,pressedKey),[
          [0,'doorOpen'],[.25,()=>mediaSound(i,'flip',discSide,1,.54)],[.34,'air',1.1,.55],[.51,'motor',.4,.5],[.67,()=>mediaSound(i,'insert',discSide,.91,.46)],[.77,'motorBack',.5],[.94,'doorClose']])
       discSide=discSide==='A'?'B':'A'
       progress=0;beatDone()
       if(ticket===intent)present(i,projected)
    })
 }
 function mount(i,b,projected=false){
    if(b==null&&floor.has(i))b=floor.face(i)
    if(!content(i,b)||busy(i))return false
    const src=kind(i)
    if(ports[src]===i){
       if(src===LP&&b&&b!==discSide)return flip(projected)
       ++intent;present(i,projected);return true
    }
    const ticket=++intent
    if(src===LP)transport={i,side:b??'A'}
    choose(i,true)
    return start(src,async()=>{
       if(src===LP)doorGoal=null
       const resting=src===LP&&floor.has(i)
       if(resting){
          carriedSleeve=i
          slides[i].caseOnly=true
          sleeves[i].reset();vinyl.highlight(i,0,a.camera)
       }else await settle(i)
       if(ports[src]>=0)await ejectInternal(src,true)
       if(resting){
          await liftRecord(i,floor.take(i),new V(.33,.20,.18),b)
          await feedRecord(i,b||'A')
       }else if(src===LP){
          const marks=[[0,()=>mediaSound(i,'pick',b)],[.194,'lid',.74,-.13],[.255,'slide',.88,-.08],[.433,'air',.9,.22],
             [.82,()=>mediaSound(i,'insert',b,1,.42)],[.89,'motorBack',.51],[.958,'doorClose']]
          if(vinyl.door()<.25)marks.push([.44,'doorOpen'])
          await motion(vinyl.seconds.mount,t=>vinyl.mount(i,t,b||'A'),marks)
       }else{
          mediaSound(i,'pick');fx.play('air',{delay:.13,gain:.72,pan:.07})
          if(src===SD)fx.play('skate',{delay:.32/a.settings.active.speed,pan:-.2,gain:.57})
          await loose.load(cardIndex(i))
       }
       mounted(i,b||'A',ticket,projected)
    })
 }
 function liftRecord(i,resting,target,side,returning=false){
    const disc=slides[i].disc,yaw=side==='B'?PI:0
    const top=returning?disc.quaternion.clone():new T.Quaternion().setFromAxisAngle(new V(0,1,0),yaw)
    return motion(.34,t=>{
       const u=returning?1-t:t,k=ramp(u)
       disc.position.lerpVectors(resting.position,typeof target==='function'?target():target,k)
       disc.position.y+=.084*Math.sin(Math.PI*k)
       // A record on the far side of the corner must clear the right
       // wall before coming forward. Start and end at its actual support.
       if(resting.position.z<.063){
          const x=disc.position.x,edge=Math.min(resting.position.x,.465)
          disc.position.x+=Math.max(0,edge-x)*(1-ramp(disc.position.z,.063,.10))
       }
       disc.quaternion.slerpQuaternions(resting.rotation,top,ramp(u,.25,.97))
       if(!returning&&t===1)disc.rotation.set(0,yaw,0,'YXZ')
    },[[0,()=>mediaSound(i,returning?'land':'pick')]])
 }
 async function feedRecord(i,b,record){
    const disc=slides[i].disc
    if(ports[LP]>=0){
       const start=disc.position.clone(),wait=new V(.33,.20,.18)
       const path=t=>disc.position.lerpVectors(start,wait,ramp(t))
       await motion(.31,record.handoff(.31/a.settings.active.speed,path))
       await ejectInternal(LP,true,undefined,true)
       record=null
    }
    const start=disc.position.toArray(),path=t=>vinyl.seat(i,start,t,b)
    const cues=[[0,'air',.8],[.69,()=>mediaSound(i,'insert',b,1,.42)],[.96,'doorClose']]
    if(vinyl.door()<.01)cues.push([0,'doorOpen'])
    await motion(1.29,record?record.handoff(1.29/a.settings.active.speed,path):path,cues)
 }
 async function pickRecord(g){
    const i=g.i,point=new V(),end=[]
    g.parked=doorGoal??vinyl.door()
    doorGoal=null
    g.plane=recordPlane(a.camera.position,a.touch)
    g.side=face(i)
    g.resting=floor.take(i)
    const target=()=>{
       const ray=a.pointer(g.x,g.y).ray
       g.plane.point(ray,point,landing(g,ray)==='rack'?diameter*.41:0)
       return point
    }
    if(g.pull){
       g.showing=project.visible
       await halt()
       remove(i)
       discSide='A'
       await motion(.94,t=>vinyl.unseat(i,target().toArray(end),t,g.side),
          [[0,'doorOpen'],[.23,()=>mediaSound(i,'eject',g.side,.8,.43)],[.46,'air',.73,.46]])
       g.destination='insert'
    }else if(g.resting){
       await liftRecord(i,g.resting,target,g.side)
    }else{
       await settle(i)
       await motion(.83,t=>{
          vinyl.hold(i,t,target().toArray(end))
       },[[0,()=>mediaSound(i,'pick')],[.26,'lid',.8,-.15],[.43,'slide',1,-.09]])
       carriedSleeve=-1
    }
 }
 async function dropRecord(g){
    const {i,record,object,resting,release}=g
    if(release==='insert'||g.pull&&release==='cancel'){
       doorGoal=null
       return feedRecord(i,g.side||'A',record)
    }
    doorGoal=g.parked
    if(release==='floor'){
       floor.drop(i,record.momentum())
    }else if(release==='cancel'&&resting){
       await liftRecord(i,resting,object.position.clone(),g.side,true)
       floor.restore(i,resting)
    }else{
       await settle(i,true)
       const from=object.position.toArray()
       await motion(.86,record.handoff(.86/a.settings.active.speed,t=>vinyl.hold(i,1-t,from),true),
          [[0,'air',.7],[.42,'slide',.73],[.65,'lid',.75,-.1],[.92,()=>mediaSound(i,'land')]])
    }
 }
 function grab(i,x,y,inserted=false){
    if(!content(i)||busy(i)||armed||i<10&&inserted!==(i===ports[LP]))return null
    const src=kind(i),pull=ports[src]===i
    const grip={i,x,y,startX:x,startY:y,release:null,stage:'lift',object:null,pull,guide:false}
    const ticket=++intent
    armed=grip;choose(i,true)
    start(src,async()=>{
       try{
          if(src===LP){
             grip.object=slides[i].disc
             await pickRecord(grip)
             grip.record=recordGrip(grip.object,spec.vinyl.disc,a.camera.position,a.reduced,grip.plane)
          }else{
             await settle(i)
             if(pull){
                if(!loose.pull(cardIndex(i)))return
                mediaSound(i,'eject');remove(i)
             }else{
                if(!loose.begin(cardIndex(i)))return
                mediaSound(i,'pick')
             }
             grip.object=loose.node(cardIndex(i))
          }
          grip.stage='held'
          await new Promise(resolve=>{grip.finish=resolve;if(grip.release)resolve()})
          grip.stage='release'
          const insert=grip.release==='insert'
          if(i>=10){
             if(insert&&ports[src]>=0)await ejectInternal(src,true)
             await loose.release(cardIndex(i),grip.release,grip.dropPoint,grip.flight)
          }else await dropRecord(grip)
          if(insert||pull&&grip.release==='cancel')mounted(i,grip.side||'A',ticket,src===LP&&!insert&&!grip.showing)
          else if(ticket===intent){
             if(loaded>=0)choose(loaded)
             else{browsing=false;project.hide();sync()}
          }
       }finally{if(armed===grip)armed=null}
    })
    return grip
 }
 function aim(i){return i<10?[.411,.125,-.061]:spec.hub[spec.cards[cardIndex(i)].kind].center}
 // The opening is a thin panel on the side. A circular screen-space zone
 // also accepted drops well outside the visible chassis at a shallow angle.
 const driveMouth=new T.Box3().setFromCenterAndSize(new V(...spec.vinyl.spindle.center),new V(.03,diameter,diameter))
 driveMouth.expandByScalar(a.touch?.016:.006)
 // The two vertical guide rails are also visible head-on. On a narrow
 // screen a fingertip can cover them without intersecting the side panel.
 const driveRails=new T.Box3(new V(.349,.039,-.016),new V(.401,.19,.008))
 const projection=a.project
 const deskEdge=viewport(a,()=>{}),foot=new V(),resting=new V()
 function trayAt(g){
    const ray=a.pointer(g.x,g.y).ray,d=(.399-ray.origin.y)/ray.direction.y
    return d>0?ray.at(d,new V()):new V(.339,.399,-.079)
 }
 function landing(g,ray){
    if(!g)return 'cancel'
    if(g.release)return g.release
    if(g.i<10){
       ray??=a.pointer(g.x,g.y).ray
       if(vinyl.hitRack(ray,.012))return 'rack'
       const door=ray.direction.x<0&&ray.intersectsBox(driveMouth)
       const rails=ray.direction.z<0&&ray.intersectsBox(driveRails)
       return door||rails?'insert':'floor'
    }
    if(g.guide)return 'insert'
    if(!g.pull&&Math.hypot(g.x-g.startX,g.y-g.startY)<8)return 'cancel'
    const p=trayAt(g)
    if(Math.abs(p.x-.33867)<.052&&Math.abs(p.z+.07887)<.094)return 'tray'
    const pc=projection([.33867,.399,-.07887],g.x)
    if(Math.hypot(g.x-pc[0],g.y-pc[1])<Math.max(30,.026*a.size[0]))return 'tray'
    return 'floor'
 }
 function release(g,cancel){
    if(g!==armed||g.release)return
    g.release=cancel?'cancel':landing(g)
    if(g.release==='tray')g.dropPoint=trayAt(g)
    if(g.i<10&&g.release==='insert')playVinyl('align')
    g.finish?.();a.invalidate()
 }
 function inZone(g){const goal=landing(g);return goal==='insert'||goal==='rack'}
 function handleButton(id,direction=1,press=true){
    if(id==='VP_Flip')return flip(false,id)
    if(id==='VP_Eject')return eject(LP,id)
    if(id==='idSticker')return idSticker.toggle()
    if(id==='label'){
       archive.close()
       fx.play('focus',{pan:.37})
       motionUI.open();return
    }
    if(id==='show'){if(loaded>=0)present(loaded);return}
    if(id==='speaker'||id==='K_Play'){
       if(id==='K_Play')hand.activate(id,1,true)
       return fx.toggle()
    }
    if(id==='K_Next'){
       hand.activate(id,1,true);return fx.next()
    }
    if(id==='K_Dial'){
       hand.turn(direction)
       const now=performance.now()*.001
       vinyl.volume(fx.adjust(direction),now)
       volumeUntil=now+1.17
       fx.play('dial',{rate:direction>0?1.06:.955})
       return
    }
    if(id==='Q_Knob1'||id==='Q_Knob2')return browse(id,direction,press)
    if(id==='Q_Knob3'){
       if(!press)return
       hand.activate(id,1,true);fx.play('confirm');return mount(selected)
    }
    if(id==='T_Confirm'){
       hand.activate(id,1,true);fx.play('confirm',{pan:.43})
    }
 }
 document.addEventListener('shot',e=>{
    props.subway.close();props.close();archive.close()
    if(e.detail!=='alpha'&&finder.inspecting)finder.close()
 })
 motionUI.input.addEventListener('input',e=>{if(!e.isComposing)fx.play('type')})
 motionUI.input.addEventListener('keydown',e=>{
    if(!e.isComposing&&e.key==='Enter'&&motionUI.input.value.trim())fx.play('dust')
 })
 document.addEventListener('keydown',e=>{
    if(e.target instanceof HTMLInputElement||e.defaultPrevented||motionUI.active)return
    if(archive.active&&!finder.inspecting&&!props.inspecting&&!pad.inspecting&&!paper.picked&&!armed){
      if(e.key==='Escape'){e.preventDefault();archive.close();return}
      const jump=({PageDown:260,PageUp:-260,ArrowDown:52,ArrowUp:-52,Home:-1e6,End:1e6})[e.key]
      if(jump){e.preventDefault();archive.reader.scroll(jump);return}
    }
    if(e.key==='Escape'){
      if(props.close())return
      if(finder.inspecting||finder.held){finder.close();return}
      if(paper.picked)paper.close()
      else if(paper.grabbed)paper.drop(true)
      else if(armed)release(armed,true)
      else if(idSticker.close()||props.subway.close()||hand.closeMusic())return
      else if(project.visible)project.hide()
    }
 })
 function dragFrame(g,dt){
    const ray=a.pointer(g.x,g.y).ray
    if(g.i<10){
       const goal=landing(g,ray)
       const surface=goal==='floor'?solids.surface(ray,g.object):Infinity
       g.record.drag(ray,dt,g.twist,goal==='rack',surface)
       if(g.destination!==goal){
          if(goal==='insert'&&g.parked<.9)playVinyl('doorOpen')
          if(g.destination==='insert'&&g.parked<.9)playVinyl('doorClose')
          g.destination=goal
          doorGoal=goal==='insert'?1:g.parked
       }
    }else{
       const t=(.175-ray.origin.z)/ray.direction.z,p=ray.at(t,new V())
       if(ray.direction.z>-.35||!Number.isFinite(p.x+p.y)){
          const n=a.camera.getWorldDirection(new V())
          ray.at(Math.max(.04,new V(.124,.19,.18).sub(ray.origin).dot(n)/ray.direction.dot(n)),p)
       }
       p.x=clip(p.x,-.335,.6);p.y=clip(p.y,.004,.68);p.z=clip(p.z,.118,.32)
       if(a.pose==='tray'||a.pose==='floor'){
          const level=a.pose==='tray'?.465:.04
          const distance=(level-ray.origin.y)/ray.direction.y
          if(distance>0&&Number.isFinite(distance))ray.at(distance,p)
       }
       const mode=landing(g)
       if(mode==='floor'){
          const distance=solids.surface(ray,g.object)
          if(Number.isFinite(distance))ray.at(Math.max(.01,distance-.029),p)
       }
       if(mode==='floor'&&(a.pose==='home'||a.pose==='floor')){
          // Leave room for the fall beneath a stationary grip. In a steep
          // shot its projection can otherwise land under the view controls.
          const floor=foot.copy(p).setY(-.0205)
          const [u,v]=a.project(floor),[w,h]=a.size
          if(v>h-(u>w*.18&&u<w*.82?96:36)||u<42||u>w-42){
             deskEdge.contain(floor,resting,.021,true)
             p.x=floor.x;p.z=floor.z
          }
       }
       loose.drag(cardIndex(g.i),p,mode,g.twist)
    }
 }
 function frame(now,dt){
   solids.before()
   fx.vibrations()
   let redraw=false
   for(const act of actions){
      const t=clip((now-act.t0)/act.ms,0,1)
      act.frame(t);redraw=true
      if(t>=1){actions.delete(act);act.resolve()}
   }
   if(armed?.stage==='held'&&!armed.release){dragFrame(armed,dt);redraw=true}
   if(doorGoal!==null){
      const value=T.MathUtils.damp(vinyl.door(),doorGoal,13,dt)
      const done=a.reduced||Math.abs(value-doorGoal)<.002
      vinyl.door(done?doorGoal:value)
      if(done)doorGoal=null
      redraw=true
   }
   const rate=a.settings.active.speed
   if(floor.frame(dt)){
      if(floor.has(selected))syncFace()
      redraw=true
   }
   if(loose.tick(now*.001,Math.min(.12,dt*rate)))redraw=true
   if(pad.tick(dt))redraw=true
   if(stand.tick(dt))redraw=true
   if(idSticker.tick(now,dt))redraw=true
   if(props.tick(now,dt))redraw=true
   if(finder.tick(now,dt))redraw=true
   if(paper.frame(now))redraw=true
   const actors=bodies()
   lead.prepare()
   if(solids.step(actors,dt,a.reduced))redraw=true
   if(lead.tick(now*.001,dt))redraw=true
   if(vinyl.tick(now*.001))redraw=true
   paper.shadows()
   floor.shadows()
   shadows.frame()
   hand.setPlaying(fx.on,fx.trackName)
   for(let i=0;i<sleeves.length;i++){
      const inserted=i===ports[LP],spring=sleeves[i]
      if(i===carriedSleeve||inserted&&jobs.has(LP)&&!spring.height)continue
      slides[i].caseOnly=inserted||floor.has(i)||armed?.i===i
      const hint=preview?.slot===i&&!(inserted&&jobs.has(LP))&&armed?.i!==i
      const pointed=!preview&&!jobs.has(LP)&&!inserted&&(i===hover||hover<0&&browsing&&i===selected)
      const returning=armed?.i===i&&armed.stage==='held'&&armed.destination==='rack'
      // Close a receiving sleeve before resuming a directory preview.
      const lift=returning?.89:slides[i].receiving?0:hint?1.10:pointed?1:0
      if(spring.step(lift,dt,a.reduced)){
         vinyl.highlight(i,spring.height,a.camera,returning)
         redraw=true
      }
   }
   if(!jobs.has(LP)||armed?.i<10&&!armed.pull&&armed.release!=='insert'){
      if(ports[LP]>=0&&loaded===ports[LP]&&!a.reduced){
         progress=Math.min(1,progress+dt/68)
         angle=(angle+dt*PI*1.1)%(2*PI)
         vinyl.read(ports[LP],angle,progress);redraw=true
      }
   }
   const pending=project.visible&&!preview&&dispatching?.item
   const target=pending?pending.slot:selected
   const moving=!!pending||busy(selected)&&browsing
   if(motionUI.tick(now,dt,{loaded,side:side(),hover:preview?.slot??hover,hoverSide:preview?(preview.side?'B':'A'):hover>=0?face(hover):null,
      selected:target,previewSide:displayedSide(target),progress,moving,browsing:browsing||!!pending,content}))redraw=true
   if(fx.tick(now,dt,vinyl.levels,lead.plugged)||now*.001<volumeUntil)redraw=true
   if(now-feedback<326&&!a.reduced){
      const t=Math.max(0,(now-feedback)/326),total=a.settings.active.shake
      const impact=Math.exp(-7*t)*Math.sin(29*t)*total
      a.root.position.set(.0018*impact,-.0032*impact,0);redraw=true
   }else if(a.root.position.lengthSq()>0){a.root.position.set(0,0,0);redraw=true}
   if(project.frame(now,dt,!!paper.picked||pad.inspecting||props.inspecting||finder.inspecting))redraw=true
   return redraw
 }
 sync()
 return {hand,fx,idSticker,stand,raised:solids.raised,props,archive,finder,pad,paper,vinyl,lead,loose,floor,cardIndex,motionUI,project,landing,frame,mount,eject,flip,grab,release,inZone,aim,handleButton,hideCard:project.hide,content,busy,
  get ports(){return ports.slice()},get loaded(){return loaded},get side(){return side()},get pending(){return !!jobs.size},get grip(){return armed},
  previewWork,closeCaptions,get chosen(){return selected},hover(i){
     if(preview)return
     const next=i>=0&&content(i)&&!busy(i)&&ports[kind(i)]!==i?i:-1
     if(next===hover)return
     hover=next;loose.hover(cardIndex(hover))
     if(hover>=0)mediaSound(hover,'hover')
  },
  motionFinished(){return Promise.all([...jobs.values()])}}
}
