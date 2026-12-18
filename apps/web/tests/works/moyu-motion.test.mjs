import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createHash } from "node:crypto";
import { createHarbour, seaFloor } from "../../src/exhibits/moyu/harbourWaves.ts";
import { bakeMoyu } from "../../../../scripts/bake-moyu-cloud.mjs";
import { views } from "../../src/mobile/cloudSource.ts";
import { createProjection } from "../../src/mobile/cloudProjection.ts";
import { arrange, count } from "../../src/pages/works/catalogueMotion.ts";
import { createMoyuMotion, moyu } from "../../src/pages/works/moyuMotion.ts";
import { packCloud } from "../../vite.point-clouds.ts";

const bytes = readFileSync(new URL("../../public/particles/game_shenzhen_waters.particles.bin", import.meta.url));
const packed = packCloud(bytes, "work");
const cloud = new Int16Array(packed.buffer, packed.byteOffset, packed.byteLength / 2);

test("Moyu is reproducible from the exhibited boat and shares the still across renderers", async () => {
  assert.equal(bytes.readUint32LE(8), 60000);
  assert.ok(bytes.equals(await bakeMoyu()), "Rebuild the fishing scene with node scripts/bake-moyu-cloud.mjs");
  assert.equal(cloud.length, count * 4);
  const harbour = createHarbour();
  assert.ok(moyu.halfWidth < harbour.halfWidth && moyu.halfDepth < harbour.halfDepth);
  assert.ok(moyu.halfWidth > 6.84 && moyu.halfDepth > 2.46, "Keep the hook and both gunwales over water");
  const dots = new Float32Array(bytes.buffer, bytes.byteOffset + 36);
  // At rest every reserved fishing sample is on the native surface.
  for (let i = moyu.sea * 3; i < 60000; i++) {
    const x = dots[i*7], y = dots[i*7+1], z = dots[i*7+2];
    const top = harbour.level(x, z);
    if (i >= moyu.cut * 3 && i < moyu.rod * 3) {
      assert.ok(Math.abs(x) === moyu.halfWidth || Math.abs(z) === moyu.halfDepth);
      assert.ok(y >= seaFloor - .00001 && y <= top + .00001);
    } else assert.ok(Math.abs(y - top) < .00001, "Resting points must come from the exhibit water");
  }
  for (const aspect of [.55, 1.8]) {
    const still = arrange(cloud, views.game_shenzhen_waters, aspect);
    const motion = createMoyuMotion(cloud, aspect);
    const frame = new Float32Array(still.length);
    motion.apply(frame, 2);
    motion.apply(frame, 0);
    assert.deepEqual(frame, still);
    assert.deepEqual(motion.model, still);
  }
});

test("the boat rises and tilts as the hooked fish travels from water to deck without jumping at the loop", () => {
  const layout = { order: new Uint16Array(count), scale: 1 };
  const aspect = 1.8;
  arrange(cloud, views.game_shenzhen_waters, aspect, layout);
  const { apply, model, rims } = createMoyuMotion(cloud, aspect);
  const frame = model.slice();
  const indices = new Uint32Array(count);
  layout.order.forEach((source, i) => { indices[source] = i * 4; });
  const hook = indices[moyu.catch], line = indices[moyu.catch - 1];
  const mast = indices[moyu.lamps], bow = indices[0];
  apply(frame, 1.375 - .00001);
  const water = frame[hook + 1], start = frame[hook];
  const before = frame.slice();
  apply(frame, 1.375);
  assert.ok(frame.every((v, i) => Math.abs(v - before[i]) < 4));
  apply(frame, 2.15);
  assert.ok(frame[hook + 1] > water + 8500);
  assert.ok(Math.abs((frame[mast + 1] - before[mast + 1]) - (frame[bow + 1] - before[bow + 1])) > 100);
  apply(frame, 2.95);
  assert.ok(frame[hook] < start - 8500);
  const pixels = new Uint32Array(900 * 500);
  const paint = createProjection(frame, 900, 500, 0, 0, "morph", { catalogue: true });
  for (const t of [.65, .85, 2, 3.8, 4.7]) {
    apply(frame, t);
    assert.equal(rims[hook / 4], 1);
    // The float and fish have different silhouettes but both touch the line.
    const connected = indices.subarray(moyu.catch, moyu.spray).some(k =>
      Math.hypot(frame[k] - frame[line], frame[k + 1] - frame[line + 1]) < 300);
    assert.ok(connected, "The line must reach the catch or float");
    assert.ok(frame.every(Number.isFinite));
    paint(pixels, .13, 1, 0, 0xff6600, 0, undefined, rims);
    const blue = pixels.reduce((n, pixel) => n + ((pixel & 0xffffff) === 0xff6600), 0);
    assert.ok(blue > 500 && blue < 16000);
  }
});

test("Moyu uses the original motion-graphics film delivered with the full-boat build", () => {
  const film = readFileSync(new URL("../../public/exhibits/game_shenzhen_waters/video/reel.mp4", import.meta.url));
  assert.equal(createHash("sha256").update(film).digest("hex"),
    "6f1360f6b73f2e49cee2dbf8b72eca265f2e03cb0cbdc50142c4ff0cd2050a15",
    "Use the original d413ff8 gameplay trailer or verify the new game delivery before changing the pinned film");
});
