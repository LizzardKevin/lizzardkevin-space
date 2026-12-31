import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { previousWorkIds } from "../../src/app/previousWorks.ts";
import { workRoute } from "../../src/app/routeConfig.ts";
import { resolveDesktopRoute } from "../../src/desktop/desktopRoute.ts";
import { exhibitIndexLabels } from "../../src/generated/exhibitLabels.generated.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const src = (path) => readFileSync(resolve(root, "apps/web/src", path), "utf8").replace(/\r\n/g, "\n");

for (const path of ["space/SpaceHost.tsx", "space/PersistentSpaceHostBoundary.ts", "space/SpaceRouteCoordinator.tsx", "space/spaceSessionPose.ts"]) {
  assert(existsSync(resolve(root, "apps/web/src", path)), `${path} must exist`);
}

// All public desktop links must address the same mounted player.
const works = JSON.parse(src("space/volume/collection.json"));
assert.deepEqual(Object.keys(exhibitIndexLabels).sort(), Object.keys(works).sort(),
  "Keep the lightweight public link index in sync with STUDIO's work directory");
for (const id of Object.keys(works)) {
  assert.deepEqual(resolveDesktopRoute(workRoute(id), ""), { kind: "space", target: "work", selection: id });
}
for (const [alias, id] of previousWorkIds) {
  assert(Object.hasOwn(works, id), "A previous work link must resolve to an existing project: " + alias);
  assert.deepEqual(resolveDesktopRoute(workRoute(alias) + "/", "#studio"),
    { kind: "space", target: "work", selection: id });
}
assert.deepEqual(resolveDesktopRoute("/", ""), { kind: "space", target: "gallery" });
assert.deepEqual(resolveDesktopRoute("/", "#studio"), { kind: "space", target: "studio" });
assert.deepEqual(resolveDesktopRoute("/works/", ""), { kind: "space", target: "directory" });
assert.deepEqual(resolveDesktopRoute("/profile", "#skills"), { kind: "space", target: "profile", selection: "profile" });
assert.deepEqual(resolveDesktopRoute("/devstories", "#devlog-01"), { kind: "space", target: "journal", selection: "journal" });
assert.deepEqual(resolveDesktopRoute("/space", ""), { kind: "redirect", pathname: "/" });
assert.deepEqual(resolveDesktopRoute("/lizzardkevin", ""), { kind: "redirect", pathname: "/profile" });
for (const invalid of ["/works/missing", "/works/constructor", "/works/__proto__", "/works/nested/path", "/missing"]) {
  assert.deepEqual(resolveDesktopRoute(invalid, "#studio"), { kind: "not-found" }, invalid);
}

const desktop = src("app/DesktopApp.tsx");
const host = src("space/SpaceHost.tsx");
const boundary = src("space/PersistentSpaceHostBoundary.ts");
const coordinator = src("space/SpaceRouteCoordinator.tsx");
const experience = src("pages/SpaceDesktopExperience.tsx");
const canvasHost = src("space/SpaceCanvasHost.tsx");
const pose = src("space/spaceSessionPose.ts");
const audioDirector = src("audio/AudioDirector.ts");

assert.match(desktop, /const\s+\[spaceStarted,\s*setSpaceStarted\]\s*=\s*useState\(false\)/);
assert.match(desktop, /onTrustedEnter/);
assert.match(desktop, /<PersistentSpaceHostBoundary/);
assert.match(desktop, /startedHost=\{[\s\S]*?spaceStarted\s*\?\s*\([\s\S]*?<SpaceHost/);
assert.match(boundary, /createElement\(Fragment,\s*null,\s*routeSurface,\s*startedHost\)/);
assert(!existsSync(resolve(root, "apps/web/src/space/persistentHostLifecycle.ts")), "fake lifecycle architecture must not exist");
assert(!host.includes("spaceStarted"), "SpaceHost receives an already-started session");
assert.match(host, /<SpaceDesktopExperience/);
assert(!/key=\{(?:location|pathname)/.test(host), "host identity must not depend on location");
assert.match(coordinator, /releaseSpacePointerLock/);
assert.match(coordinator, /routeBlocked/);
assert.match(desktop, /<SpaceRouteCoordinator routeBlocked=\{routeBlocked\} started=\{spaceStarted\}/);
assert.match(coordinator, /setListeningScene\(document.hidden \? "hidden" : inGallery \? "gallery" : "page"\)/);
assert(!coordinator.includes("usePlayback"), "route coordinator must not subscribe to unstable playback API state");
assert.match(audioDirector, /setListeningScene\(scene: AudioScene\)/);
assert.match(experience, /paused=\{routeBlocked \|\| !!volume\}/);
assert.match(canvasHost, /frameloop=\{paused\s*\?\s*["']never["']\s*:\s*["']always["']\}/);
assert.match(experience, /routeBlocked/);
assert.match(experience, /<WorkVolume /);
assert.doesNotMatch(experience, /onNavigateToSpace|invalidFocusedRoute|FocusOverlay/);
assert.match(desktop, /route\.kind\s*===\s*["']space["'][\s\S]*handoff\.phase\s*===\s*["']lobby["']/);
assert.match(desktop, /const\s+onLobbyDisposed[\s\S]*boot\.start\(\)[\s\S]*setSpaceStarted\(true\)/);

assert.match(pose, /sessionStorage/);
assert.match(pose, /version:\s*1/);
assert.match(pose, /position:\s*\[number, number, number\]/);
assert.match(pose, /yaw:\s*number/);
assert.match(pose, /pitch:\s*number/);
for (const forbidden of ["renderer", "backend", "resources", "audio", "pointerLock", "boot"]) {
  assert(!pose.includes(forbidden), `session pose adapter must not serialize ${forbidden}`);
}

console.log("persistent host contract tests passed");
