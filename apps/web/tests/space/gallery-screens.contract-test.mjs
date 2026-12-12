import assert from "node:assert/strict";
import { readSourceFile } from "../helpers/projectPaths.mjs";

const screens = readSourceFile("scenes/gallery/GalleryScreens.tsx");
const preparation = readSourceFile("scenes/gallery/prepareGalleryScene.ts");
assert.match(screens, /useRegisterExhibitInteractionTarget\(target\)/);
assert.match(screens, /readSpaceReducedMotionPreference/);
assert.match(screens, /document\.hidden/);
assert.match(screens, /useLoader\(THREE\.TextureLoader, workCover\(panel\.id\)\)/);
assert.ok(
  screens.indexOf("ctx.drawImage(") < screens.indexOf('<canvasTexture attach="map"'),
  "Decode and draw the photograph before uploading a cover to avoid empty frames on first view.",
);
assert.doesNotMatch(screens, /image\.onload\s*=/);
assert.match(screens, /clip\.pause\(\)/);
assert.match(screens, /<videoTexture attach="map"/);
assert.doesNotMatch(
  screens,
  /print\.dispose\(|surface\.map\s*=|movie\?\.dispose\(/,
  "Let the renderer retire each framed print and video with its material so a queued draw cannot bind a destroyed texture.",
);
assert.doesNotMatch(
  preparation,
  /transmission:/,
  "Opaque archive screens must not request a scene transmission pass",
);
assert.doesNotMatch(
  readSourceFile("generated/i18nResources.generated.ts"),
  /under construction|仍在建设中|网页正在施工中/i,
);
console.log("Gallery screens contract passed");
