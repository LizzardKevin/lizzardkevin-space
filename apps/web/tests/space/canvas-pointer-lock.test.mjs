import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  APPROACH_MS, DIVE_MS, MACHINE_HASH, MACHINE_NAME, RETURN_MS, WHITE_MS, WITHDRAW_MS,
  createGalleryReturn, createRoomDeparture, sampleGalleryDive, sampleMachineApproach, sampleMachineWithdrawal,
} from "../../src/space/roomMotion.ts";
import {
  isSpacePointerLockActive,
  resolveSpacePointerLockTarget,
} from "../../src/space/spacePointerLockTarget.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const source = (path) => readFileSync(resolve(root, "apps/web/src", path), "utf8");

test("trusted Enter synchronously arms the stable host before requesting pointer lock", () => {
  const desktop = source("app/DesktopApp.tsx");
  const enterBody = desktop.match(/const onTrustedEnter = useCallback\(\(\) => \{([\s\S]*?)\n  \},/)?.[1] ?? "";
  const disposedBody = desktop.match(/const onLobbyDisposed = useCallback\(\(\) => \{([\s\S]*?)\n  \},/)?.[1] ?? "";
  const armIndex = enterBody.indexOf('dispatchHandoff({ type: "trusted-enter" })');
  const requestIndex = enterBody.indexOf("requestSpacePointerLock()");
  assert.match(enterBody, /flushSync\(\(\) => dispatchHandoff\(\{ type: ["']trusted-enter["'] \}\)\)/);
  assert.ok(armIndex >= 0 && armIndex < requestIndex);
  assert.match(desktop, /id=["']space-pointer-lock-target["']/);
  assert.match(
    desktop,
    /shouldGuardSpacePointerLock\(entered,\s*routeBlocked,\s*returningToSpace,\s*enteringSpace\)/,
  );
  assert.doesNotMatch(enterBody, /setSpaceStarted\(true\)|boot\.start\(\)/);
  assert.match(disposedBody, /setSpaceStarted\(true\)/);
  assert.match(disposedBody, /boot\.start\(\)/);
});

test("the production Canvas click chain has exactly one pointer-lock owner", () => {
  const experience = source("pages/SpaceDesktopExperience.tsx");
  const scene = source("scenes/SpaceScene.tsx");
  const controls = source("scenes/controls/GuardedPointerLockControls.tsx");
  const raycast = source("scenes/exhibits/ExhibitRaycast.tsx");
  const pointerLockApi = source("space/requestSpacePointerLock.ts");
  const targetResolver = source("space/spacePointerLockTarget.ts");

  assert.doesNotMatch(experience, /onPointerDown=\{handleCanvasPointerDown\}/);
  assert.doesNotMatch(experience, /canvasGesturePointerLock/);
  assert.doesNotMatch(raycast, /resumeSpaceFirstPersonOnGestureIfPending/);
  assert.doesNotMatch(pointerLockApi, /export function resumeSpaceFirstPersonOnGestureIfPending/);
  assert.match(
    scene,
    /<GuardedPointerLockControls enabled=\{pointerControlsEnabled\} \/>/,
  );
  assert.doesNotMatch(scene, /pointerControlsEnabled\s*\?\s*<GuardedPointerLockControls/);
  assert.match(controls, /const enabledRef = useRef\(enabled\)/);
  assert.match(controls, /enabledRef\.current = enabled/);
  assert.ok(
    (controls.match(/if \(!enabledRef\.current\) return;/g) ?? []).length >= 2,
    "mousemove and Canvas click handlers must both use the current enabled gate",
  );
  assert.equal(
    (controls.match(/if \(!enabled\) return;/g) ?? []).length,
    1,
    "only R3F event computation may depend on enabled effect mounting",
  );
  assert.match(
    controls,
    /const lock = \(\) => \{\s*if \(!enabledRef\.current\) return;\s*requestPointerLockWithRawFallback\(lockElement\);\s*\}/,
  );
  assert.match(controls, /resolveSpacePointerLockTarget\(canvasElement\)/);
  assert.match(pointerLockApi, /resolveSpacePointerLockTarget\(\)/);
  assert.match(targetResolver, /getElementById\(SPACE_POINTER_LOCK_TARGET_ID\)/);
  assert.match(controls, /canvasElement\.addEventListener\(["']click["'], lock\)/);
  assert.equal((controls.match(/addEventListener\(["']click["'], lock\)/g) ?? []).length, 1);
});

test("route-return and click controls resolve the identical Canvas target", () => {
  const host = { id: "space-pointer-lock-target" };
  const canvas = {};
  const documentRoot = { getElementById: () => host };
  assert.equal(resolveSpacePointerLockTarget(canvas, documentRoot), host);
  assert.equal(resolveSpacePointerLockTarget(null, documentRoot), host);
});

test("camera input accepts the active SPACE canvas across browser element wrappers", () => {
  const expectedTarget = { id: "space-pointer-lock-target" };
  assert.equal(isSpacePointerLockActive(expectedTarget, expectedTarget), true);
  assert.equal(isSpacePointerLockActive(expectedTarget, { id: "space-pointer-lock-target" }), true);
  assert.equal(isSpacePointerLockActive(expectedTarget, { id: "other-target" }), false);
  assert.equal(isSpacePointerLockActive(expectedTarget, null), false);
});

test("pointer-lock requests return an id and report every failure against that id", () => {
  const pointerLockApi = source("space/requestSpacePointerLock.ts");
  assert.match(pointerLockApi, /export function reserveSpacePointerLockRequestId\(\)/);
  assert.match(pointerLockApi, /function reportPointerLockFailure\(error: unknown, requestId: number\)/);
  assert.match(pointerLockApi, /detail:\s*\{\s*requestId,/);
  assert.match(pointerLockApi, /pendingGestureResumeRequestId/);
  assert.doesNotMatch(pointerLockApi, /let pendingGestureResume = false/);
  assert.match(
    pointerLockApi,
    /export function requestSpacePointerLock\(requestId = reserveSpacePointerLockRequestId\(\)\)/,
  );
  assert.match(pointerLockApi, /return requestId;/);
});

test("the return handoff only bypasses the blocked-route guard after SPACE was entered", () => {
  const guard = source("space/useSpacePointerLockGuard.ts");
  const policySource = guard.match(
    /export function shouldGuardSpacePointerLock\([\s\S]*?\n\}/,
  )?.[0];
  assert.ok(policySource, "the guard policy must be independently testable");
  const executablePolicySource = policySource.replace("export ", "").replaceAll(": boolean", "");
  const shouldGuard = Function(
    `"use strict"; ${executablePolicySource}; return shouldGuardSpacePointerLock;`,
  )();
  assert.equal(
    shouldGuard(true, true, false, false),
    true,
    "ordinary blocked routes must reject pointer lock",
  );
  assert.equal(
    shouldGuard(true, true, true, false),
    false,
    "an armed return may request pointer lock before the SPACE route commits",
  );
  assert.equal(
    shouldGuard(false, false, true, false),
    true,
    "the handoff must never bypass the pre-entry guard",
  );
  assert.equal(
    shouldGuard(false, false, false, true),
    false,
    "the guard must allow the already-armed initial entry gesture while renderers hand off",
  );
});

test("the blocked-route guard synchronously removes its listener during a return handoff", () => {
  const guard = source("space/useSpacePointerLockGuard.ts");
  assert.match(guard, /import \{ useLayoutEffect \} from ["']react["']/);
  assert.match(guard, /useLayoutEffect\(\(\) => \{/);
  assert.doesNotMatch(guard, /\buseEffect\(/);
});

test("STUDIO click and Escape return through the same pointer-lock coordinator", () => {
  const desktop = source("app/DesktopApp.tsx");
  const machine = source("desktop/MachineRoom.tsx");
  const pointerLockApi = source("space/requestSpacePointerLock.ts");
  const navigateBody = desktop.match(/const navigateToSpace = useCallback\([\s\S]*?\n  \);/)?.[0] ?? "";
  const escapeBody = pointerLockApi.match(/export function resumeSpaceFirstPersonAfterEscape[\s\S]*?\n\}/)?.[0] ?? "";

  assert.match(desktop, /onSpace=\{navigateToSpace\}/);
  assert.match(desktop, /onExit=\{\(options\) => navigateToSpace\(\{ \.\.\.options, immediate: true \}\)\}/);
  assert.match(machine, /onExit\(\{ fromEscape: true \}\)/);
  assert.doesNotMatch(machine, /resumeSpaceFirstPerson|requestSpacePointerLock/);
  assert.doesNotMatch(desktop, /import\(["']\.\.\/pages\/(?:archive|works|dev)\/|lightweightDesktopRoutePrefetch/);
  assert.equal((navigateBody.match(/resumeSpaceFirstPersonAfterEscape/g) ?? []).length, 1);
  assert.equal((navigateBody.match(/resumeSpaceFirstPersonWithCursorReturn/g) ?? []).length, 1);
  assert.equal((escapeBody.match(/addEventListener\(["']keyup["']/g) ?? []).length, 1);
  // expiry + post-keyup pointerdown-fallback window(兜底保持到锁定成功或有界过期)
  assert.equal((escapeBody.match(/setTimeout/g) ?? []).length, 2);
  // ESC 在 Chrome 不构成用户激活:keyup 请求会被拒,必须武装 pointerdown 兜底补请求。
  assert.equal((escapeBody.match(/addEventListener\(["']pointerdown["']/g) ?? []).length, 1);
  assert.match(escapeBody, /addEventListener\(["']blur["']/);
  assert.match(escapeBody, /addEventListener\(["']pagehide["']/);
  assert.match(escapeBody, /pointerlockchange/);
  assert.match(escapeBody, /clearTimeout/);
});

test("escape recovery exposes a pending guard for exhibit click suppression", () => {
  const pointerLockApi = source("space/requestSpacePointerLock.ts");
  assert.match(pointerLockApi, /export function isPendingEscapePointerLockRecovery/);
});

test("Focus arms the return handoff before making exactly one pointer-lock request", () => {
  const desktop = source("app/DesktopApp.tsx");
  const navigateBody = desktop.match(/const navigateToSpace = useCallback\([\s\S]*?\n  \);/)?.[0] ?? "";
  const armIndex = navigateBody.indexOf("setReturningToSpace(true)");
  const normalRequestIndex = navigateBody.indexOf("resumeSpaceFirstPersonWithCursorReturn(pointerLockRequestId)");
  const escapeRequestIndex = navigateBody.indexOf("resumeSpaceFirstPersonAfterEscape(");

  assert.match(navigateBody, /returnAttemptRef\.current\.begin\(reserveSpacePointerLockRequestId\)/);
  assert.ok(armIndex >= 0 && armIndex < normalRequestIndex);
  assert.ok(armIndex < escapeRequestIndex);
  assert.equal((navigateBody.match(/resumeSpaceFirstPersonWithCursorReturn\(pointerLockRequestId\)/g) ?? []).length, 1);
  assert.equal((navigateBody.match(/resumeSpaceFirstPersonAfterEscape\(/g) ?? []).length, 1);
});

test("the machine owns input only after the focus pull and leaves the gallery player in place", () => {
  assert.equal(MACHINE_NAME, "STUDIO");
  assert.equal(MACHINE_HASH, "#studio");
  const desktop = source("app/DesktopApp.tsx");
  const player = source("desktop/MachineRoom.tsx");
  const host = source("space/SpaceCanvasHost.tsx");
  assert.match(desktop, /routePolicy\.routeBlocked \|\| \(inMachine && !firstVisitFromMachine\)/);
  assert.match(desktop, /routeBlocked=\{routeBlocked\}/);
  assert.doesNotMatch(desktop, /return-to-lobby|setSpaceStarted\(false\)|topBarTransition/);
  assert.match(host, /blocked && departure === null/);
  assert.match(source("space/SpaceSession.tsx"), /<SpaceScene[^>]*\/>\s*\{departure && <GalleryDolly flight=\{departure\}/);
  assert.match(source("space/GalleryDolly.tsx"), /world\.castShape\(/, "check available travel before moving the eye past a nearby wall");
  assert.match(player, /inert=\{stage !== "active"\}/);
  assert.match(player, /tabIndex=\{stage === "active" \? 0 : -1\}/);
});

test("late player preparation preserves dolly continuity instead of holding a blank frame", () => {
  const travel = createRoomDeparture(200);
  const late = travel.sample(4300);
  assert.ok(late.zoom > 1 && !late.complete && late.exposure === 0);
  travel.launch(4300);
  assert.deepEqual(travel.sample(4300), late);
  assert.equal(travel.sample(4300 + DIVE_MS).complete, true);
  assert.equal(travel.sample(4300 + DIVE_MS).exposure, 1);
});

test("STUDIO returns through white and respects the first resumed gallery frame", () => {
  const start = sampleMachineWithdrawal(0);
  assert.equal(start.distanceRatio, 1);
  assert.equal(start.exposure + start.blur, 0);
  assert.equal(start.settled, false);
  const end = sampleMachineWithdrawal(WITHDRAW_MS);
  assert.ok(end.distanceRatio > 10 && end.blur > 0);
  assert.equal(end.exposure, 1);
  assert.equal(end.settled, true);
  const flight = createGalleryReturn();
  assert.equal(flight.sample(9980).exposure, 1);
  assert.equal(flight.sample(9980).complete, false);
  flight.launch(10000);
  let last = flight.sample(10000 + WHITE_MS);
  for (let frame = 1; frame <= 120; frame++) {
    const time = 10000 + WHITE_MS + frame * RETURN_MS / 120;
    flight.launch(time);
    const current = flight.sample(time);
    assert.ok(current.zoom <= last.zoom && current.exposure <= last.exposure);
    assert.ok(current.defocus <= last.defocus && current.distance <= last.distance);
    assert.equal(current.complete, frame === 120);
    last = current;
  }
  assert.equal(last.zoom, 1);
  assert.equal(last.distance + last.exposure + last.defocus, 0);
});

test("dive and approach cross full white, slow down continuously and hand back the exact home camera", () => {
  assert.ok(WHITE_MS > 0);
  assert.deepEqual(sampleGalleryDive(0), { distance: 0, zoom: 1, shutter: 0, exposure: 0, defocus: 0 });
  assert.equal(sampleGalleryDive(DIVE_MS).defocus, 1);
  assert.equal(sampleGalleryDive(DIVE_MS).exposure, 1);
  assert.equal(sampleMachineApproach(0).exposure, 1);
  assert.ok(sampleMachineApproach(0).blur > 0);
  let previous = sampleMachineApproach(0);
  let speed = Infinity;
  for (let frame = 1; frame <= 240; frame++) {
    const pose = sampleMachineApproach(frame / 240 * APPROACH_MS);
    const advance = previous.distanceRatio - pose.distanceRatio;
    assert.ok(advance >= 0 && advance <= speed, "the approach must never reverse or accelerate near handoff");
    assert.ok(pose.blur <= previous.blur && pose.exposure <= previous.exposure);
    assert.equal(pose.settled, frame === 240);
    previous = pose;
    speed = advance;
  }
  assert.ok(speed < .00001, "the last frame must not feel like a sprint");
  assert.equal(previous.distanceRatio, 1);
  assert.equal(previous.blur + previous.exposure + Math.abs(previous.turn) + Math.abs(previous.lift), 0);
  assert.deepEqual(sampleMachineApproach(APPROACH_MS + 500), previous);
});

test("the return handoff clears on SPACE commit and pointer-lock failure or cancellation", () => {
  const desktop = source("app/DesktopApp.tsx");
  assert.match(
    desktop,
    /returnAttemptRef\.current\.fail\(detail\.requestId\)/,
  );
  assert.match(
    desktop,
    /if \(!detail \|\| !returnAttemptRef\.current\.fail\(detail\.requestId\)\) return;/,
  );
  assert.match(
    desktop,
    /if \(route\.kind === ["']space["'] && !inMachine && returningToSpace\) \{\s*setReturningToSpace\(false\);/,
  );
  assert.match(desktop, /if \(route\.kind === ["']space["'] && !inMachine\) \{\s*returnAttemptRef\.current\.complete\(\);/);
});
