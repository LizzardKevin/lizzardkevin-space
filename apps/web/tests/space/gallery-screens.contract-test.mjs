import assert from "node:assert/strict";
import { readSourceFile } from "../helpers/projectPaths.mjs";

const screens=readSourceFile("scenes/gallery/GalleryScreens.tsx");
const preparation=readSourceFile("scenes/gallery/prepareGalleryScene.ts");
assert.match(screens,/useRegisterExhibitInteractionTarget\(target\)/);
assert.match(screens,/readSpaceReducedMotionPreference/);
assert.match(screens,/document\.hidden/);
assert.match(screens,/clip\.pause\(\)/);
assert.match(screens,/movie\?\.dispose\(\)/);
assert.doesNotMatch(preparation,/transmission:/,"Opaque archive screens must not request a scene transmission pass");
assert.doesNotMatch(readSourceFile("generated/i18nResources.generated.ts"),/under construction|仍在建设中|网页正在施工中/i);
console.log("Gallery screens contract passed");
