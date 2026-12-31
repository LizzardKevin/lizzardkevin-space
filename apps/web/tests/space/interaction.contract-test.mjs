import { cssRule, declarationValue } from "../helpers/cssAssertions.mjs";
import assert from "node:assert/strict";
import { files } from "../helpers/spaceContractFixture.mjs";
import { readProjectFile } from "../helpers/projectPaths.mjs";

assert(files.hoverHighlight.includes("restoreFrameRef"), "exhibit hover material restore should be deferred off the hot raycast path");
assert(files.hoverHighlight.includes("requestAnimationFrame"), "exhibit hover material restore should be scheduled with requestAnimationFrame");
assert(
  files.hoverHighlight.includes("target.suppressHoverHighlight"),
  "projector targets must be able to keep cursor feedback without changing mesh emissive material",
);
assert(
  !files.spaceScene.includes("ExhibitTargetLabel") && !files.css.includes(".exhibit-target-label"),
  "targeting an exhibit must not render a floating name over the scene",
);
assert(
  files.exhibitRaycast.includes("resolveAimTarget(hit, previous)") &&
    files.exhibitRaycast.includes("if (target !== previous)") &&
    files.exhibitRaycast.includes("updateExhibitFocusSample(focusSampleRef, target, hit?.point"),
  "exhibit raycast target change detection must distinguish projector and exhibit targets",
);
const hudSource = readProjectFile("apps/web/src/space/SpaceHud.tsx");
const desktopSource = readProjectFile("apps/web/src/pages/SpaceDesktopExperience.tsx");
const summarySource = readProjectFile("apps/web/src/space/exhibitContentSummary.ts");
assert(
  desktopSource.includes("exhibitSummary(exhibitTarget.exhibitId,") && !desktopSource.includes("setExhibitHint"),
  "Read the current work's hint in the same render as the target change",
);
assert(
  hudSource.includes("space-exhibit-hint__title") && hudSource.includes("space-exhibit-hint__subtitle"),
  "crosshair exhibit hint should render target title and subtitle",
);
assert(
  summarySource.includes("generatedStartLobbyExhibitText") && !summarySource.includes("fetch("),
  "Use the existing bilingual lobby data and avoid fetching details while aiming",
);
assert(
  desktopSource.includes('interactionKind === "exhibit"'),
  "hover hint must only respond to exhibit targets, not the projector",
);
assert(
  files.css.includes(".space-exhibit-hint__title") &&
    files.css.includes(".space-exhibit-hint__subtitle") &&
    /\.space-exhibit-hint\s*\{[^}]*left: calc\(50% \+[^}]*top: calc\(50% \+/.test(files.css),
  "Keep the exhibit title next to the crosshair and clear of the point of focus",
);

assert(
  files.exhibitInteractionRegistryProvider.includes("ExhibitInteractionRegistryProvider") &&
    files.exhibitInteractionRegistry.includes("useRegisterExhibitInteractionTarget") &&
    files.spaceScene.includes("ExhibitInteractionRegistryProvider"),
  "SPACE hover raycast should use a scoped interaction registry instead of full-scene traversal",
);
assert(
  files.exhibitRaycast.includes("useExhibitInteractionTargets") &&
    files.exhibitRaycast.includes("raycaster.intersectObjects(interactionTargets, true, hits)") &&
    !files.exhibitRaycast.includes("scene.children"),
  "ExhibitRaycast should test registered real exhibit meshes, not every object in the scene",
);
assert(
  files.desktop.includes("paused={routeBlocked || !!volume}") &&
    files.canvasHost.includes('frameloop={paused ? "never" : "always"}') &&
    files.canvasHost.includes("paused ? \" space-canvasWrap--disabled\" : \"\""),
  "SPACE Canvas must pause its render loop while another page or exhibit owns the screen",
);
assert(
  !files.sceneExhibitPlacement.includes("exhibitInteractionRoot") &&
    !files.sceneExhibitPlacement.includes("interaction_proxy") &&
    !files.exhibitRaycast.includes("exhibitInteractionRoot"),
  "SPACE exhibit hover raycast should not use the reverted proxy target path",
);
assert(
  files.hud.includes("projector-controls-hint") && files.css.includes(".projector-controls-hint"),
  "projector hover must expose a small crosshair Q/E hint outside the 3D mesh",
);
assert.match(desktopSource, /const selectorHintVisible = [^;]*&& selectorTargeted;/,
  "A moving platform cannot take the label away from the work under the reticle");
assert.match(desktopSource, /if \(!selectorHintVisible\) return;\s*const onKeyDown/,
  "Only the highlighted platform owns Q/E");
assert.doesNotMatch(hudSource, /className="space-exhibit-hint"[^>]*key=/,
  "Do not replay the fade-in between two exhibits");
assert.match(hudSource, /className="space-exhibit-hint"[\s\S]*?className="projector-controls-hint"/);
assert.match(hudSource, /const title = selectorHint \? label : work\?\.title/, "Announce the turntable work only once");
for (const name of ["space-toast", "space-exhibit-hint", "projector-readout", "projector-controls-hint",
  "projector-readout__caption", "space-onboarding-sign", "space-onboarding-sign__keycap"]) {
  for (const rule of files.css.matchAll(/([^{}]+)\{([^{}]+)\}/g)) {
    if (!rule[1].split(",").some(selector => selector.trim() === "." + name)) continue;
    assert.doesNotMatch(rule[2], /(?:background(?:-color)?|border|box-shadow):\s*(?!transparent\b|0\b|none\b)\S/,
      name + " must stay unboxed over the gallery.");
  }
}
assert(!files.css.includes(".jump-hint"), "the retired jump notice must not leave CSS behind");
assert(!files.hud.includes("JumpHint"), "the retired jump notice must not remain mounted in the HUD");
assert.match(files.toast, /className=["']space-toast["']/);
assert(
  files.desktop.includes("event.repeat"),
  "holding Q/E should not flood projector commands through OS key repeat",
);

assert(!files.topbar.includes(" disabled={isChangingLanguage}"), "Changing language must keep focus on the control so Escape can close the panel");
assert(files.topbar.includes('document.addEventListener("keydown", closeOnEscape)'), "Close the language panel even after focus leaves the language switch");
assert(files.topbar.includes("isChangingLanguage"), "language toggle must guard against repeated async changes");
assert(files.topbar.includes("await i18n.changeLanguage(next)"), "language toggle must await i18n language changes");
const languageRuntime = readProjectFile("apps/web/src/i18n/i18n.ts");
assert.match(languageRuntime, /document\.documentElement\.lang = [\s\S]*i18n\.on\("languageChanged", syncDocumentLanguage\)/,
  "Keep the document language in sync from both desktop and phone controls");
for (const file of ["components/TopBar.tsx", "app/DesktopApp.tsx", "pages/SpaceDesktopExperience.tsx", "desktop/MachineRoom.tsx"]) {
  assert.match(readProjectFile("apps/web/src/" + file), /usePageLanguage\(\)/, file + " must refresh with the selected language");
}
assert(files.topbar.includes("topbar__settingsButton"), "TopBar must expose a compact settings icon button");
assert(files.topbar.includes("topbar__settingsPanel"), "TopBar must render language and visual controls in a settings panel");
assert(files.topbar.includes("setQualityPreset"), "settings panel must update the SPACE renderer profile");
assert(files.topbar.includes('setQualityPreset("full")'), "settings panel must expose the full profile");
assert(files.topbar.includes('setQualityPreset("simplified")'), "settings panel must expose the simplified profile");
assert(!files.topbar.includes("toggleAntialias"), "settings panel must not expose a separate antialias preference");
assert(files.topbar.includes("settings.motionBlur"), "settings panel must label the motion blur control");
assert(files.topbar.includes("setMotionBlurEnabled"), "settings panel must update the motion blur preference");
assert(!files.topbar.includes('type="checkbox"'), "profile selection must use exactly two buttons, not a checkbox");
assert(!files.topbar.includes("topbar__button--language"), "language should no longer be a standalone topbar text toggle");

const topbarButtonRule = cssRule(files.css, ".topbar__button");
const topbarSettingsRule = cssRule(files.css, ".topbar__settingsButton,\n.topbar__music");
assert.equal(
  declarationValue(topbarButtonRule, "mix-blend-mode"),
  "normal",
  "Only the mark itself adapts to the scene",
);
assert.equal(
  declarationValue(topbarButtonRule, "font-weight"),
  "400",
  "SPACE Ink has one regular face. Leave weight and slant unsynthesized.",
);
assert.equal(
  declarationValue(topbarButtonRule, "text-shadow"),
  "none",
  "TopBar text should not rely on glow or shadow",
);
assert.equal(
  declarationValue(topbarSettingsRule, "mix-blend-mode"),
  "normal",
  "Preserve the unboxed key artwork",
);
assert.equal(
  declarationValue(topbarSettingsRule, "filter"),
  "none",
  "TopBar settings icon should not add a glow or drop shadow",
);

assert.match(files.topbar, /<SmokeMark text=\{label\}/, "Keep the original label inside the real button");
assert.match(files.topbar, /<SmokeMark icon="sliders"/);
assert.match(files.topbar, /<SmokeMark icon=\{bgmEnabled \? "sound" : "silent"\}/);
console.log("space interaction contract tests passed");
