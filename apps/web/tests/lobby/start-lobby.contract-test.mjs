import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { cssRule, declarationValue } from "../helpers/cssAssertions.mjs";

const sourceUrl = (relativePath) => new URL(`../../src/${relativePath}`, import.meta.url);
const readSource = (relativePath) => {
  const url = sourceUrl(relativePath);
  assert.equal(existsSync(url), true, `${relativePath} must exist`);
  return readFileSync(url, "utf8").replace(/\r\n/g, "\n");
};

test("StartLobby is a demand-rendered raw R3F canvas with one native Enter", () => {
  const source = readSource("lobby/StartLobby.tsx");

  assert.match(source, /createRoot\s*\(/);
  assert.match(source, /frameloop:\s*["']demand["']/);
  assert.match(source, /dpr:\s*\[?1(?:\.0)?,\s*1\.25\]?|dpr:\s*1\.25/);
  assert.match(source, /<canvas[\s\S]*aria-hidden=["']true["']/);
  assert.equal((source.match(/<button\b/g) ?? []).length, 1);
  assert.match(source, /<button[\s\S]*type=["']button["'][\s\S]*>\s*\{t\("route\.enterSpace"\)\}\s*<\/button>/);
  assert.doesNotMatch(source, /<Canvas\b|requestAnimationFrame|setInterval\s*\(/);
});

test("raw R3F registers its exact Three JSX catalog and reuses a StrictMode-safe root owner", () => {
  const source = readSource("lobby/StartLobby.tsx");

  assert.match(source, /extend\s*\(\s*\{/);
  for (const constructor of [
    "AmbientLight",
    "DirectionalLight",
    "Fog",
    "Group",
    "Mesh",
    "MeshToonMaterial",
  ]) {
    assert.match(source, new RegExp(`\\b${constructor}\\b`));
  }
  assert.doesNotMatch(source, /extend\s*\(\s*THREE\s*\)/);
  assert.match(source, /createStartLobbyRootOwner/);
  assert.match(source, /\.mount\s*\(\s*\)/);
  assert.match(source, /\.scheduleUnmount\s*\(\s*\)/);
});

test("StartLobby uses real extruded text and the approved restrained palette", () => {
  const source = readSource("lobby/StartLobby.tsx");
  const css = readSource("lobby/startLobby.css");
  const threeFog = source.match(/<fog\s+attach=["']fog["']\s+args=\{\[["'](#[0-9a-f]{6})["']/i);
  const lobbyRule = css.match(/\.start-lobby\s*\{([\s\S]*?)\}/);
  const fieldColor = readSource("styles/global.css").match(/--space-lobby-field:\s*(#[0-9a-f]{6})\s*;/i);
  const geometryAccentColors = [
    ...source.matchAll(
      /<boxGeometry\b[^>]*\/>\s*<meshToonMaterial\s+color=["'](#[0-9a-f]{6})["']\s*\/>/gi,
    ),
  ].map(([, color]) => color.toLowerCase());

  assert.match(source, /TextGeometry/);
  assert.match(source, /FontLoader/);
  assert.match(source, /helvetiker_bold\.typeface\.json\?url/);
  assert.match(source, /LIZZARDKEVIN/);
  assert.match(source, /SPACE/);
  assert.match(
    source,
    /<LobbyFlyingWord\s+text="LIZZARDKEVIN"\s+glyphCuts=\{SIGNATURE_GLYPH_CUTS\}[\s\S]*?size=\{0\.38\}[\s\S]*?y=\{0\.58\}[\s\S]*?\/>/,
  );
  assert.match(
    source,
    /<LobbyFlyingWord\s+text="SPACE"\s+glyphCuts=\{SPACE_GLYPH_CUTS\}[\s\S]*?letterGap=\{0\.1\}[\s\S]*?pairGapAdjustments=\{LOBBY_SPACE_KERNING\}[\s\S]*?\/>/,
  );
  assert.match(source, /LOBBY_SPACE_KERNING = \{ PA: -0\.08, AC: -0\.07 \}/);
  assert.deepEqual(
    [threeFog?.[1], fieldColor?.[1]],
    ["#f2f0ea", "#f2f0ea"],
    "Three fog and the CSS fallback must share the approved field color",
  );
  assert.match(lobbyRule?.[1] ?? "", /background:\s*var\(--space-lobby-field\)/);
  assert.doesNotMatch(source, /<color\s+attach=["']background/);
  assert.deepEqual(geometryAccentColors, [], "the three background blocks must be removed");
  assert.doesNotMatch(source, /BoxGeometry|<boxGeometry\b/);
  for (const forbidden of ["@react-three/drei", "@react-three/rapier", ".glb", ".gltf", "postprocessing", "Howl"])
    assert.equal(source.includes(forbidden), false, `StartLobby must not contain ${forbidden}`);
});

test("StartLobby Enter is a text-only control with depth and glyph focus", () => {
  const css = readSource("lobby/startLobby.css");
  const enterRule = cssRule(css, ".start-lobby__enter");
  const focusRule = cssRule(css, ".start-lobby__enter:focus-visible");

  assert.equal(declarationValue(enterRule, "border"), "0");
  assert.equal(declarationValue(enterRule, "background"), "transparent");
  assert.doesNotMatch(enterRule, /\bmin-width\s*:/);
  assert.equal(declarationValue(enterRule, "font-size"), "clamp(17px, 1.3vw, 20px)");
  assert.doesNotMatch(enterRule,/text-shadow|box-shadow/);
  assert.match(declarationValue(focusRule,"outline"),/2px solid currentColor/);
});

test("StartLobby hides the native cursor while the barrage owns the visible pointer dot", () => {
  const css = readSource("lobby/startLobby.css");
  const barrage = readSource("lobby/StartLobbyBarrage.tsx");

  assert.match(
    css,
    /\.start-lobby\s*,\s*\.start-lobby\s+\*\s*\{[\s\S]*?cursor:\s*none\s*!important\s*;/,
    "the native cursor must stay hidden over every StartLobby control",
  );
  assert.match(barrage, /function drawPointerCore\(/);
  assert.match(barrage, /className="start-lobby__pointer"/);
  const z = selector => Number(declarationValue(cssRule(css, selector), "z-index"));
  assert.ok(z('.start-lobby__canvas') > z('.start-lobby__pointer'));
  assert.ok(z('.start-lobby__pointer') > z('.start-lobby__enter'));
  assert.ok(z('.start-lobby::after') > z('.start-lobby__canvas'));
  assert.equal(declarationValue(cssRule(css,'.start-lobby__pointer'),'pointer-events'), 'none');
});

test("StartLobby assembles solid font pieces and retains its intact title and skip control", () => {
  const source = readSource("lobby/StartLobby.tsx");
  const intro = readSource("lobby/StartLobbyIntro.tsx");
  const cuts = readSource("lobby/startLobbyGlyphCuts.ts");
  const css = readSource("lobby/startLobby.css");

  assert.match(cuts, /new TextGeometry/);
  assert.match(source, /splitLobbyGlyphGeometry\(geometry, glyphCuts\[character\]/);
  assert.match(source, /assembled.visible = !open/);
  assert.match(source, /cuts.visible = open/);
  assert.match(source, /<mesh ref=\{assembledRef\}[^>]+visible=\{!shatterClock.playIntro\}/);
  assert.match(intro, /paintScene\(0\);\s*window.addEventListener\("pointerdown"/);
  assert.match(source, /START_LOBBY_INTRO_ASSEMBLED_CLOCK_S/);
  assert.match(intro, /\.invalidate\s*\(/);
  assert.match(intro, /pointerdown/);
  assert.doesNotMatch(intro, /setTimeout\(start,/, "a late font must still play from the first flight frame");
  assert.match(css, /:not\(:has\(\.start-lobby__intro\[data-font-delayed\]\)\)\s+\.start-lobby__enter/,
    "keep Enter available while the glyphs wait for the font");

  assert.doesNotMatch(intro, /fillText|getImageData|createElement\(\s*["']canvas["']\)/);
  assert.equal(
    existsSync(sourceUrl("lobby/startLobbyIntroSplatter.ts")),
    false,
    "the 2D text splatter sampler must be gone",
  );
  assert.match(css, /\.start-lobby__intro-wipe/);
  assert.doesNotMatch(
    css,
    /\.start-lobby\[data-intro="active"\]\s+\.start-lobby__canvas[^{]*\{[^}]*opacity:\s*0/,
    "the 3D title must stay visible while the intro assembles it",
  );
});

test("StartLobby limits input work and becomes static for reduced motion", () => {
  const source = readSource("lobby/StartLobby.tsx");
  const handoff = readSource("lobby/startLobbyHandoff.ts");

  assert.match(source, /prefers-reduced-motion:\s*reduce/);
  assert.match(source, /\.invalidate\s*\(/);
  assert.match(source, /onPointerMove=/);
  assert.match(source, /onPointerDown=/);
  assert.doesNotMatch(source, /onClick=\{[^}]*canvas|onPointerMissed|easter|blankClick/i);
  assert.match(handoff, /MAX_START_LOBBY_TILT_DEGREES\s*=\s*6/);
});

test("StartLobby layers a performance-bounded glyph barrage behind transparent 3D type", () => {
  const source = readSource("lobby/StartLobby.tsx");
  const barrage = readSource("lobby/StartLobbyBarrage.tsx");
  const physics = readSource("lobby/startLobbyGlyphPhysics.ts");
  const css = readSource("lobby/startLobby.css");

  assert.match(source, /<StartLobbyBarrage/);
  assert.match(source, /alpha:\s*true/);
  assert.doesNotMatch(source, /<color\s+attach=["']background/);
  assert.match(barrage, /generatedStartLobbyExhibitText/);
  assert.match(barrage, /START_LOBBY_STREAM_COUNT/);
  assert.match(barrage, /START_LOBBY_BARRAGE_MAX_DPR\s*=\s*1\.25/);
  assert.match(barrage, /START_LOBBY_BARRAGE_FRAME_MS\s*=\s*1000\s*\/\s*60/);
  assert.match(barrage, /START_LOBBY_FONT_SCALE\s*=\s*1\.25/);
  assert.match(barrage, /POINTER_DOT_FIELD_RADIUS_PX\s*=\s*300/);
  assert.match(barrage, /POINTER_DOT_MAX_PULL_PX\s*=\s*30/);
  assert.match(barrage, /POINTER_DOT_MAX_RADIUS_PX\s*=\s*3\s*;/);
  assert.match(barrage, /requestAnimationFrame/);
  assert.match(barrage, /cancelAnimationFrame/);
  assert.match(barrage, /document\.visibilityState/);
  assert.match(barrage, /prefers-reduced-motion:\s*reduce/);
  assert.match(barrage, /new ResizeObserver/);
  assert.match(css, /\.start-lobby__barrage[\s\S]*z-index:\s*0/);
  assert.match(css, /\.start-lobby__canvas[\s\S]*z-index:\s*1/);

  for (const forbidden of [
    "@react-three",
    'from "three',
    "@react-three/rapier",
    ".glb",
    "mobileArchive",
    "postprocessing",
    "Howl",
  ]) {
    assert.equal(
      (barrage + physics).includes(forbidden),
      false,
      `the lightweight lobby barrage must not import ${forbidden}`,
    );
  }
});

test("StartLobby releases the R3F context through its callback without a forced timeout", () => {
  const source = readSource("lobby/StartLobby.tsx");

  assert.match(source, /unmountComponentAtNode\s*\([\s\S]*onReleased/);
  assert.doesNotMatch(source, /hadWebGLContext|finishWithoutContext/);
  assert.doesNotMatch(source, /setTimeout\s*\(/);
});

test("StartLobby observes its container and resizes the raw R3F store without a frame loop", () => {
  const source = readSource("lobby/StartLobby.tsx");
  const viewport = readSource("lobby/startLobbyViewport.ts");

  assert.match(source, /new ResizeObserver\s*\(/);
  assert.match(source, /\.observe\s*\(\s*container\s*\)/);
  assert.match(source, /syncStartLobbyViewport/);
  assert.match(viewport, /\.setSize\s*\(/);
  assert.match(viewport, /\.invalidate\s*\(/);
  assert.doesNotMatch(source + viewport, /requestAnimationFrame|setInterval\s*\(/);
});

test("route cleanup drops the old context immediately while handoff keeps the callback barrier", () => {
  const source = readSource("lobby/StartLobby.tsx");
  const owner = readSource("lobby/startLobbyRootOwner.ts");

  assert.match(source, /release\.kind\s*===\s*["']route-cleanup["']/);
  assert.match(source, /releaseStartLobbyRouteRenderer/);
  assert.match(owner, /kind:\s*["']handoff["']/);
  assert.match(owner, /onReleased/);
});

test("exhibit focus navigates to the standalone work page", () => {
  const source = readSource("pages/SpaceDesktopExperience.tsx");

  // 空间内点击展品 → onNavigateToWork 路由跳转；作品详情由独立滚动页承载。
  assert.match(source, /onNavigateToWork\s*\(\s*found\.exhibitId\s*\)/);
  assert.doesNotMatch(source, /FocusOverlay|resolveSpaceFocusSurfaceState|focusedExhibitId/);
});

test("desktop starts boot and the persistent host only after lobby disposal", () => {
  const source = readSource("app/DesktopApp.tsx");
  const disposalHandler = source.match(
    /const\s+onLobbyDisposed\s*=\s*useCallback\([\s\S]*?\n\s*\);/,
  )?.[0] ?? "";

  assert.match(source, /lazy\(\(\)\s*=>\s*import\(["']\.\.\/pages\/SpacePage["']\)\)/);
  assert.match(source, /const loadSpaceHost = \(\) => import\(["']\.\.\/space\/SpaceHost["']\)/);
  assert.match(source, /const SpaceHost = lazy\(loadSpaceHost\)/);
  assert.match(source, /const onTrustedEnter[\s\S]*?requestSpacePointerLock\(\);[\s\S]*?void loadSpaceHost\(\)/);
  assert.match(
    source,
    /startedHost=\{\s*spaceStarted\s*\?\s*\(\s*<Suspense fallback=\{null\}>\s*<SpaceHost\b[\s\S]*?\/>\s*<\/Suspense>/,
    "Keep the gallery import inside its own boundary so a slow connection preserves the lobby handoff.",
  );
  assert.match(disposalHandler, /boot\.start\s*\(\)/);
  assert.match(disposalHandler, /setSpaceStarted\s*\(true\)/);
  assert.doesNotMatch(source, /useEntryTransition|EntryTransition|EntrySplash/);
  assert.doesNotMatch(source, /setTimeout\s*\(/);
});

test("desktop handoff keeps failure and retry controls above the opaque cover", () => {
  const source = readSource("app/DesktopApp.tsx");
  const css = readSource("lobby/startLobby.css");

  assert.match(source, /start-lobby-handoff__cover/);
  assert.match(source, /boot\.state\.phase\s*===\s*["']failed["']/);
  assert.match(source, /boot\.retry\s*\(\)/);
  assert.match(css, /start-lobby-handoff__cover[\s\S]*background:/);
  assert.match(css, /start-lobby-handoff__failure/);
});

test("the cover follows actual boot readiness without a second artificial hold", () => {
  const source = readSource("app/DesktopApp.tsx");
  const css = readSource("lobby/startLobby.css");
  assert.match(source,/if \(boot\.state\.phase === "running"\)\s*\{\s*dispatchHandoff\(\{ type: "boot-running" \}\)/);
  assert.doesNotMatch(source,/minWhiteElapsed|startLobbyMinWhite/);
  assert.doesNotMatch(css,/startLobbyMinWhite/);
  assert.match(source,/prefers-reduced-motion: reduce[\s\S]*?type: "reveal-finished"/);
  assert.match(css,/startLobbyExposureOut [5-9][0-9]{2}ms/);
});

test("the main runtime no longer depends on the legacy entry transition", () => {
  const host = readSource("space/SpaceHost.tsx");
  const experience = readSource("pages/SpaceDesktopExperience.tsx");
  const canvasHost = readSource("space/SpaceCanvasHost.tsx");

  for (const source of [host, experience, canvasHost]) {
    assert.doesNotMatch(source, /EntryTransition|entryIsFading|entry\.showSplash/);
  }
  assert.equal(existsSync(sourceUrl("components/entry/EntrySplash.tsx")), false);
  assert.equal(existsSync(sourceUrl("hooks/useEntryTransition.ts")), false);
  assert.equal(existsSync(sourceUrl("entry/entryTypes.ts")), false);
  assert.equal(existsSync(sourceUrl("entry/entryTransitionState.ts")), false);
});
