import assert from "node:assert/strict";
import { readSourceFile } from "../helpers/projectPaths.mjs";

const screens = readSourceFile("scenes/gallery/GalleryScreens.tsx");
const preparation = readSourceFile("scenes/gallery/prepareGalleryScene.ts");
assert.match(screens, /useRegisterExhibitInteractionTarget\(target, near\)/);
assert.match(screens, /readSpaceReducedMotionPreference/);
assert.match(screens, /document\.hidden/);
assert.match(screens, /useLoader\(GalleryImageLoader, workVideoPoster\(panel.id\)!\)/);
assert.match(screens, /map=\{cover\}/, "Bind the decoded still directly until the first real film frame");
assert.doesNotMatch(
  screens,
  /TEMP_BLOCKER|game_shenzhen_waters|game_detective_study|createElement\("canvas"\)/,
);
const directions = readSourceFile("scenes/gallery/GalleryDirections.tsx");
for (const text of ["city", "construction"]) assert.ok(directions.includes("galleryLettering[language]." + text));
assert.match(directions, /hallTitle\(stop, language\)/);
assert.match(readSourceFile("scenes/gallery/Arrival.tsx"), /galleryLettering\[usePageLanguage\(\)\]\.signature/);
assert.doesNotMatch(screens, /image\.onload\s*=/);
assert.match(screens, /clip\.pause\(\)/);
assert.doesNotMatch(
  screens,
  /<extrudeGeometry\s+args=\{\[[^\]]+\{/,
  "Reusing the screen frame avoids detaching active vertex buffers when playback changes",
);
assert.match(screens, /geometry=\{frame\}/);
assert.match(screens, /<videoTexture attach="map"/);
assert.doesNotMatch(
  screens,
  /(?:print|cover)\.dispose\(|surface\.map\s*=|movie\?\.dispose\(/,
  "Let the renderer retire each framed print and video with its material so a queued draw cannot bind a destroyed texture.",
);
assert.doesNotMatch(
  preparation,
  /transmission:/,
  "The frosted door material should not request a second scene rendering",
);
assert.doesNotMatch(
  readSourceFile("generated/i18nResources.generated.ts"),
  /under construction|仍在建设中|网页正在施工中/i,
);
console.log("Gallery screens contract passed");
