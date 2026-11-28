import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { importSourceModule, sourcePath } from "../helpers/projectPaths.mjs";

test("particle presentation turns and scales positions around the model center while rotating normals", async () => {
  assert.ok(existsSync(sourcePath("particles/particlePresentation.ts")), "particle presentation must be applied to model anchors");
  const { centerAndTransformParticles } = await importSourceModule("particles/particlePresentation.ts");
  const data = {
    boundsMin: [-2, 1, -4], boundsMax: [4, 5, 2],
    positions: new Float32Array([3, 5, 2, -2, 1, -4]),
    normals: new Float32Array([1, 0, 0, 0, 0, 1]),
    rands: new Float32Array([0.1, 0.9]), pointCount: 2,
  };
  const originalPositions = [...data.positions], originalNormals = [...data.normals];
  const transformed = centerAndTransformParticles(data, { scale: 1.5, rotationY: Math.PI });
  const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-5, `${a} should equal ${b}`);
  [-3, 3, -4.5, 4.5, -3, 4.5].forEach((value, i) => close(transformed.positions[i], value));
  [-1, 0, 0, 0, 0, -1].forEach((value, i) => close(transformed.normals[i], value));
  assert.deepEqual([...data.positions], originalPositions, "cached positions must stay unchanged");
  assert.deepEqual([...data.normals], originalNormals, "cached normals must stay unchanged");
});
