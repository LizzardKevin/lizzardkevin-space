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

test("work models clear the title and edge navigation at their authored camera angle", async () => {
  const { workView } = await importSourceModule("particles/workView.ts");
  const { PerspectiveCamera, Vector3 } = await import("three");
  const models = [
    [-.3, -2.3, 0, .2, 2.7, .3, .4, 1, -.1],
    [-3.5, -.4, 2.1, 4.5, .2, -.4, 2.2, .7, 1.5, -2, .3, 0],
  ];
  for (const [w, h, right, bottom] of [[820,1040,640,371],[1366,768,605,520],[2160,900,723,691]]) {
    for (const model of models) {
      const points = new Float32Array(model);
      const shift = 1.9, distance = 10, angle = .37;
      const frame = workView(points, distance, shift, angle, 36, w, h, { right, bottom });
      const camera = new PerspectiveCamera(36, w / h, .05, 100);
      camera.position.set(-shift, distance * Math.sin(angle), distance * Math.cos(angle));
      camera.lookAt(-shift, 0, 0);
      camera.zoom = frame.zoom;
      camera.setViewOffset(w, h, frame.x, frame.y, w, h);
      camera.updateMatrixWorld(true);
      for (let i = 0; i < points.length; i += 3) {
        const p = new Vector3().fromArray(points, i).project(camera);
        const x = (1 + p.x) * w / 2, y = (1 - p.y) * h / 2;
        assert.ok(x >= (w <= 900 ? .059 * w : right - 12.1) && x <= (w <= 900 ? .941 : .922) * w, "clear the reading column and navigation");
        assert.ok(y >= (w <= 900 ? bottom + 26 : h * .123) && y <= h * .951, "keep the full silhouette in frame");
      }
    }
  }
});
