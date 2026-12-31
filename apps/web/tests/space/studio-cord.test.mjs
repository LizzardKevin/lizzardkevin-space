import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { BoxGeometry, Mesh, Object3D, PlaneGeometry, Quaternion, Vector3 as V } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { webPath } from "../helpers/projectPaths.mjs";
import assembly from "../../studio/assembly.json" with { type: "json" };
import { bindLead } from "../../studio/Headphones/Source/lead.mjs";
import { deskContact } from "../../studio/Headphones/Source/desk-contact.mjs";
import { deskContacts } from "../../studio/Web/desk-contacts.mjs";
import { createSTR } from "../../studio/Bass/str.mjs";
import { createSugi } from "../../studio/Sugi/sugi.mjs";
import { createStand } from "../../studio/Bass/stand.mjs";

const loader = new GLTFLoader().register(() => ({ name:"geometry", loadTexture:async () => null }));
const bytes = readFileSync(webPath("studio/models/SPACE-B.glb"));
const { scene } = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset+bytes.length), "");
const part = name => scene.getObjectByName(name).clone();
const floor = assembly.cable.groundZMM / 1000, radius = assembly.cable.radiusMM / 1000;
const record = () => {
  const disc = part(assembly.vinyl.discs[0].node);
  disc.rotation.z = Math.PI/2;
  return disc;
};
function fixture(){
  const root = new Object3D(), props = [];
  const pad = {root:new Object3D(), cableActive:false};
  const finder = {root:new Object3D(), cableActive:false, nodes:{Barrel:new Object3D(), ScreenTilt:new Object3D()}};
  const names={STR_TE548_499:"bass",Sugi_NB5E_DK_Wraith_Fire:"sugi",T_Print_0:"paper0",VD_Disc_01:"vinyl0",Archive_book:"journal"};
  const extras = () => props.map(object => ({ object, moving:true, held:false,
    id:names[object.name]??(object.name.startsWith("Carry_")?object.name.slice(6).toLowerCase():object.name) }));
  return {root, props, pad, finder, extras};
}
function rig(){
  const {root, props, pad, finder, extras} = fixture();
  root.add(part(assembly.headphones.root));
  const lead = bindLead(root,assembly.headphones);
  lead.collideWith(pad,finder,extras);
  let time = 0;
  const advance = (count=1) => {
    for(let i=0;i<count;i++) lead.tick(time+=1/60,1/60);
  };
  return {lead,props,advance};
}

test("cord contacts use the local solid of every loose medium, instrument, stand and printed sheet", () => {
  const {root,props,pad,finder,extras} = fixture();
  const desk = deskContact(root,pad,finder,floor,radius,extras);
  root.position.set(.013,-.002,.018);
  root.rotation.y = -.32;
  const tip = new V(.35,.16,.2);
  function move(point){
    const line = Array.from({length:5},()=>point.clone());
    desk.sample(line,tip,false);
    desk.pose(1);
    desk.links(line,line.map(p=>p.clone()),radius,true);
    return line[2];
  }
  const print = new Mesh(new PlaneGeometry(.076,.038));
  print.name = "T_Print_0";
  const book = new Mesh(new BoxGeometry(.124,.016,.170));
  book.name = "Archive_book";
  const probes = [
    ...assembly.cards.map(c=>[part(c.node),new V(0,c.sizeMM[2]/2000,0)]),
    [record(),new V(0,.00092,.024)], [print,new V(0,0,.0002)], [book,new V(.02,.016,0)],
    ...[createSTR(),createSugi()].map(({instrument})=>[instrument,new V(0,.03,.009)]),
    ...["bass","sugi"].map(id=>[createStand(id,true).stand,new V(.0313,.007,0)])
  ];
  for(const [object,probe] of probes){
    object.position.set(-.16,.077,.13);
    props.splice(0,props.length,object);
    const point = root.worldToLocal(object.position.clone().add(probe));
    const hit = move(point);
    assert.ok(hit.distanceTo(point)>radius*.8,object.name+" must push the strand clear");
    assert.ok(desk.takeImpact()>0);
    if(object.name.startsWith("VD_Disc_")||object.name.startsWith("STR_")||object.name.startsWith("Sugi_")){
      const free = root.worldToLocal(object.position.clone().add(
        object.name.startsWith("VD_") ? new V(.052,.0009,.052) : new V(.03,.167,0)));
      assert.ok(move(free).equals(free),"keep the corners of a disc and the space alongside the neck empty");
    }
    object.visible=false;
    assert.ok(move(point).equals(point),object.name+" cannot leave a ghost contact");
  }
});

test("a fast plug throw cannot tunnel through a record face",()=>{
  const {root,props,pad,finder,extras} = fixture();
  const desk = deskContact(root,pad,finder,floor,radius,extras);
  const disc = record();
  disc.position.set(0,0,0);
  props.push(disc);
  const axis = new V(1,0,0), from = new V(.025,.013,0), to = new V(.026,-.008,0);
  desk.sample([from],from,false);
  desk.pose(1);
  const velocity=new V(.12,-2.54,0);
  assert.ok(desk.sweepPlug(from,axis,to,axis,velocity)>0);
  assert.ok(to.y>=.00092+.0048 && to.y<.008);
  assert.ok(velocity.y>0 && velocity.y<1 && Math.abs(velocity.x-.12)<1e-8);
});

test("a thin SD card and a pulled strand cannot cross between simulation samples",()=>{
  const {root,props,pad,finder,extras}=fixture();
  const desk=deskContact(root,pad,finder,floor,radius,extras);
  const card=part(assembly.cards[0].node);
  props.push(card);
  card.position.set(-.08,.076,.12);
  const line=Array.from({length:5},()=>new V(-.08,.084,.12));
  const prev=line.map(p=>p.clone());
  const tip=new V(.4,.02,.25);
  desk.sample(line,tip,true);
  desk.pose(1);
  line[2].y-=.015;
  desk.links(line,prev,radius,true);
  assert.ok(line[2].y>=card.position.y+.00105+radius,"dragging a strand should hit the top of the card");
  card.position.y+=.06;
  assert.ok(desk.sample(line,tip,true));
  desk.advance(1,1,line,prev,radius,tip,new V(0,0,-1),false);
  desk.links(line,prev,radius,true);
  assert.ok(line[2].y>=card.position.y+.00105+radius,"a rising card must lift the strand");
});

test("a record settles on a grounded loop without lifting the loop through its face",()=>{
  const {lead,props,advance} = rig();
  const disc=record();
  props.push(disc);
  const contacts=deskContacts(lead),actors=[{id:"vinyl0",object:disc}];
  const rest=lead.points.map(p=>p.clone());
  advance(3);
  assert.deepEqual(lead.points,rest,"a distant prop must leave authored slack alone");
  const base=floor+.00092;
  disc.position.copy(rest[42]).setY(base);
  let height;
  for(let i=0;i<48;i++){
    contacts.before();
    lead.prepare();
    contacts.step(actors,1/60);
    const lift=disc.position.y-base;
    assert.ok(lift>=2*radius && lift<.0051,"the resting strand supports the record by one cable diameter");
    height??=lift;
    assert.ok(Math.abs(lift-height)<1e-7,"sub-millimetre movement of the solved line cannot move the record");
    advance();
    const under=lead.points.filter(p=>Math.hypot(p.x-disc.position.x,p.z-disc.position.z)<.050);
    assert.ok(under.length>8 && under.every(p=>p.y+radius<=disc.position.y-.00091));
  }
  contacts.before();
  disc.position.x+=.5;
  assert.equal(lead.support(disc),0);
});

test("a folded strand beneath a record cannot switch faces between two clear wire rings",()=>{
  const {root,props,pad,finder,extras}=fixture();
  const desk=deskContact(root,pad,finder,floor,radius,extras);
  const disc=record(), tip=new V(.5,.012,0);
  props.push(disc);
  const points=Array.from({length:25},(_,i)=>new V((i-12)*.006,floor+radius,0));
  disc.position.set(0,floor+.00092,0);
  disc.position.y+=desk.support(disc,points);
  desk.sample(points,tip,false);
  desk.pose(1);
  for(let i=7;i<16;i++)points[i].y+=.012;
  desk.surface(points,radius);
  for(let i=1;i<points.length;i++)for(let j=0;j<10;j++){
    const sample=new V().lerpVectors(points[i-1],points[i],j/10);
    if(Math.abs(sample.x)<.055)assert.ok(sample.y+radius<=disc.position.y-.00092);
  }
});

test("a plug can land on a thin record, then drops when the record is picked up",()=>{
  const {lead,props,advance}=rig();
  const disc=record();
  disc.position.set(-.20,floor+.00092,.214);
  props.push(disc);
  lead.begin();
  lead.drag(new V(-.18,.085,.208),{snap:false,guide:false,twist:0});
  assert.equal(lead.jackHeld,true);
  advance(45);
  lead.release(false);
  advance(120);
  assert.equal(lead.jackHeld,false);
  assert.equal(lead.jackMoving,false);
  assert.ok(lead.grip().y>=floor+.00184+.0048 && lead.grip().y<floor+.009);
  assert.equal(lead.support(disc),0,"the strand above a disc cannot lift it from underneath");
  props.pop();
  advance(75);
  assert.ok(Math.abs(lead.grip().y-floor-.0048)<.0001);
  assert.ok(lead.points.at(-1).distanceTo(lead.jack.position)<1e-8);
});

test("a moving edge contacts the hanging cups without releasing the saddle or the lead",()=>{
  const {lead,props,advance}=rig();
  const home=lead.headset.position.clone(),q=new Quaternion();
  const edge=new Mesh(new BoxGeometry(.065,.067,.006));
  edge.name="T_Print_0";
  edge.position.set(-.087,.207,.035);
  props.push(edge);
  advance();
  for(let i=0;i<18;i++){
    edge.position.z-=.002;
    advance();
  }
  assert.ok(lead.headset.quaternion.angleTo(q)>.025);
  assert.ok(lead.headset.position.distanceTo(home)<1e-10);
  props.pop();
  lead.pressHead();
  assert.equal(lead.headHeld,true);
  lead.dragHead(-180,-100);
  for(let i=0;i<45;i++){
    advance();
    assert.ok(lead.lift>=0 && lead.lift<.007);
    assert.ok(lead.headset.quaternion.angleTo(q)<.3);
    assert.ok(lead.points.at(-1).equals(lead.jack.position));
  }
  lead.releaseHead();
  advance(180);
  assert.equal(lead.headHeld,false);
  assert.ok(lead.headset.quaternion.angleTo(q)<.025);
});
