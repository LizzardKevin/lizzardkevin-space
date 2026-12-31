import assert from "node:assert/strict";
import test from "node:test";
import { paintCover, resizeCloudImage } from "../../src/mobile/cloudProjection.ts";

test("an unchanged physical cloud size preserves the existing canvas and pixel data", () => {
  const writes = [];
  const context = {
    canvas: { set width(value) { writes.push(value); }, set height(value) { writes.push(value); } },
    createImageData: (width, height) => ({ width, height }),
  };
  const image = resizeCloudImage(context, undefined, 715.8, 540);
  assert.equal(resizeCloudImage(context, image, 716.2, 540.1), image);
  assert.deepEqual(writes, [716,540]);
  const rotated = resizeCloudImage(context, image, 540, 716);
  assert.notEqual(rotated, image);
  assert.deepEqual(writes, [716,540,540,716]);
});

test("the home cycle visits each project, and scatter preserves its endpoints", async () => {
  const { shuffledCycle, fly, turn, flightMs, holdMs, makeWake } =
    await import("../../src/mobile/pointChoreography.ts");
  const { generatedExhibitLabels } = await import("../../src/generated/exhibitLabels.generated.ts");
  const keys = Object.keys(generatedExhibitLabels);
  const deck = shuffledCycle(keys, keys[0], () => .999);
  assert.notEqual(deck[0], keys[0]);
  assert.deepEqual([...deck].sort(), keys.sort());
  assert.equal(holdMs, 5000);
  assert.equal(flightMs, 1500);
  assert.equal(turn, Math.PI/6);
  const a = new Float32Array(32), b = a.slice().fill(43), output = a.slice();
  fly(output,a,b,0); assert.deepEqual(output,a);
  fly(output,a,b,.5); assert.ok(output.every(Number.isFinite)); assert.notDeepEqual(output,b);
  fly(output,a,b,1); assert.deepEqual(output,b);
  const brush = makeWake(1);
  brush.push(100,80,42);
  brush.step(.03).velocity[0] = 150;
  brush.release();
  assert.ok(brush.step(.03).offset[0]>1);
  for(let i=0;i<40;i++) brush.step(.03);
  assert.ok(Math.abs(brush.step(.03).offset[0])<.02);
});

test("loading points stay inside the canvas and reverse contrast on dark paper", () => {
  const points = new Float32Array([-12000, 0, 0, 0, 12000, 0, 0, 32767]);
  for (const [width, height] of [[320, 350], [560,260]]) {
    const pixels = new Uint32Array(width * height);
    for (const ink of [0x101010, 0xfafafa]) {
      paintCover({ width, height }, points, 0, 1, ink, pixels);
      let lit = 0;
      for (let i=0; i<pixels.length; ++i) {
        if (pixels[i] >>> 24) {
          assert.equal(i % width > width / 2, ink === 0xfafafa);
          ++lit;
        }
      }
      assert(lit > 0);
    }
  }
});
