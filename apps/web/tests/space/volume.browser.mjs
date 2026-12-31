import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";

// Local Vite instance with the same WebGL gallery used by visitors.
const url = new URL(process.argv[2]);
assert.ok(["localhost","127.0.0.1"].includes(url.hostname));
const { chromium } = createRequire(import.meta.url)(resolve(process.env.SPACE_PLAYWRIGHT_MODULE));
const browser = await chromium.launch({
  executablePath: process.env.SPACE_CHROMIUM_EXECUTABLE,
  args: ["--mute-audio", "--enable-gpu", "--ignore-gpu-blocklist"],
});
try {
  const page = await browser.newPage({ viewport: { width: 1459, height: 912 }, locale: "en-US" });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.addInitScript(() => {
    if (window !== top) return;
    localStorage.setItem("lang", "en");
    localStorage.setItem("spaceVisualSettings", JSON.stringify({qualityPreset:"simplified", motionBlur:false}));
    sessionStorage.setItem("spaceSessionPoseV1", JSON.stringify({
      version: 1, position: [-26.9714,22.89,1.85], yaw:0, pitch:-.36,
    }));
  });
  const shot = async name => {
    if (process.env.SPACE_SHOTS) await page.screenshot({path:resolve(process.env.SPACE_SHOTS, name + ".png")});
  };
  await page.goto(url.href);
  await page.locator('.start-lobby[data-intro="settled"][data-ready="true"]').waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  await shot("entrances");
  const buttons = page.locator(".start-lobby__entries button");
  assert.deepEqual(await buttons.locator("span").allTextContents(), ["Enter Space","Enter Studio"]);
  await buttons.first().click();
  await page.locator(".topbar").waitFor();
  await page.waitForTimeout(1050);
  await shot("west");
  const volume = page.locator(".work-volume");
  const open = async () => {
    await page.mouse.click(710,430);
    await page.locator('.work-volume[data-state="ready"]').waitFor({timeout:12000});
    assert.equal(await volume.getAttribute("data-display"), "hologram");
    assert.equal(await volume.locator("h1").innerText(), "Sky Village");
    await page.waitForTimeout(2080);
    assert.equal(await page.evaluate(() => document.pointerLockElement),null);
  };
  const back = async () => {
    await volume.waitFor({state:"detached",timeout:5000});
    await page.waitForFunction(() => document.pointerLockElement?.id === "space-pointer-lock-target");
    await page.waitForTimeout(330);
  };
  await open();
  await shot("projection");
  for (const [x,y] of [[42,470], [734,415]]) {
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(1350,771,{steps:5});
    await page.mouse.move(42,470,{steps:5});
    await page.mouse.up();
    await page.waitForTimeout(440);
    assert.equal(await volume.getAttribute("data-closing"), "false","dragging out must not close a work");
  }
  await page.mouse.click(388,270);
  assert.equal(await volume.getAttribute("data-closing"), "false","blank near a model is not an exit");
  const photo = volume.locator(".work-volume__strip button").nth(1);
  await photo.click();
  await page.waitForTimeout(1050);
  await shot("photo");
  await volume.locator("h1 button").click();
  assert.equal(await volume.getAttribute("data-reading"), "false");
  await page.waitForTimeout(1110);
  await page.mouse.click(1420,892);
  await back();
  await open();
  await photo.click();
  await page.waitForTimeout(1040);
  await page.mouse.click(17,510);
  await back();
  await open();
  await volume.locator(".work-volume__exit").click();
  await back();
  assert.deepEqual(errors, []);
  console.log("Sky Village at west bay. Drag, margins, title, photos, SPACE and cursor return passed.");
} finally {
  await browser.close();
}
