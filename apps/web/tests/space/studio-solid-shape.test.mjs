import assert from 'node:assert/strict'
import test from 'node:test'
import {Box3,Group,Mesh,PlaneGeometry,Ray,Vector3} from 'three'
import assembly from '../../studio/assembly.json' with {type:'json'}
import {createSTR} from '../../studio/Bass/str.mjs'
import {createSugi} from '../../studio/Sugi/sugi.mjs'
import {createStand} from '../../studio/Bass/stand.mjs'
import {DISPLAY} from '../../studio/Bass/placement.mjs'
import {measure} from '../../studio/Bass/profile.mjs'
import {createAlpha,alphaNodes} from '../../studio/Camera/alpha.mjs'
import {solidShape,contactSpan,supportRise,surfaceHit,sweepHit} from '../../studio/Web/solid-shape.mjs'

const close=(a,b,tolerance=1e-9)=>assert.ok(Math.abs(a-b)<tolerance,`${a} differs from ${b}`)
const directions={up:[0,1,0],down:[0,-1,0],left:[-1,0,0],right:[1,0,0],front:[0,0,1],back:[0,0,-1]}
const flat=-Math.PI/2
function probe(x,y,z,size=.01){
  const o=new Group()
  o.position.set(x,y,z)
  o.rotation.x=flat
  o.scale.setScalar(size)
  return solidShape('paper0',o)
}
function exits(a,b,margin=0){
  const span=contactSpan(a,b,margin)
  assert.ok(span,'Expected a material overlap')
  const reverse=contactSpan(b,a,margin)
  close(span.up,reverse.down)
  close(span.left,reverse.right)
  close(span.front,reverse.back)
  for(const [name,dir] of Object.entries(directions)){
    const distance=span[name]
    assert.ok(distance>0&&Number.isFinite(distance),name)
    a.shift(...dir.map(n=>n*distance))
    assert.equal(contactSpan(a,b,margin),null,'Still interpenetrating after '+name)
    a.shift(...dir.map(n=>-n*Math.min(1e-7,distance/2)))
    assert.ok(contactSpan(a,b,margin),'Unnecessary gap after '+name)
    a.sync()
  }
}

test('world frames, parent scale and a temporary displacement leave the render node alone',()=>{
  const dock=new Group(),journal=new Group()
  dock.position.set(.475,-.022,.031)
  dock.rotation.y=-.115
  dock.scale.setScalar(.82)
  dock.add(journal)
  const shadow=new Mesh(new PlaneGeometry(5,5))
  shadow.name='Archive contact'
  journal.add(shadow)
  const shape=solidShape('journal',journal),box=shape.bounds
  close(box.max.y,dock.position.y+.01956*.82)
  const previous=box.clone(),matrix=journal.matrixWorld.clone()
  shape.shift(.123,-.1,.2).shift(-.1,.1,.1)
  close(box.min.x,previous.min.x+.023)
  close(box.max.z,previous.max.z+.3)
  assert.ok(journal.matrixWorld.equals(matrix))
  assert.equal(shape.sync().bounds,box)
  assert.ok(box.equals(previous))
  dock.position.y+=.011
  close(shape.sync().bounds.max.y,previous.max.y+.011)
})

test('a book supports a flat object at the cover, its raised wire and the thin bookmark independently',()=>{
  const book=solidShape('journal',new Group())
  for(const [x,z,height] of [[0,0,.0156],[-.0612,0,.01956],[.043,0,.016],[-.033,.096,.0045]]){
    const tip=probe(x,.2,z)
    close(supportRise(tip,book),height-tip.bounds.min.y)
    assert.equal(contactSpan(tip,book),null)
    tip.shift(0,supportRise(tip,book),0)
    close(supportRise(tip,book),0)
    assert.equal(contactSpan(tip,book),null)
    tip.shift(0,-.000002,0)
    close(contactSpan(tip,book).up,.000002)
  }
  assert.equal(supportRise(probe(.02,0,.094),book),-Infinity)
  for(const [name,height] of [['Archive_drive',.02365],['Archive_recorder',.0276]]){
    const variant=new Group()
    variant.name=name
    close(solidShape('journal',variant).bounds.max.y,height)
  }
})

for(const [id,make] of [['bass',createSTR],['sugi',createSugi]]){
  test(id+' lands on DEV LOG with its real rear hardware and leaves the neck cutouts open',()=>{
    const {instrument}=make()
    const profile=measure(instrument)
    instrument.rotation.x=profile.flat
    instrument.scale.setScalar(DISPLAY)
    instrument.position.set(0,.05,.057)
    const bass=solidShape(id,instrument)
    const book=solidShape('journal',new Group())
    const actual=new Box3().setFromObject(instrument,true)
    close(bass.bounds.min.y,actual.min.y,.00018)
    const rise=supportRise(bass,book)
    close(rise,.0156-actual.min.y,.00018)
    assert.ok(rise<0)
    instrument.position.y+=rise-.0005
    bass.sync()
    close(contactSpan(bass,book).up,.0005)
    exits(bass,book)
    const left=probe(-.012,0,-.018)
    assert.ok(left.bounds.max.x>bass.bounds.min.x)
    assert.equal(supportRise(left,bass),-Infinity)
    assert.ok(Number.isFinite(supportRise(probe(0,0,-.018),bass)))
  })
}

test('a hinged stand allows passage between the rails and tracks the moving upper pad',()=>{
  const {stand,hinge}=createStand('bass',true)
  const rack=solidShape('bassStand',stand)
  const tip=probe(0,0,.013)
  assert.equal(supportRise(tip,rack),-Infinity)
  assert.ok(Number.isFinite(supportRise(probe(.0313,0,.013),rack)))
  const before=rack.bounds.max.y
  hinge.rotation.x=.21
  rack.sync()
  assert.notEqual(rack.bounds.max.y,before)
  close(rack.bounds.min.y,-.00008)
  const foot=probe(-.0313,.00361,0)
  // The nearest exit is at this rail, not beyond the opposing foot.
  close(contactSpan(foot,rack).right,.00369+.00038)
  exits(foot,rack)
})

test('tilted vinyl touches at its rim instead of lifting the whole table footprint',()=>{
  const disc=new Group()
  const radius=assembly.vinyl.disc.diameter/2
  disc.rotation.z=Math.PI/2
  const record=solidShape('vinyl0',disc)
  assert.equal(supportRise(probe(radius*.8,0,radius*.8),record),-Infinity)
  const card=probe(0,.02,0)
  close(supportRise(card,record),assembly.vinyl.disc.thickness/2-card.bounds.min.y)
  disc.rotation.z=Math.PI/3
  record.sync()
  const high=supportRise(probe(-.03,0,0),record),low=supportRise(probe(.03,0,0),record)
  close(high-low,.06/Math.sqrt(3))
  assert.ok(high<record.bounds.max.y-.008)
  exits(record,solidShape('vinyl5',new Group()),.00016)
})

test('SD corner and each distinct baked USB heading retain their thinner plug',()=>{
  for(const card of assembly.cards){
    const node=new Group()
    node.rotation.y=-card.angle*Math.PI/180
    const medium=solidShape(card.node.slice(6).toLowerCase(),node)
    if(card.kind==='sd'){
      close(medium.bounds.max.x,.012)
      assert.equal(supportRise(probe(.011,0,-.0155),medium),-Infinity)
      assert.ok(Number.isFinite(supportRise(probe(-.011,0,-.0155),medium)))
    }else{
      const tip=probe(0,.02,-.018)
      close(supportRise(tip,medium),.0012-tip.bounds.min.y)
      assert.equal(supportRise(probe(.006,0,-.018),medium),-Infinity)
      close(medium.bounds.max.z,.01982)
      exits(medium,solidShape('sd1',new Group()),.0001)
    }
  }
})

test('a sheet only contributes its stack pitch, even when yawed, and remains stable with clearance',()=>{
  const a=new Group(),b=new Group()
  a.rotation.set(flat,.7,0,'YXZ')
  b.rotation.set(flat,-.1,0,'YXZ')
  const p=solidShape('paper7',a),q=solidShape('paper2',b)
  close(supportRise(p,q),.00032)
  exits(p,q,.00007)
  a.position.y=.00032
  assert.equal(contactSpan(p.sync(),q),null)
  close(contactSpan(p,q,.00007).up,.00007)
  const mesh=new Mesh(new PlaneGeometry(.076,.038,16,14))
  mesh.rotation.x=flat
  const flutter=solidShape('paper3',mesh)
  const attr=mesh.geometry.attributes.position
  attr.setZ(0,.003)
  attr.needsUpdate=true
  close(flutter.sync().bounds.max.y,.003)
  attr.setZ(0,0)
  attr.needsUpdate=true
  close(flutter.sync().bounds.max.y,.00016)
})

test('camera clearance follows the real extending lens and open monitor, excluding the wrist loop',()=>{
  const camera=createAlpha(),nodes=alphaNodes(camera)
  const finder=solidShape('finder',camera)
  assert.ok(finder.bounds.max.x<.07)
  const end=finder.bounds.max.z
  nodes.Barrel.position.z+=.0078
  close(finder.sync().bounds.max.z,end+.0078)
  nodes.ScreenHinge.rotation.y-=Math.PI
  finder.sync()
  assert.ok(finder.bounds.max.x>.128)
  assert.equal(supportRise(probe(.06,0,.09),finder),-Infinity)
  assert.ok(Number.isFinite(supportRise(probe(.013,0,.1),finder)))
})

test('controller sticks, headset opening and plug shaft stay separate from the body and soft lead',()=>{
  const gamepad=new Group(),stick=new Group()
  gamepad.scale.setScalar(.001)
  stick.name='Pad_LeftStick';stick.position.set(-42,12.5,-21)
  gamepad.add(stick)
  const controller=solidShape('pad',gamepad)
  close(controller.bounds.max.y,.0277)
  stick.position.y-=2
  close(controller.sync().bounds.max.y,.0257)
  assert.equal(supportRise(probe(0,0,.045),controller),-Infinity)
  const cans=solidShape('headset',new Group())
  assert.equal(contactSpan(probe(0,-.135,0),cans),null)
  assert.ok(contactSpan(probe(-.009,-.141,.069),cans))
  const plug=new Group(),[x,,z]=assembly.headphones.directionsGLB.jackAxis
  plug.rotation.y=Math.atan2(z,x)
  const shaft=solidShape('jack',plug)
  close(shaft.bounds.max.x,.0474)
  for(const [x,r] of [[.016,.0048],[.045,.00175]]){
    const p=probe(x,0,0)
    close(supportRise(p,shaft),r-p.bounds.min.y)
  }
})

test('surface rays pick the first exposed section including the binding and open gaps',()=>{
  const book=solidShape('journal',new Group())
  const ray=new Ray(new Vector3(0,.2,0),new Vector3(0,-1,0))
  close(surfaceHit(book,ray),.2-.0156)
  ray.origin.x=-.0612
  close(surfaceHit(book,ray),.2-.01956)
  book.shift(0,.011,0)
  close(surfaceHit(book,ray),.2-.01956-.011)
  book.sync()
  // A ray leaving the book crosses overlapping sections before the outer edge.
  ray.origin.set(0,.00978,0)
  ray.direction.set(-1,0,0)
  close(surfaceHit(book,ray),.07098)
  ray.origin.set(0,.2,0)
  assert.equal(surfaceHit(book,ray),Infinity)
  ray.direction.set(0,1,0)
  assert.equal(surfaceHit(book,ray),Infinity)
  ray.direction.set(0,-1,0)
  ray.origin.z=.013
  const rack=solidShape('bassStand',createStand('bass',true).stand)
  assert.equal(surfaceHit(rack,ray),Infinity)
  ray.origin.x=.0313
  close(surfaceHit(rack,ray),.2-.0073)
})

test('surface rays respect the oriented vinyl face and circular rim',()=>{
  const disc=new Group()
  disc.position.set(.08,.19,-.02)
  disc.rotation.set(.36,.1,.92)
  const record=solidShape('vinyl2',disc)
  const n=new Vector3(1,0,0).applyQuaternion(disc.quaternion)
  const ray=new Ray(disc.position.clone().addScaledVector(n,.4),n.clone().negate())
  close(surfaceHit(record,ray),.4-assembly.vinyl.disc.thickness/2)
  ray.origin.add(new Vector3(0,.045,.045).applyQuaternion(disc.quaternion))
  assert.equal(surfaceHit(record,ray),Infinity)
})

test('continuous cast catches a thin sheet crossing a second sheet within a single throw',()=>{
  const a=probe(0,.1,0,1),b=probe(0,0,0,1)
  const delta=new Vector3(.021,-.3,-.013),gap=.00012
  const hit=sweepHit(a,b,delta,gap)
  close(hit.time,(.1-.00032-gap)/.3)
  close(hit.normal.y,1)
  close(hit.normal.length(),1)
  assert.ok(hit.normal.dot(delta)<0)
  const reverse=sweepHit(b,a,delta.clone().negate(),gap)
  close(reverse.time,hit.time)
  close(reverse.normal.dot(hit.normal),-1)
  a.shift(...delta.clone().multiplyScalar(hit.time).toArray())
  assert.equal(contactSpan(a,b,gap),null)
  a.shift(0,-.000001,0)
  assert.ok(contactSpan(a,b,gap))
  a.sync().shift(...delta.toArray())
  assert.equal(contactSpan(a,b,gap),null)
  // The returned normal remains valid across other calls and the sweep is read-only.
  close(hit.normal.y,1)
  close(b.bounds.max.y,.00016)
  close(delta.y,-.3)
})

test('a cast ignores grazing, rest, separating faces and an initially overlapping compound',()=>{
  const down=new Vector3(0,-.2,0),slide=new Vector3(.3,0,0)
  const paper=probe(0,0,0,1),moving=probe(-.16,.00032,0,1)
  assert.equal(sweepHit(moving,paper,slide),null)
  moving.shift(0,-.000001,0)
  close(sweepHit(moving,paper,slide).time,(.16-.076)/.3)
  const resting=probe(0,.00032,0,1)
  close(sweepHit(resting,paper,down).time,0)
  assert.equal(sweepHit(resting,paper,down.clone().negate()),null)
  assert.equal(sweepHit(resting,paper,new Vector3()),null)
  assert.equal(sweepHit(probe(0,.10032,0,1),paper,new Vector3(0,-.099,0)),null)
  close(sweepHit(probe(0,.10032,0,1),paper,new Vector3(0,-.1,0)).time,1)
  const book=solidShape('journal',new Group())
  assert.equal(sweepHit(probe(0,.008,0),book,slide),null)
  const rim=probe(-.0612,.15,0)
  const first=sweepHit(rim,book,down)
  close(first.time,(rim.bounds.min.y-.01956)/.2)
})

test('two skew paper edges meet along the edge cross product, before either face can pass',()=>{
  const a=new Group(),b=new Group()
  a.rotation.set(.4,.7,.6)
  const x=new Vector3(1,0,0)
  const n=x.clone().cross(x.clone().applyQuaternion(a.quaternion)).normalize()
  const edge=(q,dir)=>{
    const local=dir.clone().applyQuaternion(q.clone().invert())
    return new Vector3(0,.019*Math.sign(local.y),.00016*Math.sign(local.z)).applyQuaternion(q)
  }
  a.position.copy(edge(b.quaternion,n)).sub(edge(a.quaternion,n.clone().negate())).addScaledVector(n,.02)
  const p=solidShape('paper0',a),q=solidShape('paper1',b),delta=n.clone().multiplyScalar(-.06)
  const hit=sweepHit(p,q,delta)
  close(hit.time,1/3)
  close(hit.normal.dot(n),1)
  assert.ok(hit.normal.dot(delta)<0)
  p.shift(...delta.clone().multiplyScalar(hit.time).toArray())
  assert.equal(contactSpan(p,q),null)
  p.shift(...n.clone().multiplyScalar(-.000001).toArray())
  assert.ok(contactSpan(p,q))
})
