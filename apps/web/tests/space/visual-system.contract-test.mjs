import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { cssBlock, cssRule, declarationValue } from "../helpers/cssAssertions.mjs";
import {
  importSourceModule,
  projectPath,
  readProjectFile,
} from "../helpers/projectPaths.mjs";

const tokenPath = "apps/web/src/space/spaceVisualTokens.ts";
assert.ok(existsSync(projectPath(tokenPath)), `${tokenPath} must be the visual-system authority`);

const { SPACE_VISUAL_CSS_PROPERTIES, SPACE_VISUAL_TOKENS } = await importSourceModule(
  "space/spaceVisualTokens.ts",
);

assert.deepEqual(SPACE_VISUAL_TOKENS.colors, {
  brandAccent: "#d8dee2",
  ink: "#26292b",
  paper: "#f3f4f3",
  atmosphere: "#e3e6e8",
  architecture: "#c5c7c9",
  wall: "#dad9d5",
  floor: "#787e84",
  ceiling: "#c8c9c8",
  metal: "#545b61",
  signal: "#566b7c",
  inkOutline: "#41464a",
});
assert.deepEqual(SPACE_VISUAL_TOKENS.toonBands, {
  shadow: "#494743",
  mid: "#87857f",
  light: "#c9c6be",
  highlight: "#f3f4f3",
});
assert.deepEqual(SPACE_VISUAL_TOKENS.fog, {
  density: 0.0082,
  near: 12,
  far: 42,
});
assert.deepEqual(SPACE_VISUAL_TOKENS.lighting, {
  ambientIntensity: 0.83,
  hemisphere: { sky: "#f3f6fc", ground: "#c4c5c6", intensity: 0.89 },
  key: { position: [3.3, 10, -2.3], color: "#fff9ec", intensity: 1.84 },
  fill: { position: [5, 3, -7], color: "#e3ecfc", intensity: 0.36 },
});
assert.deepEqual(SPACE_VISUAL_TOKENS.hud, {
  topPx: 19,
  heightPx: 36,
  panelMaxWidthPx: 360,
  panelPaddingPx: 12,
  rowGapPx: 10,
  controlMinHeightPx: 32,
  settingsSizePx: 32,
  fontSizePx: 20,
  panelFontSizePx: 12,
  fontWeight: 400,
  letterSpacingEm: 0.045,
  focusOutlinePx: 3,
  focusOffsetPx: 3,
});

assert.deepEqual(SPACE_VISUAL_CSS_PROPERTIES, {
  "--space-accent": "#d8dee2",
  "--space-ink": "#26292b",
  "--space-paper": "#f3f4f3",
  "--space-atmosphere": "#e3e6e8",
  "--space-architecture": "#c5c7c9",
  "--space-wall": "#dad9d5",
  "--space-floor": "#787e84",
  "--space-ceiling": "#c8c9c8",
  "--space-metal": "#545b61",
  "--space-signal": "#566b7c",
  "--space-hud-surface": "rgb(36 39 42 / 0.78)",
  "--space-hud-panel": "rgb(36 39 42 / 0.94)",
  "--space-hud-border": "rgb(242 244 245 / 0.28)",
  "--space-hud-panel-border": "rgb(242 244 245 / 0.22)",
  "--space-hud-selected": "rgb(205 215 221 / 0.20)",
});

function relativeLuminance(hex) {
  const channels = hex.slice(1).match(/.{2}/g).map((part) => Number.parseInt(part, 16) / 255);
  const linear = channels.map((value) =>
    value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
  );
  return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
}

function contrastRatio(foreground, background) {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

assert.ok(contrastRatio(SPACE_VISUAL_TOKENS.colors.paper, SPACE_VISUAL_TOKENS.colors.ink) >= 4.5);
assert.ok(contrastRatio(SPACE_VISUAL_TOKENS.colors.ink, SPACE_VISUAL_TOKENS.colors.brandAccent) >= 4.5);

const config = await importSourceModule("scenes/gallery/galleryConfig.ts");
assert.equal(config.GALLERY_TOON.background, SPACE_VISUAL_TOKENS.colors.atmosphere);
assert.equal(config.GALLERY_TOON.fogColor, SPACE_VISUAL_TOKENS.colors.atmosphere);
assert.equal(config.GALLERY_TOON.fogDensity, SPACE_VISUAL_TOKENS.fog.density);
assert.deepEqual(config.GALLERY_TOON.gradientStops, SPACE_VISUAL_TOKENS.toonBands);
assert.deepEqual(config.GALLERY_TOON.stylizedMaterials, {
  architecture: SPACE_VISUAL_TOKENS.colors.architecture,
  floor: SPACE_VISUAL_TOKENS.colors.floor,
  stair: SPACE_VISUAL_TOKENS.colors.floor,
  wall: SPACE_VISUAL_TOKENS.colors.wall,
  ceiling: SPACE_VISUAL_TOKENS.colors.ceiling,
});
assert.equal(config.GALLERY_ALUMINUM_MATERIAL.color, SPACE_VISUAL_TOKENS.colors.metal);
assert.equal("ENABLE_GALLERY_BLOOM" in config, false, "quality config must be the sole bloom authority");
assert.equal("GALLERY_BLOOM" in config, false, "dead bloom values must not contradict the quality profile");

const desktopApp = readProjectFile("apps/web/src/app/DesktopApp.tsx");
const session = readProjectFile("apps/web/src/space/SpaceSession.tsx");
const spaceScene = readProjectFile("apps/web/src/scenes/SpaceScene.tsx");
const galleryModel = readProjectFile("apps/web/src/scenes/gallery/GalleryModel.tsx");
const materials = readProjectFile("apps/web/src/scenes/gallery/galleryStyleMaterials.ts");
const player = readProjectFile("apps/web/src/scenes/Player/PlayerController.tsx");
const css = readProjectFile("apps/web/src/styles/global.css");
const packageJson = JSON.parse(readProjectFile("package.json"));

assert.match(
  packageJson.scripts["test:contracts"],
  /node apps\/web\/tests\/space\/visual-system\.contract-test\.mjs/,
  "the release-reachable contract suite must execute the visual-system contract",
);
assert.match(
  packageJson.scripts["verify:quick"],
  /npm run test:contracts/,
  "verify:quick must retain the release path to visual-system contracts",
);
assert.match(
  packageJson.scripts["test:browser-baseline"],
  /apps\/web\/tests\/performance\/browser-baseline\.test\.mjs/,
);
assert.match(
  packageJson.scripts["posttest:browser-baseline"],
  /apps\/web\/tests\/performance\/browser-candidate-report\.test\.mjs/,
  "the manual browser-report lifecycle must validate both baseline and candidate evidence",
);

assert.match(desktopApp, /SPACE_VISUAL_CSS_PROPERTIES/);
assert.match(desktopApp, /className="desktop-app"/);
assert.match(desktopApp, /style=\{\{[\s\S]*\.\.\.SPACE_VISUAL_CSS_PROPERTIES/);
assert.equal((session.match(/<GalleryAtmosphere\s*\/>/g) ?? []).length, 1);
assert.doesNotMatch(session, /expensiveLeaves\.galleryAtmosphere/);
assert.match(session, /<SpaceScene[\s\S]*profile=\{profile\}/);
assert.match(spaceScene, /<GalleryModel[\s\S]*profile=\{profile\}/);
assert.match(galleryModel, /profile\.expensiveLeaves\.galleryPointLights/);
assert.match(galleryModel, /GALLERY_BULB\.maxCount/);
assert.doesNotMatch(materials, /neutralizeColor|neutralizeMaterial/);
assert.match(materials, /function applyGalleryPreservedMaterialStyle/);
assert.doesNotMatch(materials, /applyGalleryNeutralMaterialTone/);
assert.match(player, /!preview && grounded\.current && horizontalVelocity\.current\.lengthSq\(\)[\s\S]*?advanceViewMotion\(view, settings, idle,/);

const topbar = cssRule(css, ".topbar");
const cluster = cssRule(css, ".topbar__cluster");
const topbarSurface = cssRule(css, ".topbar__settingsPanel::before");
const topbarFocus = cssRule(css, ".topbar__button:focus-visible,\n.topbar__settingsButton:focus-visible,\n.topbar__music:focus-visible");
const button = cssRule(css, ".topbar__button");
const settings = cssRule(css, ".topbar__settingsButton,\n.topbar__music");
const panel = cssRule(css, ".topbar__settingsPanel");
const settingsPlate = cssRule(css, ".topbar__settings");
const musicButton = cssRule(css, ".topbar__music");
const hudMark = readProjectFile("apps/web/src/components/SmokeMark.tsx");
assert.match(hudMark, /shellTransmission\(SPACE_SMOKE\)/);
assert.doesNotMatch(hudMark, /\b(?:x|y)\s*%|Math\.random\(|\b(?:dots|dither)\b/,
  "The CD key silhouettes and lettering share smooth OPT2 B resin. Do not texture them with dots.");
const selected = cssRule(css, '.topbar__settingsSegment button[aria-pressed="true"]');

assert.equal(declarationValue(topbar, "top"), "clamp(13px, 1.75vh, 22px)");
assert.equal(declarationValue(topbar, "height"), "36px");
assert.equal(declarationValue(cssRule(css, ".desktop-app"), "--topbar-ink"), "rgb(28 32 35 / .93)");
assert.equal(declarationValue(topbarSurface, "background"), "var(--topbar-ink)",
  "only the opened settings panel keeps a backdrop");
assert.equal(declarationValue(topbarSurface, "border-radius"), "3px");
assert.doesNotMatch(css, /\.topbar__(?:cluster|settings|music)::before/, "Do not put plates behind the floating marks.");
assert.doesNotMatch(cluster, /background|box-shadow|clip-path/);
assert.equal(declarationValue(button, "background"), "transparent");
assert.equal(declarationValue(settings, "background"), "transparent");
assert.equal(declarationValue(button, "font-family"), "var(--type-space-ink)");
assert.doesNotMatch(cluster, /border:/, "navigation does not need an extra frame");
assert.equal(declarationValue(button, "min-height"), "32px");
assert.equal(declarationValue(button, "color"), "var(--space-ink)");
assert.equal(declarationValue(button, "font-size"), "clamp(16px, 1.02vw, 23px)");
assert.equal(declarationValue(button, "font-weight"), "400");
assert.equal(declarationValue(button, "mix-blend-mode"), "normal");
assert.equal(declarationValue(button, "text-shadow"), "none");
assert.equal(declarationValue(settings, "width"), "32px");
assert.equal(declarationValue(settings, "height"), "32px");
assert.equal(declarationValue(settings, "border-radius"), "0");
assert.equal(declarationValue(settingsPlate, "--settings-width"), "210px");
assert.equal(declarationValue(topbarSurface, "inset"), "0", "the settings backdrop must fit all panel rows");
assert.doesNotMatch(panel, /(?:height|block-size):/, "settings height must follow its contents");
assert.equal(declarationValue(musicButton, "background"), "transparent");
assert.equal(declarationValue(musicButton, "border"), "0");
assert.equal(declarationValue(panel, "width"), "var(--settings-width)");
assert.equal(declarationValue(panel, "inset"), "36px auto auto 0");
assert.equal(declarationValue(panel, "box-sizing"), "border-box");
assert.doesNotMatch(panel, /background:/, "the shared backdrop sets the panel colour");
assert.doesNotMatch(selected, /background:/);
assert.equal(declarationValue(selected, "color"), "var(--topbar-highlight)");
assert.equal(declarationValue(selected, "font-weight"), "700");

assert.equal(declarationValue(topbarFocus, "outline"), "2px solid var(--space-ink)");
assert.equal(declarationValue(topbarFocus, "outline-offset"), "2px");

for (const selector of [
  ".topbar__settingsSegment button:focus-visible",
  ".playback-bar__track:focus-visible",
  ".space-boot-failure button:focus-visible",
]) {
  const rule = cssBlock(css, selector);
  assert.equal(declarationValue(rule, "outline"), "3px solid var(--space-paper)", selector);
  assert.equal(declarationValue(rule, "outline-offset"), "3px", selector);
}

console.log("SPACE visual system contract tests passed");
