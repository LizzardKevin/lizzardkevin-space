import test from "node:test";
import assert from "node:assert/strict";
import { Object3D, Vector3 } from "three";
import assembly from "../../studio/assembly.json" with { type: "json" };
import { bindButton } from "../../studio/Controls/Glass/Source/button-motion.mjs";
import { deskContact } from "../../studio/Headphones/Source/desk-contact.mjs";

const caps = [
  ...Object.entries(assembly.controls.controls).map(([node, data]) => ({ node, data })),
  ...assembly.vinyl.keys
];
for (const reduced of [false, true]) {
  test("switches sink without scaling and the volume wheel only lights up, reduced=" + reduced, () => {
    assert.equal(caps.length, 9);
    for (const { node, data, travel } of caps) {
      const cap = new Object3D();
      cap.name = node;
      cap.userData = data ?? {};
      const axis = node.startsWith("Q") ? "z" : "x";
      const stroke = travel ?? -data.pressDeltaGLB[axis === "z" ? 2 : 0];
      let light = 0;
      const motion = bindButton(cap, reduced, value => { light = value; }, travel);
      function tick(now, dt, auto = 0) {
        motion.tick(now, dt, auto);
        assert.deepEqual(cap.scale.toArray(), [1,1,1], node + " must stay rigid");
        assert.ok(cap.position[axis] <= 0 && cap.position[axis] >= -stroke, node + " must stay inside its mechanical stops");
        return -cap.position[axis];
      }
      motion.hover(true);
      const hover = tick(1, .4);
      assert.ok(light > 0, node + " should catch light on hover");
      motion.depress(true, 1.01);
      motion.depress(false, 1.02);
      const press = tick(1.17, .17);
      if (node === "K_Dial") {
        assert.deepEqual(cap.position.toArray(), [0,0,0]);
        assert.deepEqual(cap.quaternion.toArray(), [0,0,0,1]);
      } else {
        assert.ok(hover > 0 && hover < .5 * stroke, node + " needs a shallow preload");
        assert.ok(press > .8 * stroke, node + " quick taps must still produce a full stroke");
      }
      motion.hover(false);
      tick(2, .83);
      assert.deepEqual(cap.position.toArray(), [0,0,0]);
      assert.equal(light, 0);
      if (!stroke) continue;
      motion.hover(true);
      const depths = Array.from({length:48}, (_, i) => tick(2 + (i+1)/120, 1/120) / stroke);
      if (reduced) assert.equal(new Set(depths).size, 1, node + " should not bounce in reduced motion");
      else {
        assert.ok(Math.max(...depths) > depths.at(-1) + .04, node + " should settle after the initial dip");
        assert.ok(Math.min(...depths.slice(13)) < depths.at(-1), node + " needs a return spring");
      }
      motion.depress(true, 2.41);
      for (let i=0;i<32;i++) tick(2.41 + i/120, 1/120);
      motion.hover(false);
      motion.depress(false, 2.7);
      for (let i=0;i<90;i++) tick(2.7 + i/120, 1/120);
      assert.deepEqual(cap.position.toArray(), [0,0,0]);
      if (node.startsWith("VP_")) {
        for (const v of [0,.5,1,.1,-.09,0]) tick(4, .016, v);
        assert.deepEqual(cap.position.toArray(), [0,0,0]);
      }
    }
  });
}

test("the headphone cord follows the physical controller and camera as they move", () => {
  const root = new Object3D();
  const pad = { root: new Object3D(), cableActive: true, home: new Vector3() };
  pad.root.scale.setScalar(.001);
  for (const name of ["Pad_LeftStick","Pad_RightStick"]) {
    const stick = new Object3D();
    stick.name = name;
    stick.position.x = name === "Pad_LeftStick" ? -40 : 40;
    pad.root.add(stick);
  }
  const finder = { root: new Object3D(), cableActive: true, nodes: { Barrel:new Object3D(), ScreenTilt:new Object3D() }, home:new Vector3() };
  finder.nodes.Barrel.position.set(.013,.041,.056);
  finder.nodes.ScreenTilt.position.set(-.04,.033,-.03);
  finder.root.add(...Object.values(finder.nodes));
  root.add(pad.root,finder.root);
  pad.root.position.set(-.3,.03,0);
  finder.root.position.set(.2,.03,0);
  const radius = assembly.cable.radiusMM * .001;
  const desk = deskContact(root, pad, finder, 0, radius);
  const tip = new Vector3(.5,.01,.5);
  const run = point => {
    const points = Array.from({length:5}, () => point.clone());
    const prev = points.map(p => p.clone());
    desk.sample(points, tip, false);
    desk.pose(1);
    desk.links(points, prev, radius, true);
    return points[2];
  };
  for (const [obj, pos, axis] of [
    [pad, new Vector3(-.3,.045,0), "y"],
    [finder, new Vector3(.213,.105,.1), "y"],
    [finder, new Vector3(.22,.063,-.027), "z"]
  ]) {
    const hit = run(pos);
    assert.ok(hit[axis] > pos[axis] + radius * .5, "cord should clear the controller, lens and folding screen");
    assert.ok(desk.takeImpact() > 0);
    obj.root.position.x += .25;
    assert.deepEqual(run(pos).toArray(), pos.toArray(), "there must be no collision at the previous position");
    obj.root.position.x -= .25;
  }
});

test("phone batching leaves the camera LCD independent when the live view replaces its material", async () => {
  const { ShaderMaterial } = await import("three");
  const { createAlpha, alphaNodes } = await import("../../studio/Camera/alpha.mjs");
  const { phoneBatches } = await import("../../studio/Web/phone-batch.mjs");
  const pause = async () => {};
  const camera = await createAlpha(pause);
  const { Screen: lcd } = alphaNodes(camera);
  const geometry = lcd.geometry;
  const batches = await phoneBatches(camera, new ShaderMaterial(), pause);
  batches.apply();
  assert.ok(lcd.visible, "Do not hide the live LCD under an opaque camera batch");
  assert.equal(lcd.geometry, geometry, "The screen shader belongs to the LCD plane alone");
  const live = new ShaderMaterial();
  lcd.material = live;
  batches.restore();
  assert.equal(lcd.material, live, "Batch cleanup must not replace the live view with the glass material");
});

test("phone draws only the latest requested pose when the GPU catches up", async () => {
  const { phoneFrames } = await import("../../studio/Web/phone-frames.mjs");
  let blocked = true, issued = 0, deleted = 0, dirty = false;
  const gl = {
    SYNC_GPU_COMMANDS_COMPLETE: 1, TIMEOUT_EXPIRED: 2, ALREADY_SIGNALED: 3,
    fenceSync: () => ++issued,
    clientWaitSync(_fence, flags, timeout) {
      assert.equal(flags, 0);
      assert.equal(timeout, 0, "Never block the preview's input thread");
      return blocked ? this.TIMEOUT_EXPIRED : this.ALREADY_SIGNALED;
    },
    deleteSync() { deleted++; }
  };
  const frames = phoneFrames(gl, () => { dirty = true; });
  const completed = [];
  frames.submitted();
  frames.afterDraw(() => completed.push("outdated"));
  frames.afterDraw(() => completed.push("current"));
  for (let i = 0; i < 24; i++) assert.equal(frames.available(), false);
  assert.ok(dirty && frames.requested);
  assert.equal(issued, 1);
  blocked = false;
  assert.ok(frames.available());
  assert.deepEqual(completed, [], "A previous frame cannot reveal a resized player");
  frames.submitted();
  assert.deepEqual(completed, ["current"]);
  assert.equal(frames.requested, false);
  frames.stop();
  assert.equal(deleted, issued, "Dispose the last outstanding GPU fence when the scene stops");
});
