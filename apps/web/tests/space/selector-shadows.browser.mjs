import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { parseArgs } from "node:util";

const { values } = parseArgs({ options: {
  url: { type: "string" },
  "playwright-module": { type: "string", default: process.env.SPACE_PLAYWRIGHT_MODULE },
  chrome: { type: "string" },
} });
if (!values.url || !values["playwright-module"]) {
  throw Error("Pass --url <local Vite URL> and --playwright-module <installed Playwright directory>.");
}
const { chromium } = createRequire(import.meta.url)(resolve(values["playwright-module"]));
const browser = await chromium.launch({
  channel: values.chrome ? undefined : "chrome",
  executablePath: values.chrome,
  headless: true,
  args: ["--enable-gpu", "--ignore-gpu-blocklist", "--enable-unsafe-webgpu", "--mute-audio"],
});
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await page.addInitScript(() => {
    const now = new Date();
    const localDate = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"),
      String(now.getDate()).padStart(2, "0")].join("-");
    localStorage.setItem("spaceDailyResumeV1", JSON.stringify({
      version: 1, localDate, savedAtMs: now.getTime(),
      pose: { position: [-23.75, 22.90, -4.05], yawRad: 1.10715, pitchRad: -0.20540 },
    }));
  });
  await page.goto(values.url);
  await page.locator('.start-lobby[data-intro="settled"][data-ready=true]').waitFor({ timeout: 60000 });
  await page.locator('.start-lobby__enter[data-room="space"]').click({ timeout: 90_000 });
  await page.waitForSelector(".work-directory button[aria-haspopup=dialog]", { timeout: 60_000 });
  const result = await page.evaluate(async () => {
    const resources = performance.getEntriesByType("resource");
    const loaded = fragment => resources.find(r => r.name.includes(fragment)).name;
    const { _roots, addEffect, addAfterEffect } = await import(loaded("/@react-three_fiber.js"));
    const { exhibitSelector } = await import(loaded("/exhibitSelectorMotion.ts"));
    const keyName = "space_gallery_key_light";
    const { store } = [..._roots.values()].find(r => r.store.getState().scene.getObjectByName(keyName));
    const { gl, scene, clock } = store.getState();
    const key = scene.getObjectByName(keyName);
    if (!gl.backend.isWebGPUBackend || key.shadow.map?.width !== 4096 || key.shadow.autoUpdate) {
      throw Error("This regression check needs the full WebGPU gallery with its static 4096 shadow map.");
    }
    const next = () => new Promise(done => requestAnimationFrame(done));
    const waitFrames = async n => { for (let i = 0; i < n; i++) await next(); };
    await waitFrames(90);
    const platform = scene.getObjectByName("ARCH_SELECTOR_PLATFORM_A_001");
    const probes = [platform, scene.getObjectByName("ARCH_SELECTOR_PLATFORM_B_001"),
      scene.getObjectByName("LunarStation_shell")];
    // The next exhibit starts below the closed well and becomes visible in motion.
    scene.traverse(o => {
      if (o.isMesh && o.castShadow && o.userData.exhibitId === "arch_the_home_alive") probes.push(o);
    });
    if (probes.length < 4 || probes.some(o => !o)) throw Error("Expected both mounted selector exhibits.");
    const depthMatrices = probes.map(o => o.matrixWorld.clone());
    let active = false, draws = 0, lastDepth = clock.elapsedTime;
    let previous = exhibitSelector.getFrame();
    const stats = { changed: 0, movingPasses: 0, mismatches: 0, idlePasses: 0, landedSlots: [] };
    const original = platform.onBeforeShadow;
    platform.onBeforeShadow = function (...args) {
      draws++;
      probes.forEach((o, i) => depthMatrices[i].copy(o.matrixWorld));
      original.apply(this, args);
    };
    const before = addEffect(() => { draws = 0; });
    const after = addAfterEffect(() => {
      const pose = exhibitSelector.getFrame();
      if (pose !== previous) {
        stats.changed++;
        stats.movingPasses += draws;
        // The selector animates at display rate and samples the shadow at 60 Hz.
        // A sampled map must match that frame and landing always needs a final pass.
        const overdue = !exhibitSelector.getSnapshot().busy || clock.elapsedTime - lastDepth > 1 / 60 + 1e-6;
        if (draws > 1 || (!draws && overdue) ||
          (draws && probes.some((o, i) => !depthMatrices[i].equals(o.matrixWorld)))) stats.mismatches++;
      } else if (!active) {
        stats.idlePasses += draws;
      }
      if (draws || pose === previous) lastDepth = clock.elapsedTime;
      previous = pose;
    });
    try {
      await waitFrames(60);
      for (const direction of [1, -1]) {
        active = true;
        if (!exhibitSelector.request(direction)) throw Error("Selector busy before request.");
        const deadline = performance.now() + 30_000;
        while (exhibitSelector.getSnapshot().busy && performance.now() < deadline) await next();
        if (exhibitSelector.getSnapshot().busy) throw Error("Selector failed to land.");
        stats.landedSlots.push(exhibitSelector.getSnapshot().slot);
        active = false;
        await waitFrames(60);
      }
      return stats;
    } finally {
      before();
      after();
      platform.onBeforeShadow = original;
    }
  });
  console.log(result);
  assert.deepEqual(result.landedSlots, [1, 0]);
  assert.ok(result.changed > 0);
  assert.ok(result.movingPasses > 0 && result.movingPasses <= result.changed);
  assert.equal(result.mismatches, 0);
  assert.equal(result.idlePasses, 0);
} finally {
  await browser.close();
}
