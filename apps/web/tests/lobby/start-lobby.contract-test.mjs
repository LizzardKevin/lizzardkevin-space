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

test("StartLobby has two peer entrances on its demand-rendered canvas", () => {
  const source = readSource("lobby/StartLobby.tsx");

  assert.match(source, /createRoot\s*\(/);
  assert.match(source, /frameloop:\s*["']demand["']/);
  assert.match(source, /dpr:\s*\[?1(?:\.0)?,\s*1\.25\]?|dpr:\s*1\.25/);
  assert.match(source, /<canvas[\s\S]*aria-hidden=["']true["']/);
  const entries = [...source.matchAll(/<button type="button" className="start-lobby__enter" data-room="(\w+)" disabled=\{leaving\} onClick=\{\(\) => depart\("(\w+)"\)\}>\s*<span>\{t\("route\.(\w+)"\)\}<\/span>\s*<small[^>]*>.+<\/small>\s*<\/button>/g)];
  assert.deepEqual(entries.map(m => m.slice(1)), [["space", "gallery", "enterSpace"], ["studio", "studio", "enterStudio"]]);
  assert.doesNotMatch(source, /route\.browseWorks|\/works/);
  assert.equal(declarationValue(cssRule(readSource("lobby/startLobby.css"), ".start-lobby__entries"), "grid-template-columns"), "repeat(2, 1fr)");
  assert.doesNotMatch(source, /<Canvas\b|requestAnimationFrame|setInterval\s*\(/);
});

test("raw R3F registers its exact Three JSX catalog and reuses a StrictMode-safe root owner", () => {
  const source = readSource("lobby/StartLobby.tsx");

  assert.match(source, /extend\s*\(\s*\{/);
  assert.match(source, /extend\(\{\s*Group,\s*Mesh,\s*\}\)/);
  assert.match(source, /createLobbyGlass\(hover\)/);
  assert.match(readSource("lobby/lobbyGlass.ts"), /new ShaderMaterial\(/);
  assert.doesNotMatch(source, /extend\s*\(\s*THREE\s*\)/);
  assert.match(source, /createStartLobbyRootOwner/);
  assert.match(source, /\.mount\s*\(\s*\)/);
  assert.match(source, /\.scheduleUnmount\s*\(\s*\)/);
});

test("StartLobby uses real extruded text and the approved restrained palette", () => {
  const source = readSource("lobby/StartLobby.tsx");
  const css = readSource("lobby/startLobby.css");
  const barrage = readSource("lobby/StartLobbyBarrage.tsx").match(/const FIELD_COLOR = "(#[0-9a-f]{6})"/);
  const lobbyRule = css.match(/\.start-lobby\s*\{([\s\S]*?)\}/);
  const fieldColor = readSource("styles/global.css").match(/--space-lobby-field:\s*(#[0-9a-f]{6})\s*;/i);
  const geometryAccentColors = [
    ...source.matchAll(
      /<boxGeometry\b[^>]*\/>\s*<meshToonMaterial\s+color=["'](#[0-9a-f]{6})["']\s*\/>/gi,
    ),
  ].map(([, color]) => color.toLowerCase());

  assert.match(source, /createLobbyLetterLayout\(text, size, outline\)/);
  assert.doesNotMatch(source, /helvetiker|FontLoader|LIZZARDKEVIN/);
  assert.match(source, /<h1[^>]*>LizzardKevin SPACE<\/h1>/);
  assert.match(source, /<LobbyFlyingWord\s+text="LizzardKevin"\s+size=\{0\.38\}\s+y=\{0\.58\}/);
  assert.match(source, /<LobbyFlyingWord\s+text="SPACE"\s+size=\{1\.24\}\s+y=\{-0\.72\}/);
  assert.deepEqual(
    [barrage?.[1], fieldColor?.[1]],
    ["#f2f0ea", "#f2f0ea"],
    "The transparent title must reveal the same field in the barrage and CSS fallback",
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

test("floating glyphs use the scalar depth sample on the WebGL 2 renderer", () => {
  const code = readSource("lobby/corridorCode.ts");
  assert.match(code, /texture\(depth, screenUV\)\.r/,
    "Use the regular depth sample. A texture level returns vec4 for the scalar WebGL 2 occlusion test.");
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
  assert.ok(z('.start-lobby__pointer') > z('.start-lobby__entries'));
  assert.ok(z('.start-lobby::after') > z('.start-lobby__canvas'));
  assert.equal(declarationValue(cssRule(css,'.start-lobby__pointer'),'pointer-events'), 'none');
});

test("StartLobby assembles solid font pieces and retains its intact title and skip control", () => {
  const source = readSource("lobby/StartLobby.tsx");
  const intro = readSource("lobby/StartLobbyIntro.tsx");
  const cuts = readSource("lobby/startLobbyGlyphCuts.ts");
  const css = readSource("lobby/startLobby.css");

  assert.match(cuts, /new ExtrudeGeometry\(inkShapes/);
  assert.match(source, /splitLobbyGlyphGeometry\(geometry, key, size\)/);
  assert.match(source, /if \(elapsedMs >= landMs\) \{\s*assembled.visible = true;\s*cuts.visible = false;\s*return;/);
  assert.doesNotMatch(source, /poseLobbyHoverShard/);
  assert.match(source, /mapLobbyGlass\(geometry, x, y \+ row\)/);
  assert.match(source, /mapLobbyGlass\(piece.geometry, x, y \+ row\)/);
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

test("StartLobby limits pointer tilt and invalidates on input", () => {
  const source = readSource("lobby/StartLobby.tsx");
  const handoff = readSource("lobby/startLobbyHandoff.ts");

  assert.match(source, /\.invalidate\s*\(/);
  assert.match(source, /onPointerMove=/);
  assert.match(source, /onPointerDown=/);
  const press = source.match(/onPointerDown=\{([\s\S]+?)\}\s*onPointerLeave=/)?.[1] ?? "";
  assert.match(press, /hover\.press\(/);
  assert.doesNotMatch(press, /depart\(|navigate\(|diveStart\s*=|onTrustedEnter\(/,
    "Pressing the smoked face only pulses its matrix. Start the flight from the two route controls.");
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

test("exhibit focus pauses the gallery in place and opens its interactive volume", () => {
  const source = readSource("pages/SpaceDesktopExperience.tsx");

  assert.match(source, /setVolume\(displayWork\(id, target\.object\.userData\.animatedSurface/);
  assert.match(source, /paused=\{routeBlocked \|\| !!volume\}/);
  assert.doesNotMatch(source, /onNavigateToWork/);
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

test("STUDIO opens on the white frame without locking the pointer or booting SPACE", () => {
  const lobby = readSource("lobby/StartLobby.tsx");
  const desktop = readSource("app/DesktopApp.tsx");
  const css = readSource("lobby/startLobby.css");
  assert.match(lobby, /event\.animationName !== "startLobbyFadeToWhite"\) return;\s*if \(enteringStudio\) onStudioCovered\(\)/);
  assert.match(desktop, /onStudioCovered=\{enterMachine\}/);
  assert.match(desktop, /if \(entered\) \{\s*releaseSpacePointerLock\(\);\s*setDeparture\(createRoomDeparture/);
  for (const selector of [".start-lobby::after", ".start-lobby-handoff__cover"]) {
    assert.equal(declarationValue(cssRule(css, selector), "background"), "#f5f4ee");
  }
  assert.match(lobby, /covered && disposing && \([\s\S]*?space\.loadingGallery/,
    "The gallery loading hint belongs only to SPACE.");
});

test("the cover follows actual boot readiness without a second artificial hold", () => {
  const source = readSource("app/DesktopApp.tsx");
  const css = readSource("lobby/startLobby.css");
  assert.match(source,/if \(boot\.state\.phase === "running"\)\s*\{\s*dispatchHandoff\(\{ type: "boot-running" \}\)/);
  const room = readSource("desktop/MachineRoom.tsx");
  assert.match(source, /onGalleryCovered=\{warmMachine\}/);
  assert.match(source, /onUpload=\{setPlayerUploading\}/);
  assert.match(source, /showingArrival \|\| \(handoff\.phase === "preparing" && !playerUploading\)/,
    "Only an active upload may delay the first draw. A missing player must never block the gallery.");
  assert.match(room, /!open && status\?\.revision === revision && status\.phase === "preparing"/);
  assert.match(room, /onUpload\(true\);\s*return \(\) => onUpload\(false\)/,
    "Release the gallery when the background upload completes, fails or unmounts.");
  assert.doesNotMatch(source,/minWhiteElapsed|startLobbyMinWhite/);
  assert.doesNotMatch(css,/startLobbyMinWhite/);
  assert.match(source, /onFirstFrame\(\)\s*\{\s*dispatchHandoff\(\{ type: "arrival-drawn" \}\)/);
  assert.match(source, /onLiveFrame\(\)\s*\{\s*dispatchHandoff\(\{ type: "reveal-finished" \}\)/);
  assert.doesNotMatch(source + css, /startLobbyExposureOut/,
    "A CSS timer must not hand out control before the actual gallery frame.");
  const arrival = readSource("lobby/corridorArrival.ts");
  assert.match(arrival, /pipeline\.render\(\);\s*live = true;\s*waitForSubmission\(\);/);
  assert.match(arrival, /if \(live\) \{\s*pipeline\.render\(\);\s*if \(!pending\) arrival\.onLiveFrame\(\)/);
  assert.match(arrival, /if \(progress >= CORRIDOR_MOVEMENT\) pipeline\.render\(\);\s*assembly\.draw\(progress\)/,
    "Refresh the real view behind every controllable frame, including the first one.");
  assert.match(arrival, /assembly\.draw\(progress\)[\s\S]*progress >= CORRIDOR_MOVEMENT[\s\S]*arrival\.onMovementReady\(\)/);
  assert.doesNotMatch(arrival, /setRenderTarget\(source\)|source\.dispose\(\)/,
    "Borrow the display texture. Redirecting the main pass can recompile its lighting during movement.");
  assert.doesNotMatch(arrival, /readPixels|readRenderTargetPixels|new WebGPURenderer|new WebGLRenderer|\.glb\b/);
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
