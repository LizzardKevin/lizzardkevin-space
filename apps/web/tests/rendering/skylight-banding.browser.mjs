import assert from "node:assert/strict";
import { localPointerLock } from "../helpers/localPointerLock.mjs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

// Run against a local production preview with the same Playwright installation as gallery-score.browser.mjs.
const url = new URL(process.argv[2]);
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
const { chromium } = createRequire(import.meta.url)(resolve(process.env.SPACE_PLAYWRIGHT_MODULE));
const browser = await chromium.launch({
  executablePath: process.env.SPACE_CHROMIUM_EXECUTABLE,
  args: ["--enable-gpu", "--ignore-gpu-blocklist"],
});

// On the uninterrupted left wall, broad lighting gradients are legitimate.
// Compare two local averages to detect repeated bands without counting pixel noise or the overall falloff.
async function wallBandContrast(page) {
  // Same left-wall rays as the former 2560 × 1271 reference, projected at
  // the fixed vertical FOV into a 1920 × 1080 viewport. Keep the contrast limit.
  const png = await page.screenshot({ clip: { x: 119, y: 238, width: 510, height: 382 } });
  return page.evaluate(async encoded => {
    const image = await createImageBitmap(await (await fetch("data:image/png;base64," + encoded)).blob());
    const { width, height } = image;
    const ctx = new OffscreenCanvas(width, height).getContext("2d");
    ctx.drawImage(image, 0, 0);
    image.close();
    const { data } = ctx.getImageData(0, 0, width, height);
    const stride = width + 1;
    const sums = new Float64Array(stride * (height + 1));
    for (let y = 0; y < height; y++) {
      let rowSum = 0;
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        rowSum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
        sums[(y + 1) * stride + x + 1] = sums[y * stride + x + 1] + rowSum;
      }
    }
    function mean(x, y, radius) {
      const top = (y - radius) * stride, bottom = (y + radius + 1) * stride;
      const left = x - radius, right = x + radius + 1;
      return (sums[bottom + right] - sums[top + right] - sums[bottom + left] + sums[top + left]) / (2 * radius + 1) ** 2;
    }
    const residuals = [];
    for (let y = 40; y < height - 40; y += 4) {
      for (let x = 40; x < width - 40; x += 4) residuals.push(Math.abs(mean(x, y, 6) - mean(x, y, 32)));
    }
    residuals.sort((a, b) => a - b);
    return residuals[Math.floor(residuals.length * 0.95)];
  }, png.toString("base64"));
}

try {
  const failures = [];
  for (const pose of [
    { label: "central stair landing", position: [-0.13, 29.92, -5.93], yaw: Math.PI - 0.101, pitch: 0.082 },
    { label: "entrance corridor", position: [-0.55, 36.89, -36.4], yaw: Math.PI + 0.014, pitch: 0.12 },
  ]) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    await page.addInitScript(localPointerLock);
    await page.addInitScript(pose => {
      sessionStorage.setItem("spaceSessionPoseV1", JSON.stringify({ version: 1, ...pose }));
      localStorage.setItem("spaceVisualSettings", JSON.stringify({ qualityPreset: "full", motionBlur: false }));
      // Chromium can synthesize a mouse delta when it recenters the cursor for pointer lock.
      window.addEventListener("mousemove", event => {
        if (document.pointerLockElement) event.stopImmediatePropagation();
      }, true);
      window.__THREE_DEVTOOLS__ = new EventTarget();
      window.__THREE_DEVTOOLS__.addEventListener("observe", ({ detail }) => {
        if (detail.isWebGPURenderer) window.skylightRenderer = detail;
        if (detail.isScene) (window.skylightScenes ??= []).push(detail);
      });
    }, pose);
    try {
      await page.goto(url.href);
      await page.locator('.start-lobby__enter[data-room="space"]').click();
      await page.locator(".topbar").waitFor({ timeout: 90_000 });
      await page.locator(".start-lobby-handoff__cover").waitFor({ state: "hidden" });
      await page.waitForFunction(() => window.skylightRenderer?.backend?.isWebGPUBackend &&
        window.skylightScenes?.some(s => s.getObjectByName("Gallery skylight dust")?.visible));
      await page.waitForFunction(() => document.pointerLockElement?.id === "space-pointer-lock-target");
      await page.evaluate(() => {
        const scene = window.skylightScenes.find(s => s.getObjectByName("space_gallery_key_light"));
        const before = scene.onBeforeRender;
        scene.onBeforeRender = function (renderer, scene, camera, ...args) {
          if (camera.isPerspectiveCamera) window.skylightCamera = camera;
          return before.call(this, renderer, scene, camera, ...args);
        };
      });
      await page.waitForFunction(() => window.skylightCamera);
      const samples = [await wallBandContrast(page)];
      const startZ = await page.evaluate(() => window.skylightCamera.position.z);
      await page.keyboard.down("w");
      try {
        await page.waitForFunction(z => window.skylightCamera.position.z > z + 0.65, startZ);
      } finally {
        await page.keyboard.up("w");
      }
      samples.push(await wallBandContrast(page));
      console.log(pose.label, samples);
      if (!samples.every(v => v < 0.38)) failures.push(pose.label);
    } finally {
      await page.close();
    }
  }
  assert.equal(failures.length, 0,
    failures.join(", ") + ": inspect wall contrast, volumetric shadow sampling and depth-aware reconstruction");
} finally {
  await browser.close();
}
