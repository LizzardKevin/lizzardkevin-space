import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,Ray,Vector3} from 'three'
import {createAlpha} from '../../studio/Camera/alpha.mjs'
import {DISPLAY} from '../../studio/Bass/placement.mjs'
import {deskContacts} from '../../studio/Web/desk-contacts.mjs'
import {contactSpan,solidShape,supportRise} from '../../studio/Web/solid-shape.mjs'

const floor=-.022, noWire={support:()=>0},dt=1/60
function item(id){
  const o=id==='finder'?createAlpha():new Group()
  if(id==='bass'||id==='sugi'){
    o.scale.setScalar(DISPLAY)
    o.rotation.x=-Math.PI/2
  }else if(id==='pad')o.scale.setScalar(.001)
  else if(id.startsWith('vinyl'))o.rotation.z=Math.PI/2
  else if(id.startsWith('paper'))o.rotation.x=-Math.PI/2
  const geometry=solidShape(id,o)
  const c=geometry.bounds.getCenter(new Vector3())
  o.position.set(.51-c.x,floor-geometry.bounds.min.y,.12-c.z)
  if(id==='bass'||id==='sugi')o.position.z=.12+.06*DISPLAY
  return {id,object:o,geometry:geometry.sync(),held:false,moving:false,fixed:false}
}
function check(a,b){
  const collision=contactSpan(a.geometry.sync(),b.geometry.sync())
  assert.equal(collision,null,a.id+' passed through '+b.id+' by '+collision?.up+' m')
}
const types=['journal','pad','finder','bass','sugi','vinyl1','sd1','usb1','usb2','usb3','paper0']
test('every pair of loose solids falls onto the first surface, including rapid releases in both orders',()=>{
  for(const base of types)for(const top of types){
    if(base===top)continue
    const lower=item(base),upper=item(top),engine=deskContacts(noWire)
    const y=upper.object.position.y
    const clearance=supportRise(upper.geometry,lower.geometry)
    upper.held=true
    upper.object.position.y=y+.19
    const entries=[upper,lower]
    engine.step(entries,dt)
    upper.held=false;upper.moving=true
    for(const h of [.143,.109,.061,.018,0]){
      engine.before()
      upper.object.position.y=y+h
      engine.step(entries,dt)
      check(upper,lower)
    }
    upper.moving=false
    for(let j=0;j<12;j++){
      engine.before();engine.step(entries,dt)
      check(upper,lower)
    }
    // A thin SD can fit beneath the raised centre of a controller.
    if(clearance>0)assert.ok(upper.object.position.y>y+.00011,'No support between '+top+' and '+base)
    else assert.ok(Math.abs(upper.object.position.y-y)<.00025,'Floating above a gap between '+top+' and '+base)
  }
})

test('lifting the lower object leaves the upper one falling under gravity',()=>{
  const book=item('journal'),disc=item('vinyl0'),engine=deskContacts(noWire),p=disc.object.position
  const ground=p.y
  engine.step([book,disc],dt)
  const raised=p.y
  assert.ok(raised-ground>.014)
  for(let k=0;k<75;k++){
    engine.before()
    engine.step([book,disc],dt)
    assert.ok(Math.abs(raised-p.y)<.000002,'contact drifted at '+k)
  }
  engine.before();book.object.position.x+=.226;book.held=true
  engine.step([book,disc],dt)
  assert.ok(p.y>ground&&p.y<raised)
  for(let i=0;i<14;i++){engine.before();engine.step([book,disc],dt)}
  assert.ok(Math.abs(p.y-ground)<1e-6)
})

test('lifting a support carries its stack until it slides clear, without passing through the load',()=>{
  const book=item('journal'),record=item('vinyl3'),card=item('sd1')
  const all=[book,record,card],engine=deskContacts(noWire)
  engine.step(all,dt)
  const first=card.object.position.y
  for(let i=0;i<12;i++){
    engine.before()
    book.held=true;book.lifting=true
    book.object.position.y+=.004
    book.object.position.z+=.008
    book.object.rotation.z=.009*i
    engine.step(all,dt)
    check(book,record);check(card,record);check(book,card)
    assert.ok(card.object.position.y>first+.004*i,'A raised book swallowed the card')
    assert.ok(card.geometry.bounds.min.y>=record.geometry.bounds.max.y,'The upper card slipped under the disc')
  }
  const high=card.object.position.y
  assert.ok(Math.abs(card.object.position.z-record.object.position.z)<.001)
  assert.ok(Math.abs(record.object.position.z-book.object.position.z)<.008)
  engine.before();book.lifting=false;book.object.position.x+=.24
  engine.step(all,dt)
  assert.ok(card.object.position.y<high&&card.object.position.y>first)
  for(let i=0;i<30;i++){engine.before();engine.step(all,dt);check(card,record)}
  assert.ok(card.object.position.y<floor+.006)
})

test('the book can dissolve for reading and return below the card',()=>{
  const book=item('journal'),card=item('sd1'),engine=deskContacts(noWire)
  engine.step([book,card],dt)
  for(let i=0;i<30;i++){engine.before();engine.step([card],dt)}
  assert.ok(card.object.position.y<floor+.002)
  engine.before();engine.step([book,card],dt)
  for(let i=0;i<28;i++){
    engine.before();book.object.position.y=floor+(i%2===0?.006:0)
    engine.step([book,card],dt)
    check(book,card)
    assert.ok(card.object.position.y>book.object.position.y+.016)
  }
})

test('a rim alone slips clear of a book, a supported centre stays on its cover',()=>{
  const book=item('journal'),disc=item('vinyl5'),engine=deskContacts(noWire)
  const p=disc.object.position
  p.x+=.097
  const x=p.x,y=p.y
  for(let i=0;i<110;i++){
    engine.before()
    engine.step([book,disc],dt)
    check(book,disc)
  }
  assert.ok(p.x>x+.012,'The rim must not hover over the table')
  assert.ok(Math.abs(p.y-y)<1e-6)
})

test('a thrown SD card cannot skip a sheet or a record in one slow frame',()=>{
  for(const base of ['paper1','vinyl5','usb1','journal']){
    const lower=item(base),upper=item('sd1'),engine=deskContacts(noWire)
    lower.object.position.y+=.08;lower.fixed=true
    const p=upper.object.position
    upper.held=true;p.y+=.14
    engine.step([lower,upper],.06)
    engine.before()
    p.y-=.14
    engine.step([lower,upper],.06)
    assert.ok(p.y>floor+.08,'missed '+base)
    check(lower,upper)
  }
})

test('translations respect a rotated scaled parent and user input after a contact',()=>{
  const parent=new Group(),disc=item('vinyl3'),book=item('journal'),engine=deskContacts(noWire)
  parent.rotation.y=-.34;parent.scale.setScalar(.82)
  parent.position.set(.18,floor,-.09)
  parent.attach(book.object)
  parent.attach(disc.object)
  const all=[book,disc]
  engine.step(all,dt)
  check(book,disc)
  assert.ok(disc.geometry.bounds.min.y>floor+.015)
  const ray=new Ray(new Vector3(.51,.12,.12),new Vector3(0,-1,0))
  assert.ok(engine.surface(ray,disc.object)>0)
  assert.ok(engine.surface(ray,book.object)<engine.surface(ray,disc.object))
  const next=disc.object.position.clone().setX(.13)
  disc.object.position.copy(next)
  engine.before()
  assert.deepEqual(disc.object.position,next)
})

test('the wire supports one layer, then a record and an SD on top, with no ratchet',()=>{
  const book=item('journal'),disc=item('vinyl2'),sd=item('sd1')
  const engine=deskContacts({support:object=>object===book.object?0.004:0})
  for(const [body,h] of [[disc,.085],[sd,.17]]){
    body.held=true;body.object.position.y+=h
  }
  engine.step([book,disc,sd],dt)
  for(let frame=0;frame<100;frame++){
    engine.before()
    if(!frame){
      disc.held=false;disc.object.position.y-=.085
      sd.held=false;sd.object.position.y-=.17
    }
    engine.step([book,disc,sd],dt)
    assert.ok(Math.abs(book.object.position.y-floor-.004)<1e-6)
    check(book,disc);check(book,sd);check(disc,sd)
    assert.ok(sd.object.position.y>floor+.022&&sd.object.position.y<floor+.028)
  }
})
