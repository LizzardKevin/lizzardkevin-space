import assert from "node:assert/strict";
import test from "node:test";
import { Object3D, Ray, Vector3 } from "three";
import assembly from "../../studio/assembly.json" with { type: "json" };
import { recordGrip } from "../../studio/Vinyl/record-grip.mjs";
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

test("a wide mobile orbit neither hides the resting face nor freezes the drag at a side view", () => {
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
