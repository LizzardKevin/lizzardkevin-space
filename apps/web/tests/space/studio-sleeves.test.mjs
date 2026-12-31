import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { PerspectiveCamera, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { webPath } from "../helpers/projectPaths.mjs";
import { bindVinyl } from "../../studio/Vinyl/Vinyl.mjs";
import { recordGrip } from "../../studio/Vinyl/record-grip.mjs";
import { sleeveMotion } from "../../studio/Vinyl/sleeve-motion.mjs";
import assembly from "../../studio/assembly.json" with { type: "json" };

function play(s, goal, frames, fps = 120) {
  return Array.from({length:frames}, () => {
    s.step(goal,1/fps,false);
    return s.height;
  });
}

test("the sleeve overshoots, settles, and rebounds off the rack without dipping below it", () => {
  const s=sleeveMotion();
  const rise=play(s,1,120);
  assert.ok(Math.max(...rise)>1.14 && Math.max(...rise)<1.24);
  assert.ok(Math.min(...rise.slice(28))<.99);
  assert.equal(s.height,1);
  assert.equal(s.step(1,1/60,false),false);
  const fall=play(s,0,120);
  assert.ok(fall.every(n=>n>=0));
  assert.ok(fall.some((x,i)=>i>10 && x>fall[i-1] && x>.014));
  assert.equal(s.height,0);
  assert.equal(s.step(0,1/60,false),false);
});

test("the same lift and interrupted return agree across different displays", () => {
  const track=fps=>{
    const s=sleeveMotion(),out=[];
    for (const target of [1,0,1,1,1,1,0,0,0,0,0,0]) {
      play(s,target,fps/10,fps);
      out.push(s.height);
    }
    return out;
  };
  const base=track(120);
  for(const fps of [30,60,90,240])track(fps).forEach((v,i)=>assert.ok(Math.abs(v-base[i])<.003));
});

test("a fast sweep does not transfer momentum to a neighbour or leave the case hovering at pickup", () => {
  const cases=assembly.vinyl.discs.map(sleeveMotion);
  for(const i of [0,1,2,3,4,5,4,3,2,0,1,2,3,5,3]){
    for(const [j,s] of cases.entries())play(s,i===j?1:0,4);
  }
  for(const [i,s] of cases.entries()){
    if(i===3)s.reset();
    const fall=play(s,0,144);
    assert.ok(fall.every(y=>y>=0 && y<1.4));
    if(i===3)assert.ok(fall.every(y=>y===0));
    assert.equal(s.height,0);
  }
});

test("both sides share one sleeve, and reduced motion has no wobble", () => {
  const s=sleeveMotion();
  play(s,1.1,100);
  s.changeSide();
  const nudge=play(s,1.1,110);
  assert.ok(Math.max(...nudge)>1.16 && Math.min(...nudge)>1.05);
  s.changeSide();
  s.step(1.1,1/60,true);
  assert.equal(s.height,1.1);
  s.step(0,1/60,true);
  assert.equal(s.step(0,1/60,false),false);
});

const raw=readFileSync(webPath("studio/models/SPACE-B.glb"));
const loader=new GLTFLoader();
// Node can check the real mechanical assembly without an image decoder.
loader.register(()=>({name:"geometry",loadTexture:async()=>null}));
const {scene}=await loader.parseAsync(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length),"");
const original=new Map();
scene.traverse(o=>{if(o.isMesh && /^V[RD]_/.test(o.name))original.set(o,o.material);});
const deck=bindVinyl(scene,assembly.vinyl);

test("a physical drive press stays a single stroke even when the first animation frame repeats", () => {
  let now=0;
  deck.tick(now);
  for (const key of assembly.vinyl.keys) {
    const button=scene.getObjectByName(key.node);
    const rest=button.position.x;
    const step=(ms=16)=>deck.tick(now+=ms/1000);
    const move=(t,physical)=>deck[key.action](0,t,"A",physical);
    deck.pressKey(key.node,true,now);
    step(60);
    assert.ok(button.position.x < rest - .8*key.travel);
    deck.pressKey(key.node,false,now);
    // The transport brakes before it moves the vinyl.
    step(460);
    move(0,key.node);
    move(0,key.node);
    move(.042,key.node);
    step();
    assert.equal(button.position.x,rest,key.node+" already moved under the finger");
    move(1,key.node);
    step();
    move(0);
    move(.042);
    step();
    assert.ok(button.position.x < rest - .8*key.travel, "An indirect action still moves the drive key");
    move(1);
    step();
  }
});

test("only moulded plastic uses case optics; both printed faces and the records retain their materials",()=>{
  for (const [obj,mat] of original) {
    if(!/^VR_(Acrylic|Rail|Bead|Frost)$/.test(mat.name)){
      assert.equal(obj.material,mat,obj.name);
      continue;
    }
    assert.ok(obj.material.transparent && !obj.material.depthWrite,obj.name);
    assert.equal(obj.material.isShaderMaterial,true);
    assert.equal(obj.material.uniforms.caseOffset.value.z,obj.parent.name.includes("_Lid_")?-60:0);
  }
});

test("the hinge clears its neighbours in front of the shelf and the closed case returns while the disc is held",()=>{
  const camera=new PerspectiveCamera();
  const hand=[.378,.466,.175];
  camera.position.set(.81,1.05,1.23);
  const near=(v,p)=>assert.ok(v.distanceTo(new Vector3(...p))<1e-7);
  for(const [i,s] of deck.slots.entries()){
    deck.highlight(i,1.19,camera);
    const hover=s.box.position.toArray();
    deck.pick(i);
    deck.hold(i,0,hand);
    near(s.box.position,hover);
    for(let n=0;n<=180;n++){
      deck.hold(i,n/180,hand);
      assert.ok(s.box.position.y-s.sleeveCenter[1]<.05,"Keep the lid in frame during pickup");
      if(s.cover.rotation.y>.001){
        assert.ok(s.box.position.z-s.sleeveCenter[2]>assembly.vinyl.sleeveSize[2]+.045,
          "Allow for an adjacent sleeve still bouncing as the lid opens");
      }
    }
    near(s.box.position,s.sleeveCenter);
    assert.equal(s.cover.rotation.y,0);
    const held=s.disc.position.toArray();
    deck.seat(i,held,0);
    near(s.disc.position,held);
    near(s.box.position,s.sleeveCenter);
    deck.seat(i,held,1);
    near(s.disc.position,assembly.vinyl.spindle.center);
    deck.eject(i,1);
    near(s.disc.position,s.center);
    near(s.box.position,s.sleeveCenter);
    assert.equal(s.cover.rotation.y,0);
  }
});

test("the disc goes from its saddle to the hand without visiting the drive, and its own case receives it",()=>{
  const end=[.23,.47,.175];
  for(const [i,s] of deck.slots.entries()){
    const hand=new Vector3(...end);
    deck.pick(i);
    for(let n=0;n<=180;n++){
      const t=n/180;
      deck.hold(i,t,end);
      assert.ok(s.disc.position.x<=hand.x+1e-6,"manual pickup must not overshoot to the player");
      if(t>=.72&&s.cover.rotation.y>.001){
        const dx=Math.max(0,s.disc.position.x-s.lidPivot[0]-.002);
        const dz=s.disc.position.z-s.lidPivot[2]-s.caseLift[2]-assembly.vinyl.disc.diameter/2;
        assert.ok(Math.hypot(dx,dz)>assembly.vinyl.sleeveSize[2],"clear the hinge before closing it");
      }
    }
    assert.ok(s.disc.position.distanceTo(hand)<1e-6);
    s.caseOnly=true;
    const camera=new PerspectiveCamera();
    camera.position.set(.88,.97,1.32);
    deck.highlight(i,.89,camera);
    assert.ok(s.disc.position.distanceTo(hand)<1e-6);
    const raised=s.box.position.clone();
    deck.pick(i,true);
    deck.hold(i,1,end);
    assert.ok(s.box.position.distanceTo(raised)<1e-6);
    for(let n=180;n>=0;n--)deck.hold(i,n/180,end);
    assert.ok(s.disc.position.distanceTo(new Vector3(...s.center))<1e-6);
    assert.ok(s.box.position.distanceTo(new Vector3(...s.sleeveCenter))<1e-6);
    s.caseOnly=false;
  }
});

test("handling a different record leaves B playing and an open loading door stays open through the exchange",()=>{
  deck.mount(5,1,"B");
  deck.read(5,1.1,.5);
  const current=deck.slots[5].disc,rotation=current.quaternion.clone();
  const start=[.26,.28,.175];
  for(let i=0;i<=100;i++)deck.hold(2,i/100,start);
  assert.ok(current.quaternion.angleTo(rotation)<1e-6);
  deck.door(1);
  for(let i=0;i<=100;i++){
    deck.eject(5,i/100,"B",undefined,1);
    assert.equal(deck.door(),1);
  }
  for(let i=0;i<=100;i++){
    deck.seat(2,start,i/100,"B");
    if(i<=78)assert.equal(deck.door(),1);
  }
  assert.equal(deck.door(),0);
  assert.equal(deck.slots[2].disc.rotation.y,Math.PI);
  deck.eject(2,1,"B");
});

test("pulling from the drive opens it before extraction, reaches the hand directly and keeps the playing side on reinsert",()=>{
  const hand=[.16,.28,.175],hub=new Vector3(...assembly.vinyl.spindle.center);
  for(const [i,s] of deck.slots.entries())for(const side of ["A","B"]){
    deck.mount(i,1,side);
    const original=s.disc.quaternion.clone();
    for(let step=0;step<=120;step++){
      deck.unseat(i,hand,step/120,side);
      if(deck.door()<1)assert.ok(s.disc.position.distanceTo(hub)<1e-6,"open the door before moving the record");
      assert.ok(s.disc.quaternion.angleTo(original)<1e-6,"the drive must not turn over the playing side on pickup");
      assert.equal(s.cover.rotation.y,0,"manual removal must not visit the sleeve");
      assert.ok(s.disc.position.y<=hand[1]+1e-6);
    }
    assert.equal(deck.door(),1);
    assert.ok(s.disc.position.distanceTo(new Vector3(...hand))<1e-6);
    const grip=recordGrip(s.disc,assembly.vinyl.disc,new Vector3(.8,.9,1.2));
    const seat=grip.handoff(1.29,t=>deck.seat(i,hand,t,side));
    for(let n=0;n<=120;n++)seat(n/120);
    assert.ok(s.disc.position.distanceTo(hub)<1e-6);
    assert.ok(s.disc.quaternion.angleTo(original)<1e-6,"the grip must not overwrite the B-side rotation");
    assert.equal(deck.door(),0);
    deck.eject(i,1,side);
  }
});

test("only a returning sleeve opens slightly, stays targetable, and closes even if reduced motion skips frames",()=>{
  const camera=new PerspectiveCamera();
  camera.position.set(1.3,1.52,2);
  const i=2,s=deck.slots[i],hand=[.23,.47,.175];
  deck.highlight(i,1.1,camera);
  assert.equal(s.cover.rotation.y,0,"a directory preview keeps the record in a closed sleeve");
  deck.pick(i);
  deck.hold(i,0,hand);
  deck.hold(i,1,hand);
  const origin=new Vector3(...s.sleeveCenter);
  assert.ok(s.box.position.distanceTo(origin)<1e-7);
  s.caseOnly=true;
  deck.highlight(i,.89,camera,true);
  const angle=s.cover.rotation.y,raised=s.box.position.clone();
  assert.ok(angle>.1 && angle<.3 && raised.y-origin.y>.015);
  assert.ok(s.disc.position.distanceTo(new Vector3(...hand))<1e-7);
  assert.ok(deck.slots.every((other,index)=>index===i || other.cover.rotation.y===0));
  const tip=raised.clone().add(new Vector3(0,0,assembly.vinyl.sleeveSize[2]/2));
  const ray={origin:camera.position,direction:tip.sub(camera.position).normalize()};
  assert.equal(deck.hitRack(ray,.012)?.index,i,"the extended spine must still accept the record");
  deck.highlight(i,0,camera);
  assert.equal(s.cover.rotation.y,0);
  assert.ok(s.box.position.distanceTo(origin)<1e-7);
  deck.highlight(i,.89,camera,true);
  deck.pick(i,true);
  deck.hold(i,1,hand);
  assert.equal(s.cover.rotation.y,angle);
  assert.ok(s.box.position.distanceTo(raised)<1e-7);
  deck.hold(i,0,hand);
  assert.equal(s.cover.rotation.y,0);
  assert.ok(s.box.position.distanceTo(origin)<1e-7);
  assert.ok(s.disc.position.distanceTo(new Vector3(...s.center))<1e-7);
  s.caseOnly=false;
});
