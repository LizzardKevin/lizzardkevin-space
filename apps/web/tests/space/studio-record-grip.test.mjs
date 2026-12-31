import assert from "node:assert/strict";
import test from "node:test";
import { Object3D, PerspectiveCamera, Ray, Raycaster, Vector3 } from "three";
import assembly from "../../studio/assembly.json" with { type: "json" };
import { recordGrip, recordPlane } from "../../studio/Vinyl/record-grip.mjs";
import { fallingRecord, recordFloor, support } from "../../studio/Vinyl/record-floor.mjs";
import { wrist } from "../../studio/Web/wrist.mjs";

const { disc: spec } = assembly.vinyl;
const origin = new Vector3(.378, .466, .175);
function held(reduced = false, start = origin, eye = new Vector3(.88, .94, 1.30)) {
  const disc = new Object3D();
  disc.position.copy(start);
  disc.rotation.order = "YXZ";
  const grip = recordGrip(disc, spec, eye, reduced);
  const ray = new Ray(eye);
  function drag(target, dt, twist) {
    ray.lookAt(target);
    grip.drag(ray, dt, twist);
  }
  return { disc, drag, handoff: grip.handoff };
}

function stroke(rate) {
  const target = new Vector3(0, .24, .175);
  const { disc, drag } = held(false, target);
  const snapshots = [];
  for (let i = 1; i <= rate * 3; i++) {
    const time = i / rate;
    target.x = Math.max(0, .42 - Math.abs(time - 1.3) * 1.4);
    drag(target, 1 / rate);
    if (i % (rate / 10) === 0) snapshots.push({
      p: disc.position.clone(),
      q: disc.quaternion.clone(),
      tilt: disc.rotation.z,
    });
  }
  return snapshots;
}

test("a sudden reversal swings the suspended record, then gravity and damping settle it", () => {
  const path = stroke(60);
  assert.ok(path[11].tilt < -.25 && path[14].tilt > .25, "the rim should trail each stroke");
  assert.ok(path[15].q.angleTo(path[16].q) > .12, "inertia continues after the hand stops");
  assert.ok(path[16].tilt < 0 && path[19].tilt > 0, "expect a damped return");
  assert.ok(path.at(-1).p.distanceTo(path[9].p) < .0003);
  assert.ok(path.at(-1).q.angleTo(path[9].q) < .005);
});

test("the same stroke agrees at different refresh rates", () => {
  const reference = stroke(240);
  for (const rate of [20, 30, 60, 120]) {
    stroke(rate).forEach(({ p, q }, i) => {
      assert.ok(p.distanceTo(reference[i].p) < .0001, `position at ${rate} Hz, step ${i}`);
      assert.ok(q.angleTo(reference[i].q) < .002, `angle at ${rate} Hz, step ${i}`);
    });
  }
});

test("wrist motion changes the held angle while vertical acceleration rocks the disc", () => {
  const { disc, drag } = held();
  const turn = wrist(0, 0, 700);
  const target = origin.clone();
  for (let i = 0; i < 120; i++) drag(target, 1 / 120);
  const rest = disc.quaternion.clone();
  target.y = .12;
  for (let i = 0; i < 16; i++) drag(target, 1 / 120);
  assert.ok(Math.abs(disc.rotation.x) > .1);
  for (let i = 0; i < 160; i++) drag(target, 1 / 120, turn(280, 0));
  assert.ok(disc.quaternion.angleTo(rest) > .2);
});

test("an oblique desktop orbit neither hides the resting face nor freezes the drag at a side view", () => {
  for (const angle of [-34, -26, -18, 30, 55, 80, 90, 94]) {
    const bearing = angle * Math.PI / 180;
    const eye = new Vector3(.135 + 2.36 * Math.sin(bearing), 1.51, -.057 + 2.36 * Math.cos(bearing));
    const { disc, drag } = held(false, origin, eye);
    const target = new Vector3(.135, .22, -.057);
    for (let i = 0; i < 180; i++) {
      drag(target, 1 / 120);
      const p = disc.position;
      const clearance = Math.hypot(Math.max(0, p.x - .404), Math.max(0, p.z));
      assert.ok(clearance > spec.diameter / 2 + .006, "keep clear of the cabinet corner");
    }
    const normal = new Vector3(1, 0, 0).applyQuaternion(disc.quaternion);
    assert.ok(normal.dot(eye.clone().sub(disc.position).normalize()) > .45, `visible A face at ${angle} degrees`);
    const y = disc.position.y;
    target.y = .04;
    for (let i = 0; i < 120; i++) drag(target, 1 / 120);
    assert.ok(y - disc.position.y > .08, `pointer tracking at ${angle} degrees`);
  }
});

test("portrait drags stay under the finger and in front of the cabinet even from the left", () => {
  const camera=new PerspectiveCamera(35,390/844,.01,18);
  const pointer=new Raycaster(),p=new Vector3();
  for(const eye of [[-1.58,1.93,2.52],[1.33,1.52,1.97],[2.52,1.15,-.11]]){
    camera.position.fromArray(eye);
    camera.lookAt(.135,.23,-.057);
    camera.updateMatrixWorld();
    const plane=recordPlane(camera.position,true);
    for(const [x,y] of [[24,191],[50,200],[354,636],[370,734],[195,50]]){
      pointer.setFromCamera({x:x/195-1,y:1-y/422},camera);
      assert.ok(plane.point(pointer.ray,p));
      assert.ok(p.y>=.044 && (p.x>.4999 || p.z>.0999),"a released record must not jump out of the cabinet");
      p.project(camera);
      assert.ok(Math.hypot((1+p.x)*195-x,(1-p.y)*422-y)<.01,"use the finger ray, including near the screen edges");
    }
  }
});

test("gripping B keeps its label in front with the same inertia, and realigns only on a return to the sleeve",()=>{
  const eye=new Vector3(.8,.9,1.2),ray=new Ray(eye);
  const sides=[0,Math.PI].map(yaw=>{
    const disc=new Object3D();
    disc.position.copy(origin);
    disc.rotation.set(0,yaw,0,"YXZ");
    return {disc,grip:recordGrip(disc,spec,eye)};
  });
  const normal=d=>new Vector3(1,0,0).applyQuaternion(d.quaternion);
  for(let i=0;i<180;i++){
    ray.lookAt(new Vector3(i<35?.42:.10,.24,.175));
    for(const {grip} of sides)grip.drag(ray,1/120,.3);
    assert.ok(sides[0].disc.position.distanceTo(sides[1].disc.position)<1e-8);
    assert.ok(normal(sides[0].disc).dot(normal(sides[1].disc))<-.99999);
  }
  const {disc,grip}=sides[1],rotation=disc.quaternion.clone();
  assert.ok(normal(disc).dot(eye.clone().sub(disc.position))<0);
  const release=grip.handoff(.86,()=>disc.rotation.set(0,0,0,"YXZ"),true);
  release(0);
  assert.ok(disc.quaternion.angleTo(rotation)<1e-6);
  release(.27);
  assert.ok(normal(disc).x>.99999,"the record must clear the hinge before entering the sleeve");
});

for (const insert of [true, false]) {
  test(`${insert ? "seating" : "return"} starts with the release pose and velocity, then aligns before contact`, () => {
    const { disc, drag, handoff } = held();
    const target = new Vector3(.04, .19, .175);
    for (let i = 0; i < 28; i++) drag(target, 1 / 240);
    const before = disc.position.clone(), angle = disc.rotation.clone();
    drag(target, 1 / 240);
    const at = disc.position.clone(), rotation = disc.quaternion.clone();
    const speed = at.clone().sub(before).multiplyScalar(240);
    const angularSpeed = (disc.rotation.z - angle.z) * 240;
    const duration = insert ? 1.29 : .315;
    const frame = handoff(duration, (t) => {
      disc.position.lerpVectors(at, origin, t*t);
      if (insert) disc.rotation.set(0, 0, 0, "YXZ"); // vinyl.seat samples the automatic mount first
    });
    frame(0);
    assert.ok(disc.position.equals(at) && disc.quaternion.angleTo(rotation) < 1e-6);
    const dt = .00001;
    const roll = disc.rotation.z;
    frame(dt / duration);
    const next = disc.position.clone().sub(at).multiplyScalar(1 / dt);
    assert.ok(next.distanceTo(speed) < .005, "preserve the outgoing linear velocity");
    assert.ok(Math.abs((disc.rotation.z - roll) / dt - angularSpeed) < .005);
    frame(.30 / duration);
    assert.deepEqual(disc.rotation.toArray(), [0, 0, 0, "YXZ"]);
    frame(1);
    assert.ok(disc.position.equals(origin));
  });
}

test("the rim stays above the desk and clear of the cabinet through a stalled frame and extreme reversals", () => {
  const { disc, drag } = held();
  const target = new Vector3();
  for (let i = 0; i < 600; i++) {
    target.set(i % 18 < 9 ? .53 : -.203, i % 26 < 13 ? .044 : .591, .175);
    drag(target, i % 79 === 0 ? 2 : 1 / 60, Math.sin(i / 5) * 4);
    assert.ok(disc.position.y - spec.diameter / 2 > -.02);
    assert.ok(disc.position.z - spec.diameter / 2 > .06);
    assert.ok(Math.abs(1 - disc.quaternion.length()) < 1e-6);
  }
});

test("reduced motion follows the pointer without adding rotation or release recoil", () => {
  const { disc, drag, handoff } = held(true);
  const target = new Vector3(.2, .12, .175);
  drag(target, .1, 1);
  assert.ok(disc.position.distanceTo(target) < .04);
  assert.deepEqual(disc.rotation.toArray(), [0, 0, 0, "YXZ"]);
  const path = () => disc.position.copy(origin);
  assert.equal(handoff(.315, path), path);
});

test("letting go keeps both velocities and lands on the nearest face without burying the rim", () => {
  for (const rate of [30, 60, 120]) {
    for (const face of [-1, 1]) {
      const disc = new Object3D();
      disc.position.set(.23, .37, .18);
      disc.rotation.set(.14, -.52, face * .29, "YZX");
      const momentum = { velocity: new Vector3(.42, 0, 0), spin: new Vector3(0, 2, 0) };
      const release = disc.quaternion.clone();
      let hits = 0;
      const fall = fallingRecord(disc, spec, momentum, () => hits++, () => {});
      fall(1 / rate);
      assert.ok(Math.abs(disc.position.x - .23 - .42 / rate) < 1e-6);
      assert.ok(Math.abs(disc.quaternion.angleTo(release) - 2 / rate) < 1e-6);
      const normal = new Vector3();
      let asleep = false;
      for (let frame = 0; frame < rate * 2 && !asleep; frame++) {
        asleep = fall(1 / rate);
        normal.set(1, 0, 0).applyQuaternion(disc.quaternion);
        const bottom = disc.position.y - support(normal, spec.diameter / 2, spec.thickness / 2);
        assert.ok(bottom >= -.0220001, "the bottom must remain above the table at every inclination");
      }
      assert.ok(asleep);
      assert.equal(hits, 1);
      assert.ok(Math.abs(normal.y - face) < 1e-6);
      assert.ok(Math.abs(disc.position.y + .022 - spec.thickness / 2) < 1e-6);
    }
  }
});

test("releasing from rest falls vertically, retaining the actual grip pose at handoff", () => {
  const disc = new Object3D();
  disc.position.copy(origin);
  const eye = new Vector3(.80, .98, 1.2);
  const grip = recordGrip(disc, spec, eye);
  const ray = new Ray(eye).lookAt(origin);
  for (let i = 0; i < 240; i++) grip.drag(ray, 1 / 120);
  const q = disc.quaternion.clone(), p = disc.position.clone();
  const fall = fallingRecord(disc, spec, grip.momentum(), () => {}, () => {});
  fall(.10);
  assert.ok(disc.quaternion.angleTo(q) < .0001);
  assert.ok(Math.abs(disc.position.y - p.y + .04905) < .003);
  assert.ok(Math.abs(disc.position.x - p.x) < .0001);
  assert.ok(Math.abs(disc.position.z - p.z) < .0001);
});

for(const reduced of [false,true])test(`all six records remain separately reachable after repeated drops at one point, reduced=${reduced}`, () => {
  const camera = new PerspectiveCamera(35, 4/3, .01, 8);
  camera.position.set(.80, .90, 1.08);
  camera.lookAt(.135, .23, -.057);
  camera.updateMatrixWorld();
  const ray = new Raycaster();
  const view = {
    reduced, camera, size: [1200, 900], settings: { active: { shadow: 1 }, lens:{follow:true} },
    project(p) {
      const ndc = p.clone().project(camera);
      return [(1+ndc.x)*600, (1-ndc.y)*450];
    },
    pointer(x,y) {
      ray.setFromCamera({x:x/600-1, y:1-y/450}, camera);
      return ray;
    },
  };
  const slots = assembly.vinyl.discs.map(() => ({ disc: new Object3D() }));
  const shadows = [];
  const floor = recordFloor(view, slots, spec, i => (p,angle,height,opacity) => {
    shadows[i]={position:p.clone(),height,opacity};
  }, () => {});
  for (const [i,{disc}] of slots.entries()) {
    disc.position.set(.26,.41,.175);
    disc.rotation.z=i%2?-.35:.35;
    floor.drop(i, {velocity: new Vector3(), spin: new Vector3()});
    const body=floor.bodies().at(-1);
    assert.equal(body.index,i);
    assert.equal(body.disc,disc);
    assert.equal(body.falling,true);
    for(let f=0;f<120&&floor.bodies().at(-1).falling;f++)floor.frame(1/60);
    assert.equal(floor.bodies().at(-1).falling,false);
    assert.equal(floor.face(i),i%2?"B":"A","select the work on the label facing up");
  }
  for (const [i,{disc}] of slots.entries()) {
    const p = disc.position.clone();
    disc.position.add(new Vector3(.006,.012,-.003));
    floor.shadows();
    assert.ok(shadows[i].position.equals(disc.position),"the shadow must follow a shifted support");
    assert.ok(Math.abs(shadows[i].height-.012)<.0001);
    disc.position.copy(p);
    const [x,y] = view.project(p);
    assert.ok(x>0 && x<1200 && y>0 && y<900);
    if(!reduced)assert.ok(x>=84&&x<=1116&&y<=796.5,"moving the pointer down must not carry the centre offscreen");
    assert.ok(p.x>.464 || p.z>.063);
    assert.equal(floor.hit(view.pointer(x,y).ray)?.index, i);
    for (const {disc:other} of slots) {
      if (other!==disc) assert.ok(p.distanceTo(other.position)>=spec.diameter);
    }
    const taken = floor.take(i);
    assert.equal(shadows[i].opacity,0,"do not leave a shadow behind on pickup");
    assert.equal(floor.has(i), false);
    assert.ok(floor.bodies().every(body=>body.index!==i),"the hand now owns the record");
    assert.equal(floor.take(i), null);
    disc.position.copy(origin);
    floor.restore(i,taken);
    assert.equal(floor.face(i),i%2?"B":"A");
    assert.ok(disc.position.equals(p));
    assert.equal(floor.hit(view.pointer(x,y).ray)?.index, i);
  }
});

test("pinching into the player does not stack drops off screen after returning to the full desk", () => {
  const camera = new PerspectiveCamera(35,390/844,.01,18);
  camera.position.set(1.32,1.52,1.99);
  camera.lookAt(.135,.23,-.057);
  camera.updateMatrixWorld();
  const lens={zoom:4.6,panX:.3,panY:.46};
  const [w,h]=[390,844];
  camera.setViewOffset(w*lens.zoom,h*lens.zoom,w*((lens.zoom-1)/2-lens.panX),h*((lens.zoom-1)/2-lens.panY),w,h);
  const pointer = new Raycaster();
  const view = {
    reduced:true, camera, size:[w,h], settings:{active:{shadow:1},lens},
    project(p){
      const q=p.clone().project(camera);
      return [(1+q.x)*w/2,(1-q.y)*h/2];
    },
    pointer(x,y){
      pointer.setFromCamera({x:x*2/w-1,y:1-y*2/h},camera);
      return pointer;
    },
  };
  const slots=assembly.vinyl.discs.map(()=>({disc:new Object3D()}));
  const floor=recordFloor(view,slots,spec,()=>()=>{},()=>{});
  for (const [i,{disc}] of slots.entries()){
    disc.position.set(.225,.44,.175);
    floor.drop(i,{velocity:new Vector3(),spin:new Vector3()});
    floor.frame(1/60);
    if(i===0){
      const [x,y]=view.project(disc.position);
      assert.equal(floor.nearby(x,y+15),0,"a near miss on the first record should be easy to pick up");
      assert.equal(floor.nearby(x,y+25),null);
    }
  }
  camera.clearViewOffset();
  Object.assign(lens,{zoom:1,panX:0,panY:0});
  for (const [i,{disc}] of slots.entries()){
    const p=disc.position,[x,y]=view.project(p);
    assert.ok(x>0 && x<w && y>0 && y<h,"returning to the full cabinet must show every dropped record");
    assert.equal(floor.hit(view.pointer(x,y).ray)?.index,i);
    assert.equal(floor.nearby(x,y),i);
    for (const {disc:other} of slots){
      if(other!==disc)assert.ok(p.distanceTo(other.position)>=spec.diameter);
    }
  }
});
