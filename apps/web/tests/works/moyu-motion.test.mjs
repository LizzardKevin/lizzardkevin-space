import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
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
  assert.equal(cloud[moyu.sea * 4], -32767);
  assert.equal(cloud[moyu.sea * 4 + 4], 32767);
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
  const mast = indices[moyu.lamps], bow = indices[moyu.rod];
  apply(frame, 4.375);
  const water = frame[hook + 1], start = frame[hook];
  const before = frame.slice();
  apply(frame, 4.375 - .00001);
  assert.ok(frame.every((v, i) => Math.abs(v - before[i]) < 4));
  apply(frame, 5.15);
  assert.ok(frame[hook + 1] > water + 8500);
  assert.ok(Math.abs((frame[mast + 1] - before[mast + 1]) - (frame[bow + 1] - before[bow + 1])) > 100);
  apply(frame, 5.95);
  assert.ok(frame[hook] < start - 8500);
  const pixels = new Uint32Array(900 * 500);
  const paint = createProjection(frame, 900, 500, 0, 0, "morph", { catalogue: true });
  for (const t of [0, .85, 2, 3.8, 4.7]) {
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
