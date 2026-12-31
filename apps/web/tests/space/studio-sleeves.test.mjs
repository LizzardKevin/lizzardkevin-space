import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { PerspectiveCamera, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { webPath } from "../helpers/projectPaths.mjs";
import { bindVinyl } from "../../studio/Vinyl/Vinyl.mjs";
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
  camera.position.set(.81,1.05,1.23);
  const near=(v,p)=>assert.ok(v.distanceTo(new Vector3(...p))<1e-7);
  for(const [i,s] of deck.slots.entries()){
    deck.highlight(i,1.19,camera);
    const hover=s.box.position.toArray();
    deck.pick(i);
    deck.hold(i,0);
    near(s.box.position,hover);
    for(let n=0;n<=180;n++){
      deck.hold(i,n/180);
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
