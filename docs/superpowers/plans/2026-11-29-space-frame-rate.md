# SPACE Frame Rate Implementation Plan

> **For agentic workers:** Use the executing-plans workflow inline. The existing Codex-managed `64e5` worktree is isolated; do not touch the user's running server or other worktrees.

**Goal:** Raise the mean frame rate above 30 FPS at the reported Lunar Station viewpoint while preserving visible quality, notice fades and occlusion, exhibit targeting, and pointer-lock behaviour.

**Architecture:** First stop invisible temporary-blocker notices from recursively raycasting the scene, retaining their existing 260 ms fade-out and active-state occlusion. Then measure the remaining exhibit-interaction raycast and, if useful, accelerate exact intersections without changing rendered geometry. A local Pages-base production build and isolated hardware-accelerated Chrome sessions provide before/after evidence.

**Tech Stack:** React 19, React Three Fiber, Three.js r184/WebGPU, TypeScript, Node's test runner, Vite, and an isolated Playwright/Chrome diagnostic harness.

---

### 1. Establish a reproducible baseline

**Files:** `apps/web/src/scenes/gallery/TempBlockerNotices.tsx`, `apps/web/src/scenes/exhibits/ExhibitRaycast.tsx`, existing evidence under `D:/99_Codex/home/worktrees/64e5/perf-evidence-719f5b6/`.

- [x] Run the existing interaction and temporary-blocker tests and a clean production-build baseline. Save raw frame intervals and a same-pose screenshot separately from the earlier investigation.
- [x] Record browser/backend, viewport, drawing buffer, DPR, quality, pose, sample duration, mean FPS and frame-time p50/p95/p99. Keep the user's port 5197 and physical pointer untouched.

### 2. Remove hidden-notice occlusion work without changing the transition

**Files:** `apps/web/src/scenes/gallery/TempBlockerNotices.tsx`, `apps/web/tests/space/` and the relevant package test command.

- [x] Write and run failing behaviour tests for inactive notices, immediate activation, all 260 ms of fade-out, re-entry during fade-out, independent notices, and boundary distances. The visible notice must remain depth-occluded throughout its fade.
- [x] Track each notice's active-to-inactive transition using the existing frame update; atomically publish both active and still-occluding sets. Pass `occlude={...}` to Drei only for active or fading notices. Keep the existing DOM, copy, CSS, ARIA state, pointer events and fade timing.
- [x] Run the new behavioural tests, existing blocker/interaction contracts, lint and TypeScript. Verify in Chrome that inactive notices perform no scene-occlusion raycasts, nearby notices hide behind geometry and the fade is retained; the behavioural test verifies that occlusion remains enabled throughout the fade.

### 3. Address remaining exhibit hit-testing cost if measurements justify it

**Files:** `apps/web/src/scenes/exhibits/ExhibitRaycast.tsx` and/or `SceneExhibitPlacement.tsx`, a focused acceleration helper and tests in `apps/web/tests/space/`.

- [x] Measure the exact post-fix same-pose production build before deciding whether the additional change is justified. Preserve real triangle-level hits, ordered nearest target, hidden `COL_` blockers, range, dynamic scene changes and click accuracy; never reuse a stale hit after camera or scene motion.
- [x] If acceleration is warranted, test the candidate against the native Three.js raycaster on real and synthetic geometry, multiple materials, transforms, near/far distances, misses and cleanup. Any BVH must preserve the original vertex/index data and order, avoid global prototype mutation, skip unsupported animated/skinned/custom-raycast meshes, and release or safely share its lifecycle resources.
- [x] Measure build/startup cost and before/after steady-state results. Reject the candidate if it changes hit behaviour, appearance or resource lifecycle, or does not produce a useful gain.

### 4. Production verification and visual parity

**Files:** reusable diagnostic scripts and results under this task's evidence directory; final summary alongside this plan.

- [x] Compare uninstrumented baseline and candidate at the reported 2560×1271 view plus 2560×1440 QHD and 1920×1080, DPR 1, default Full quality, with at least three 8-second steady intervals per condition. Mean FPS must exceed 30 for the target scene; report p50/p95/p99, long tasks, and any slow-frame spikes rather than treating rAF as GPU time.
- [x] Check stationary and moving/turning views; approach and leave a construction blocker including the complete fade, check occlusion from behind geometry, target changes and click-through to a work, projector interaction, and SPACE return. Compare matched before/after screenshots with the same camera, quality and motion preference; investigate all material visual differences.
- [x] Exercise WebGPU and the available WebGL2 fallback separately, documenting the actual backend and limitations. Repeat the target scenario after loading and while moving; do not claim a universal device or scene guarantee from one machine.
- [x] Run the appropriate repository checks, inspect `git diff --check` and final changes, and write a reproducible report with commands, raw results, screenshots, known limits and any unfinished checks. Do not modify source models, quality defaults, public deployment or the user's other workspaces.

Results and the scope of each check are documented in `docs/performance/2026-11-29-space-raycast-fix.md`.
