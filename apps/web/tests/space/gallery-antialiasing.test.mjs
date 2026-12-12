import assert from "node:assert/strict";
import test from "node:test";
import { importSourceModule, readSourceFile } from "../helpers/projectPaths.mjs";

test("antialiasing switches are explicit and enabled", async () => {
  const config = await importSourceModule("scenes/gallery/galleryConfig.ts");

  assert.equal(config.ENABLE_GALLERY_RENDERER_ANTIALIAS, true);
  assert.equal(config.ENABLE_GALLERY_FXAA, true);
});

test("renderer honors the antialias switch instead of a hardcoded false", () => {
  const source = readSourceFile("rendering/createWebGPURenderer.ts");

  assert.match(source, /ENABLE_GALLERY_RENDERER_ANTIALIAS/, "renderer reads the config switch");
  assert.match(
    source,
    /antialias:\s*ENABLE_GALLERY_RENDERER_ANTIALIAS && !props\.compositeOnly/,
    "only direct rendering should allocate canvas MSAA",
  );
  assert.match(source, /depth: !props\.compositeOnly/);
  assert.match(readSourceFile("space/SpaceCanvasHost.tsx"),
    /compositeOnly: quality\.post\.ambientOcclusion\.enabled \|\| quality\.post\.exhibitFocus\.enabled/,
    "the final canvas may skip depth and MSAA only when both backends use the offscreen scene");
});

test("both profiles append FXAA and counts it as post work", () => {
  const pipeline = readSourceFile("rendering/GalleryRenderPipeline.tsx");

  assert.match(pipeline, /const useFxaa = ENABLE_GALLERY_FXAA;/);
  assert.doesNotMatch(pipeline, /fullPostProcessing && ENABLE_GALLERY_FXAA/);
  assert.match(pipeline, /three\/addons\/tsl\/display\/FXAANode\.js/, "stock FXAA node");
  assert.match(pipeline, /ENABLE_GALLERY_FXAA/, "FXAA has its own config switch");
  assert.match(
    pipeline,
    /renderOutput\(out, ctx\.toneMapping, ctx\.outputColorSpace\)[\s\S]*rtt\(out\)[\s\S]*fxaaInput\.renderTarget\.depthBuffer = false[\s\S]*fxaa\(fxaaInput\)/,
    "FXAA receives display-referred sRGB after tone mapping/output conversion",
  );
  assert.match(
    pipeline,
    /pipeline\.outputColorTransform = !useFxaa/,
    "the pipeline must not apply output conversion twice after FXAA",
  );
  assert.match(
    pipeline,
    /pass\(scene, camera, \{\s*samples: useFxaa \|\| !ENABLE_GALLERY_RENDERER_ANTIALIAS \? 0 : 4,/,
    "use one offscreen sample with FXAA and four only without it",
  );
  assert.match(
    pipeline,
    /postFxEnabled\s*=\s*motionBlurEnabled \|\| useBloom \|\| useColorGrade \|\| useVignette \|\| useFxaa/,
    "FXAA keeps the pipeline mounted even when bloom is off",
  );
});
