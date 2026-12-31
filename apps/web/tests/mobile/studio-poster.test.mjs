import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { sourcePath } from "../helpers/projectPaths.mjs";
import { beginTurn, centre, combineView, createView, draggedView, orientationAxes, relativeTilt } from "../../src/mobile/studioView.ts";
import { frameFor, homeFrame, pickTurntable } from "../../src/mobile/turntableFrames.ts";
import targets from "../../src/mobile/turntable-points.json" with {type:"json"};
import { watchStudioConnection } from "../../src/studioSource.ts";

test("the STUDIO port can arrive before or after iframe load on either platform", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let failed = 0;
  for (const order of ["port first", "load first", "unmounted", "missing"]) {
    const frame = new EventTarget();
    const stop = watchStudioConnection(frame, () => failed++);
    t.mock.timers.tick(60000);
    assert.equal(failed, 0, "a slow download is not a broken frame");
    if (order === "port first") stop();
    frame.dispatchEvent(new Event("load"));
    t.mock.timers.tick(250);
    assert.equal(failed, 0);
    if (order !== "missing") stop();
    t.mock.timers.tick(60000);
    assert.equal(failed, Number(order === "missing"));
    stop();
  }
});

test("both themes have a built-in, compact STUDIO render even if the frame never connects", () => {
  for (const theme of ["light", "dark"]) {
    const file = readFileSync(sourcePath("mobile", "studio-" + theme + ".webp"));
    assert.equal(file.toString("ascii", 0, 4), "RIFF");
    assert.equal(file.toString("ascii", 8, 12), "WEBP");
    assert.equal(file.readUInt32LE(4) + 8, file.length);
    assert.ok(file.length < 160 * 1024, "The first image should stay smaller than 160 KiB.");
  }
});

test("turning a cabinet persists after release, never fires a tap, and excludes a second finger", () => {
  const area = Object.assign(new EventTarget(), {
    setPointerCapture() {},
    getBoundingClientRect: () => ({ width: 390, height: 567 }),
  });
  const point = (type, x, y, pointerId = 1) => Object.assign(new Event(type), {
    clientX: x, clientY: y, pointerId, button: 0, isPrimary: pointerId === 1,
  });
  let tapped = 0, finished = 0;
  const view = createView();
  const begin = () => beginTurn(area, point("pointerdown", 170, 266), view.hand,
    view.setHand, () => ++tapped, () => ++finished);
  begin();
  area.dispatchEvent(point("pointermove", 265, 232));
  area.dispatchEvent(point("pointerup", 170, 266, 2));
  assert.equal(finished, 0);
  area.dispatchEvent(point("pointerup", 265, 232));
  assert.equal(finished, 1);
  assert.equal(tapped, 0);
  assert.deepEqual(view.hand, draggedView(centre, 95, -34, 390, 567));
  begin();
  area.dispatchEvent(point("pointerup", 173, 265));
  assert.equal(tapped, 1);
  begin();
  area.dispatchEvent(point("pointercancel", 170, 266));
  assert.equal(tapped, 1);
  assert.equal(finished, 3);
});

test("tilt is relative to the resting grip and is remapped for both landscape directions", () => {
  const origin = orientationAxes(0, 0, 0);
  const right = orientationAxes(0, 0, 14);
  assert.ok(relativeTilt(origin, right, 0).yaw > 16);
  assert.ok(relativeTilt(origin, right, 90).pitch < -10);
  assert.ok(relativeTilt(origin, right, -90).pitch > 10);
  const upright = orientationAxes(359, 89, 4);
  const acrossNorth = relativeTilt(upright, orientationAxes(1, 89, 4), 0);
  assert.ok(Math.abs(acrossNorth.yaw) < 4 && Math.abs(acrossNorth.pitch) < 1);
  assert.deepEqual(combineView({yaw:60, pitch:-12}, {yaw:22, pitch:-12}), {yaw:64,pitch:-19});
  const view = createView();
  const samples = [];
  const unsubscribe = view.subscribe((hand, tilt) => samples.push(combineView(hand, tilt)));
  view.setHand({ yaw: -14, pitch: 2 });
  view.setTilt({ yaw: 11, pitch: 6 });
  view.setTilt(centre);
  unsubscribe();
  view.setHand(centre);
  assert.deepEqual(samples.at(-1), {yaw:-14, pitch:2});
});

test("the lightweight turntable keeps real actions and stays within its angle sheets", () => {
  assert.equal(frameFor(centre), homeFrame);
  assert.equal(pickTurntable(homeFrame, 622, 241), "profile");
  assert.equal(pickTurntable(homeFrame, 786, 867), "journal");
  assert.equal(pickTurntable(homeFrame, 424, 389), "arch_treehabitat");
  assert.equal(pickTurntable(homeFrame, 0, 0), undefined);
  const views = new Set();
  for (let yaw = -64; yaw <= 64; yaw += 8) {
    for (const pitch of [-19, 0, 19]) {
      const index = frameFor({yaw,pitch});
      assert.ok(index >= 0 && index < 51);
      views.add(index);
    }
  }
  assert.equal(views.size, 51);
  assert.equal(targets.length, views.size);
  for (const view of views) {
    const [tx, ty, bx, by, sx, sy, lx, ly, rx, ry, mx, my] = targets[view];
    assert.equal(pickTurntable(view,tx,ty),"profile");
    assert.equal(pickTurntable(view,bx,by),"journal");
    assert.equal(pickTurntable(view,sx,sy),"arch_treehabitat");
    assert.equal(pickTurntable(view,lx,ly),"arch_treehabitat");
    assert.equal(pickTurntable(view,rx,ry),"arch_sky_village");
    assert.equal(pickTurntable(view,mx,my),"tool_voxnip");
  }
  for (const theme of ["light","dark"]) {
    const bytes = readFileSync(sourcePath("mobile", "turntable-" + theme + ".webp"));
    assert.equal(bytes.toString("ascii",8,12),"WEBP");
    assert.ok(bytes.length < 640 * 1024, "Keep each optional angle sheet under 640 KiB");
  }
});
