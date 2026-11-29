import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { act, create } from "react-test-renderer";
import * as THREE from "three";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import { cssRule, declarationValue } from "../helpers/cssAssertions.mjs";
import { readProjectFile, repoRoot } from "../helpers/projectPaths.mjs";

const mockModules = {
  "@react-three/drei": `
    import { createElement } from "react";
    export function Html(props) { return createElement("notice-html", props, props.children); }
  `,
  "@react-three/fiber": `
    export function useThree(select) { return select({ camera: globalThis.__noticeTest.camera }); }
    export function useFrame(callback) { globalThis.__noticeTest.frame = callback; }
  `,
  "react-i18next": `
    export function useTranslation() {
      return { i18n: { resolvedLanguage: "en" }, t: (key) => key };
    }
  `,
};

const server = await createServer({
  root: repoRoot,
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  ssr: { noExternal: Object.keys(mockModules) },
  server: { middlewareMode: true, watch: { ignored: ["**"] } },
  plugins: [
    {
      name: "notice-test-renderer-boundaries",
      enforce: "pre",
      resolveId(id) { return id in mockModules ? `\0notice-test:${id}` : null; },
      load(id) { return id.startsWith("\0notice-test:") ? mockModules[id.slice(13)] : null; },
    },
    react(),
  ],
});
const { TempBlockerNotices } = await server.ssrLoadModule(
  "/apps/web/src/scenes/gallery/TempBlockerNotices.tsx",
);

test.after(async () => server.close());

test("only active or fading notices perform occlusion while retaining the existing UI", async (t) => {
  const previousActEnvironment = globalThis.IS_REACT_ACT_ENVIRONMENT;
  const previousError = console.error;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  let now = 1000;
  t.mock.method(performance, "now", () => now);
  console.error = (message, ...args) => {
    if (!String(message).includes("react-test-renderer is deprecated")) previousError(message, ...args);
  };

  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 0, 10);
  const scene = new THREE.Group();
  const blocker = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial());
  blocker.name = "TEMP_BLOCKER_TEST";
  const otherBlocker = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial());
  otherBlocker.name = "TEMP_BLOCKER_OTHER";
  otherBlocker.position.x = 10;
  scene.add(blocker, otherBlocker);
  scene.updateMatrixWorld(true);
  globalThis.__noticeTest = { camera, frame: null };

  let renderer;
  try {
    await act(() => { renderer = create(createElement(TempBlockerNotices, { root: scene })); });
    const html = (index = 0) => renderer.root.findAllByType("notice-html")[index];
    const note = (index = 0) => renderer.root.findAllByProps({ role: "note" })[index];
    const frame = async () => act(() => globalThis.__noticeTest.frame());

    await frame();
    assert.equal(note().props["aria-hidden"], true);
    assert.equal(html().props.occlude, false, "a fully hidden distant notice must not raycast");
    assert.equal(html(1).props.occlude, false, "other distant notices must not raycast");

    camera.position.set(0, 0, 3);
    await frame();
    assert.equal(note().props["aria-hidden"], false, "nearby notice becomes active");
    assert.equal(html().props.occlude, true, "an active notice remains depth-occluded");
    assert.match(note().props.className, /space-temp-blocker-notice--active/);

    camera.position.set(0, 0, 10);
    await frame();
    assert.equal(note().props["aria-hidden"], true);
    assert.equal(html().props.occlude, true, "occlusion remains active through fade-out");
    now += 259;
    await frame();
    assert.equal(html().props.occlude, true, "occlusion lasts for the full opacity transition");
    now += 1;
    await frame();
    assert.equal(html().props.occlude, true, "a small grace period covers the next browser paint");
    now += 50;
    await frame();
    assert.equal(html().props.occlude, false, "completed fade-out must release the raycast");

    camera.position.set(0, 0, 3);
    await frame();
    camera.position.set(0, 0, 10);
    await frame();
    now += 120;
    camera.position.set(0, 0, 3);
    await frame();
    now += 180;
    await frame();
    assert.equal(html().props.occlude, true, "re-entering during fade keeps occlusion active");
    assert.equal(note().props["aria-hidden"], false);
    assert.deepEqual(html().props.style, { pointerEvents: "none", userSelect: "none" });

    camera.position.set(10, 0, 3);
    await frame();
    assert.equal(note().props["aria-hidden"], true);
    assert.equal(note(1).props["aria-hidden"], false);
    assert.equal(html().props.occlude, true, "first notice keeps its independent fade-out");
    assert.equal(html(1).props.occlude, true, "second notice starts independent occlusion");
    now += 310;
    await frame();
    assert.equal(html().props.occlude, false);
    assert.equal(html(1).props.occlude, true);

    camera.position.set(0, 0, 3);
    await frame();
    now += 310;
    await frame();
    assert.equal(html(1).props.occlude, false);
    await act(() => {
      camera.position.set(10, 0, 3);
      globalThis.__noticeTest.frame();
      camera.position.set(0, 0, 3);
      globalThis.__noticeTest.frame();
    });
    assert.equal(html(1).props.occlude, false, "a notice never committed visible need not start a fade");
    now += 311;
    await frame();
    assert.equal(html(1).props.occlude, false, "batched reversals cannot retain a hidden raycast forever");

    camera.position.set(0, 0, 4);
    await frame();
    assert.equal(note().props["aria-hidden"], false, "the 3 m boundary is included");
    assert.equal(html().props.occlude, true);
    camera.position.set(0, 0, 4.001);
    await frame();
    assert.equal(note().props["aria-hidden"], true, "a point beyond 3 m exits the active range");
    assert.equal(html().props.occlude, true, "crossing the boundary still retains the fade");
  } finally {
    if (renderer) await act(() => renderer.unmount());
    blocker.geometry.dispose();
    blocker.material.dispose();
    otherBlocker.geometry.dispose();
    otherBlocker.material.dispose();
    delete globalThis.__noticeTest;
    globalThis.IS_REACT_ACT_ENVIRONMENT = previousActEnvironment;
    console.error = previousError;
  }
});

test("the notice opacity transition remains within the occlusion retention window", () => {
  const css = readProjectFile("apps/web/src/styles/global.css");
  const transition = declarationValue(cssRule(css, ".space-temp-blocker-notice"), "transition");
  assert.match(transition, /\bopacity\s+260ms\b/);
});
