import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { importSourceModule, publicPath, readSourceFile } from "../helpers/projectPaths.mjs";

const screens = readSourceFile("scenes/gallery/GalleryScreens.tsx");
const preparation = readSourceFile("scenes/gallery/prepareGalleryScene.ts");
assert.match(screens, /useRegisterExhibitInteractionTarget\(target, near\)/);
assert.match(screens, /document\.hidden/);
assert.match(screens, /useLoader\(GalleryImageLoader, publicAssetUrl\(panel.poster\)\)/);
const { LIVE_SCREEN, PRINTING_SCREEN, VOXNIP_POSTER } = await importSourceModule("scenes/gallery/galleryScreenLayout.ts");
for (const { id, poster } of [LIVE_SCREEN, PRINTING_SCREEN, VOXNIP_POSTER]) {
  assert.ok(existsSync(publicPath(poster)), id + " needs its gallery poster at " + poster);
}
assert.match(screens, /map=\{cover\}/, "Bind the decoded still directly until the first real film frame");
assert.doesNotMatch(
  screens,
  /TEMP_BLOCKER|game_shenzhen_waters|game_detective_study|createElement\("canvas"\)/,
);
const directions = readSourceFile("scenes/gallery/GalleryDirections.tsx");
for (const text of ["city", "construction"]) assert.ok(directions.includes("galleryLettering[language]." + text));
assert.match(directions, /hallTitle\(stop, language\)/);
assert.match(readSourceFile("scenes/gallery/Arrival.tsx"), /ink\.fillText\(entranceWordmark,/);
for (const page of ["Arrival", "Banyan", "GalleryDirections"]) {
  const source = readSourceFile("scenes/gallery/" + page + ".tsx");
  assert.match(source, /useCanvasFamily\(\)/, page + " must repaint with the approved gallery face");
  assert.match(source, /ink(?:Font|Line)\(/);
  assert.doesNotMatch(source, /\.font\s*=\s*["']/, "Apply weight and family through the shared ink style");
}
assert.match(readSourceFile("lobby/corridorCode.ts"), /inkFont\(\d+, spaceInkFamily\(\)\)/);
assert.match(readSourceFile("lobby/StartLobbyBarrage.tsx"), /inkFont\(fontSize, family\)/);
assert.match(readSourceFile("styles/spaceInk.ts"), /normal 400 /);
assert.match(readSourceFile("styles/spaceInk.css"), /font-family: "SPACE Ink";[\s\S]*SPACE-Ink\.woff2[\s\S]*font-weight: 400/);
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
