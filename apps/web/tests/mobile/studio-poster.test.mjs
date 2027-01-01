import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { sourcePath } from "../helpers/projectPaths.mjs";
import { cabinetGesture } from "../../src/mobile/cabinetGesture.ts";
import { centre, combineView, createView, draggedView, fullFrame, orientationAxes, relativeTilt } from "../../src/mobile/studioView.ts";
import { frameFor, homeFrame, pickTurntable } from "../../src/mobile/turntableFrames.ts";
import targets from "../../src/mobile/turntable-points.json" with {type:"json"};
import { watchStudioConnection } from "../../src/studioSource.ts";
import { unpackStudio } from "../../src/studioTransfer.ts";

test("report real progress on compressed studio data even without a content length", async () => {
  const { gzipSync } = await import("node:zlib");
  const data = Buffer.from("A tiny studio assembly");
  const packed = gzipSync(data);
  for (const size of [0, packed.length]) {
    const stream = new ReadableStream({start(controller) {
      controller.enqueue(packed.subarray(0,10));
      controller.enqueue(packed.subarray(10));
      controller.close();
    }});
    const events = [];
    const headers = size ? { "Content-Length": String(size) } : {};
    const result = await unpackStudio(new Response(stream,{headers}),(n, total)=>events.push([n,total]));
    assert.deepEqual(Buffer.from(result),data);
    assert.deepEqual(events,[[10,size],[packed.length,size]]);
  }
  await assert.rejects(unpackStudio(new Response(null,{status:204})),/unavailable/);
  await assert.rejects(unpackStudio(new Response(packed.subarray(0,12))), "Reject an interrupted transfer");
});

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

function touchDesk(t, { width = 390, height = 567, reduced = false } = {}) {
  t.mock.timers.enable({apis:["setTimeout"]});
  let nextFrame = 0;
  const frames = new Map();
  const area = Object.assign(new EventTarget(), {
    setPointerCapture() {},
    getBoundingClientRect: () => ({ width, height, left:0, top:0 }),
  });
  area.parentElement = area;
  globalThis.window = Object.assign(new EventTarget(), {
    setTimeout,
    matchMedia: () => ({matches: reduced}),
    requestAnimationFrame(fn) { frames.set(++nextFrame, fn); return nextFrame; },
    cancelAnimationFrame(id) { frames.delete(id); },
  });
  function step(ms) {
    const pending = [...frames.values()];
    frames.clear();
    for (const fn of pending) fn(performance.now() + ms);
  }
  function point(type, clientX, clientY, pointerId = 1) {
    const name = type === "lost" ? "lostpointercapture" : "pointer" + type;
    return area.dispatchEvent(Object.assign(new Event(name, {cancelable:true}), {
      clientX, clientY, pointerId, button:0, isPrimary:pointerId===1,
    }));
  }
  const calls = {taps:0, holds:0, finishes:0, changes:0};
  const view = createView();
  const dispose = cabinetGesture(area, {
    enabled: () => true, read: () => view.hand, framing: () => view.frame,
    change(value) { calls.changes++; view.setHand(value); },
    hold: () => { calls.holds++; return true; },
    tap: () => { calls.taps++; },
    finish() { calls.finishes++; },
  });
  t.after(() => { dispose(); delete globalThis.window; });
  return { view, area, point, frames, calls, step, dispose };
}

test("only a stationary half-second press can grab. Two fingers zoom and pan without a tap", t => {
  const { view, point, calls, frames } = touchDesk(t);
  point("down",170,266);
  point("move",265,232);
  t.mock.timers.tick(550);
  point("up",265,232);
  assert.equal(calls.holds,0);
  assert.equal(calls.changes,1,"An unchanged release must not render twice");
  assert.deepEqual(view.hand,draggedView(centre,95,-34,390,567));
  point("down",170,266);
  t.mock.timers.tick(499);
  point("up",173,265);
  assert.equal(calls.taps,1);
  point("down",170,266);
  t.mock.timers.tick(500);
  assert.equal(calls.holds,1);
  assert.equal(point("move",185,266),true,"A real pickup must receive the drag");
  assert.equal(point("up",185,266),true,"A real pickup must receive the release");
  const before=view.hand;
  point("down",120,260);
  point("down",220,260,2);
  t.mock.timers.tick(700);
  point("move",70,260);
  point("move",270,260,2);
  assert.equal(view.hand.zoom,2);
  const left=view.hand.panX;
  point("move",110,300);
  point("move",310,300,2);
  assert.ok(Math.abs(view.hand.panX-left-40/390)<1e-6);
  assert.equal(view.hand.zoom,2);
  assert.equal(view.hand.yaw,before.yaw);
  const end=view.hand;
  point("up",310,300,2);
  point("move",150,290);
  point("up",165,280);
  assert.equal(view.hand,end,"The remaining finger must not rotate on lift");
  point("down",170,266);
  point("cancel",170,266);
  t.mock.timers.tick(800);
  assert.equal(calls.holds,1);
  assert.equal(calls.taps,1);
  assert.equal(frames.size,0);
});

test("drawer framing preserves the original pinch and maps open-drawer touches to the same point", t => {
  const { point, view } = touchDesk(t, {width:390,height:844});
  const close = { yaw:7, pitch:-3, zoom:2.2, panX:.08, panY:-.14 };
  view.setHand(close);
  view.setFrame({scale:.89, y:-.13, bottom:255});
  assert.equal(view.hand,close);
  assert.equal(view.pose.zoom,2.2*.89);
  assert.equal(view.pose.panY,-.14*.89-.13);
  view.setFrame(fullFrame);
  assert.equal(view.pose,close);

  // While framed, moving both contacts by 39px moves the image by 39px.
  view.setFrame({scale:.89, y:-.13, bottom:255});
  const before = view.pose;
  point("down",110,300); point("down",230,300,2);
  point("move",149,300); point("move",269,300,2);
  point("up",269,300,2); point("up",149,300);
  assert.ok(Math.abs((view.pose.panX-before.panX)*390-39)<1e-6);
  assert.ok(Math.abs(view.pose.panY-before.panY)<1e-6);
  assert.equal(view.hand.zoom,close.zoom);
});

test("every rotation stop gives progressively, stays on the sheet, and settles once", t => {
  const { view, point, frames, step, calls } = touchDesk(t);
  for (const sign of [-1, 1]) {
    view.setHand({ yaw: sign * 64, pitch: sign * 19 });
    point("down",195,300);
    const sample = d => {
      point("move",195 - d * sign,300 + d * sign);
      const pose = combineView(view.hand, {yaw:sign*22,pitch:sign*13});
      assert.equal(frameFor(pose),sign === 1 ? 50 : 0);
      return pose;
    };
    const a = sample(10), b = sample(20), c = sample(30);
    for (const axis of ["yaw","pitch"]) {
      assert.ok(sign * a[axis] > (axis === "yaw" ? 64 : 19));
      assert.ok(sign * (c[axis]-b[axis]) > 0);
      assert.ok(Math.abs(c[axis]-b[axis]) < Math.abs(b[axis]-a[axis]));
    }
    assert.equal(frames.size,0,"Tracking must be synchronous");
    point("up",195-30*sign,300+30*sign);
    assert.equal(frames.size,1);
    step(65);
    assert.ok(sign * view.hand.yaw > 64 && sign * view.hand.yaw < sign * c.yaw);
    step(300);
    assert.deepEqual(view.hand,{yaw:64*sign,pitch:19*sign});
    assert.equal(frames.size,0);
  }
  assert.equal(calls.finishes,2);
});

test("pinching past either stop returns around the final two-finger focus", t => {
  const { view, point, step, calls } = touchDesk(t,{height:844});
  for (const [distance,limit] of [[300,4.6],[20,.7]]) {
    view.setHand(centre);
    point("down",120,422);
    point("down",170,422,2);
    point("move",180-distance/2,460);
    point("move",180+distance/2,460,2);
    const stretched = view.hand.zoom;
    assert.ok(limit > 1 ? stretched > limit : stretched < limit);
    point("up",180-distance/2,460);
    point("move",265,455,2);
    point("up",265,455,2);
    for (const ms of [70,300]) {
      step(ms);
      const { zoom, panX, panY } = view.hand;
      assert.ok(Math.abs(195 - 50*zoom + 390*panX - 180) < 1e-6);
      assert.ok(Math.abs(422 + 844*panY - 460) < 1e-6);
    }
    assert.equal(view.hand.zoom,limit);
    assert.equal(view.hand.yaw,0);
  }
  assert.equal(calls.taps + calls.holds,0);
  assert.equal(calls.finishes,2);
});

test("two-finger pan has resistance in both directions and honors reduced motion", t => {
  const { view, point, frames } = touchDesk(t,{width:844,height:390,reduced:true});
  for (const sign of [-1,1]) {
    view.setHand(centre);
    const move = (type,d) => {
      point(type,395+d*sign,195+d*sign);
      point(type,445+d*sign,195+d*sign,2);
      return view.hand;
    };
    move("down",0);
    const a = move("move",200), b = move("move",230), c = move("move",260);
    move("up",260);
    for (const axis of ["panX","panY"]) {
      assert.ok(sign * (c[axis]-b[axis]) > 0);
      assert.ok(Math.abs(c[axis]-b[axis]) < Math.abs(b[axis]-a[axis]));
      assert.ok(sign * view.hand[axis] > 0 && sign * view.hand[axis] < sign * a[axis]);
    }
    assert.equal(view.hand.zoom,1);
    assert.equal(frames.size,0);
  }
});

test("close-ups stay in reach when panned diagonally, turned end-on or rotated to landscape", t => {
  const { view, area, point, calls } = touchDesk(t,{height:844,reduced:true});
  function pan(x,y) {
    view.setHand({...centre,zoom:4.6});
    point("down",100,140);
    point("down",200,140,2);
    point("move",100+x,140+y);
    point("move",200+x,140+y,2);
    point("up",100+x,140+y);
    point("up",200+x,140+y,2);
    return view.hand;
  }
  const right = pan(750,0), bottom = pan(0,750), diagonal = pan(750,750);
  const extent = Math.hypot(diagonal.panX / right.panX, diagonal.panY / bottom.panY);
  assert.ok(Math.abs(extent-1) < 1e-6,"A diagonal stroke must not expose a blank corner");
  const side = draggedView(right,-154,0,390,844);
  assert.ok(side.panX > 0 && side.panX < right.panX);
  view.setHand(right);
  area.getBoundingClientRect = () => ({width:844,height:390,left:0,top:0});
  window.dispatchEvent(new Event("resize"));
  assert.ok(view.hand.panX < right.panX && view.hand.panX > 0);
  const count = calls.changes;
  window.dispatchEvent(new Event("resize"));
  assert.equal(calls.changes,count);
});

test("resuming a return, losing capture and blurring cannot leak clicks or late frames", t => {
  const { view, area, point, frames, step, calls } = touchDesk(t);
  point("down",40,240);
  point("up",320,240);
  step(55);
  const caught = view.hand;
  point("down",150,220);
  step(300);
  assert.equal(view.hand,caught);
  point("move",170,220);
  assert.ok(view.hand.yaw < caught.yaw);
  point("lost",170,220);
  assert.equal(view.hand.yaw,-64);
  point("up",170,220);
  point("down",190,260);
  globalThis.window.dispatchEvent(new Event("blur"));
  t.mock.timers.tick(550);
  assert.equal(calls.taps + calls.holds,0);
  assert.equal(frames.size,0);
  assert.equal(area.dispatchEvent(new Event("click",{cancelable:true})),false);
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
  // Finger overshoot springs back after release, while the sheet ends at +/-64 degrees.
  for (const yaw of [-80,80]) for (const pitch of [-24,0,24]) {
    assert.equal(frameFor({yaw,pitch}), frameFor({yaw:Math.sign(yaw)*64,pitch}));
  }
  assert.equal(targets.length, views.size);
  for (const view of views) {
    assert.ok(targets[view].some(([slot]) => slot === 12), "The journal is in every shot");
    assert.equal(pickTurntable(view, 0, 0), undefined);
    assert.equal(pickTurntable(view, 500, 600, "tool_voxnip"), undefined, "The lower cabinet never opens a work");
  }
  for (const theme of ["light","dark"]) {
    const bytes = readFileSync(sourcePath("mobile", "turntable-" + theme + ".webp"));
    assert.equal(bytes.toString("ascii",8,12),"WEBP");
    assert.ok(bytes.length < 640 * 1024, "Keep each optional angle sheet under 640 KiB");
  }
});

const physical = [
  "arch_treehabitat", "arch_uabb_exhibit", "arch_3d_printing_architecture", "arch_sovereignty_of_voices",
  "arch_mongolia_new_city", "arch_sky_village", "photo_nyc_storybook", "game_shenzhen_waters", "tool_voxnip",
  "game_detective_study", "profile", "journal",
];

test("the photo and angle sheets pick the visible spines, individual drives and front display only", () => {
  const tap = (x, y, view = homeFrame, id = "") => pickTurntable(view, x*1000/376, y*1000/390, id);
  // Pixel samples from the actual sheet, independent of its contour table.
  const centres = [[129,73],[136,74],[143,76],[149,77],[156,78],[162,79],
    [252,116],[259,106],[272,117],[276,106],[233,94],[294,337]];
  assert.deepEqual(centres.map(([x,y]) => tap(x,y)), physical);
  assert.equal(tap(162,79,homeFrame,"game_twin_gallery"), "game_twin_gallery");
  assert.equal(tap(167,151,homeFrame,"tool_voxnip"), "tool_voxnip");
  assert.equal(tap(190,50,33), "arch_sky_village", "The outermost sleeve hides the others");
  for (const [x,y,view] of [[197,236,25],[212,84,25],[264,172,25],[79,151,25],[157,99,33],[183,159,33]]) {
    assert.equal(tap(x,y,view,"game_twin_gallery"), undefined, "A speaker, figure, control, headset, guitar or side panel must not launch a work");
  }
});

test("the rotating mesh uses the painted camera, depth and current spring height", async () => {
  const { gunzipSync } = await import("node:zlib");
  const { MeshoptDecoder } = await import("meshoptimizer/decoder");
  const { makeCabinetPick } = await import("../../src/mobile/cabinetPick.ts");
  const data = gunzipSync(readFileSync(sourcePath("mobile", "cabinet.bin")));
  const [count, solid, clear, size, outline] = new Uint32Array(data.buffer, data.byteOffset, 5);
  assert.ok((solid+clear)/3 <= 190000, "Rebake the first orbit with the mobile geometry budget");
  assert.ok(readFileSync(sourcePath("mobile", "cabinet.bin")).length < 1000000, "Keep the first mesh below 1 MB");
  const slots = data.subarray(20+4*outline, 20+4*outline+count);
  const start = 20+4*outline+count;
  const vertices = new Uint8Array(16*count), indices = new Uint8Array(4*(solid+clear));
  await MeshoptDecoder.ready;
  MeshoptDecoder.decodeVertexBuffer(vertices,count,16,data.subarray(start,start+size));
  MeshoptDecoder.decodeIndexBuffer(indices,solid+clear,4,data.subarray(start+size));
  const pick = makeCabinetPick(vertices,indices,slots,solid);
  const raised = new Float32Array(11);
  const portrait = {
    right:[.8660254,0,-.5], up:[-.2385794,.8788171,-.4132316], axis:[.4394086,.4771588,.7610779],
    distance:2.69106, frame:[6.8636564,3.1715948,-.0892641,-.0017262],
  };
  const landscape = { ...portrait, distance:1.248123, frame:[1.4655474,3.1715948,-.0778957,-.0021762] };
  const upright = [[138,326],[145,328],[151,329],[158,331],[165,333],[171,334],
    [262,373],[268,362],[279,372],[284,363],[244,349],[307,593]];
  const wide = [[348,95],[355,96],[361,97],[368,99],[375,100],[383,102],
    [480,141],[485,131],[499,140],[503,132],[459,118],[524,373]];
  assert.deepEqual(upright.map(([x,y]) => pick(portrait,raised,x/390,y/844)), physical);
  assert.deepEqual(wide.map(([x,y]) => pick(landscape,raised,x/844,y/390)), physical);
  assert.equal(pick(portrait,raised,169/390,407/844,"game_twin_gallery"), "game_twin_gallery");
  assert.equal(pick(portrait,raised,155/390,300/844), physical[2]);
  raised[4]=1;
  assert.equal(pick(portrait,raised,155/390,300/844), physical[3]);
  const side = {
    right:[-.0697565,0,-.9975641], up:[-.4759964,.8788171,.0332849], axis:[.8766764,.4771588,-.0613032],
    distance:2.863038, frame:[6.8636564,3.1715948,-.0874566,.0365773],
  };
  raised[4]=0;
  assert.equal(pick(side,raised,163/390,302/844), physical[5]);
  assert.equal(pick(side,raised,154/390,382/844,"game_twin_gallery"), undefined, "Hidden screen");
  assert.equal(pick(side,raised,193.5/390,383.4/844), undefined, "USB behind guitar");
});
