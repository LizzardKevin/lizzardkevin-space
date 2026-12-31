import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const base = new URL(process.argv[2]);
assert.ok(["127.0.0.1", "localhost"].includes(base.hostname));
const { chromium, webkit } = createRequire(import.meta.url)(resolve(process.env.SPACE_PLAYWRIGHT_MODULE));
const isWebKit = process.argv[3] === "webkit";
const browser = isWebKit ? await webkit.launch({ headless: true }) : await chromium.launch({
  headless: true, executablePath: process.env.SPACE_CHROMIUM_EXECUTABLE,
  args: ["--mute-audio", "--enable-gpu", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({
  viewport: {width:390, height:844}, locale:"zh-CN", hasTouch:true, isMobile:true,
  colorScheme:"dark", reducedMotion:"reduce",
});
const errors = [], sheets = [];
page.on("pageerror", error => errors.push(error.message));
page.on("request", request => {
  if (request.url().includes("turntable-")) sheets.push(request.url());
});
await page.context().route(/^https?:/, route => new URL(route.request().url()).origin === base.origin
  ? route.continue() : route.abort());

// Only the permission prompt and physical sensor readings are simulated.
// Pointer events, scene picking and navigation run in the actual browser.
await page.addInitScript(() => {
  if (window !== top) return;
  window.permissionsAsked = [];
  if (!window.DeviceOrientationEvent) window.DeviceOrientationEvent = class extends Event {};
  Object.defineProperty(DeviceOrientationEvent, "requestPermission", { value: () => {
    window.permissionsAsked.push(navigator.userActivation.isActive);
    return Promise.resolve(window.denyMotion ? "denied" : "granted");
  } });
});

async function sample(gamma) {
  await page.evaluate(value => {
    window.dispatchEvent(Object.assign(new Event("deviceorientation"), { alpha: 0, beta: 30, gamma: value }));
  }, gamma);
  await page.waitForTimeout(160);
}

const session = isWebKit ? null : await page.context().newCDPSession(page);
async function drag() {
  if (!session) {
    await page.mouse.move(165, 260);
    await page.mouse.down();
    await page.mouse.move(273, 230, {steps:12});
    await page.mouse.up();
    return;
  }
  for (let i=0; i<=12; i++) {
    await session.send("Input.dispatchTouchEvent", {
      type: i ? "touchMove" : "touchStart",
      touchPoints: [{x:165 + 9*i, y:260 - 2.5*i}],
    });
  }
  await session.send("Input.dispatchTouchEvent", {type:"touchEnd",touchPoints:[]});
}

const stage = page.locator(".studio-stage");
const tilt = page.getByRole("button", { name:"陀螺仪" });
const currentImage = async () => {
  const bytes = await stage.screenshot();
  return page.evaluate(async data => {
    const image = new Image();
    image.src = "data:image/png;base64," + data;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 40;
    canvas.height = 56;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(image, 0, 0, 40, 56);
    return [...ctx.getImageData(0, 0, 40, 56).data].filter((_,i) => i % 4 === 1);
  }, bytes.toString("base64"));
};
const difference = (a, b) => a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / a.length;

try {
  for (const mode of ["live","paper"]) {
    if (mode === "paper") await page.route("**/studio/touch.html", r =>
      r.fulfill({contentType:"text/html",body:"<body></body>"}));
    await page.goto(base.href);
    const ready = page.locator('.studio-stage[data-phase="' + mode + '"]');
    await ready.waitFor({timeout:60000});
    await page.waitForTimeout(350);
    const centre = await currentImage();
    assert.deepEqual(await page.evaluate(() => window.permissionsAsked), []);
    await drag();
    await page.waitForTimeout(850);
    assert.equal(page.url(), base.href, "A swipe across the screen must not play a record");
    const turned = await currentImage();
    assert.ok(difference(centre, turned) > 10, "Release should retain the new view");
    await page.touchscreen.tap(345, 90);
    await page.waitForTimeout(350);
    assert.ok(difference(centre, await currentImage()) < 6, "Tap the empty desk to reset");
    await page.evaluate(() => { window.denyMotion = true; });
    await tilt.tap();
    await page.locator(".studio-motion-status").waitFor();
    assert.equal(await tilt.getAttribute("aria-pressed"),"false");
    await drag();
    await page.waitForTimeout(420);
    assert.ok(difference(centre, await currentImage()) > 10, "Denying motion access must leave touch rotation available");
    await page.touchscreen.tap(345,90);
    await page.waitForTimeout(420);
    await page.evaluate(() => { window.denyMotion = false; });
    await tilt.tap();
    await page.locator('.studio-tilt[aria-pressed="true"]').waitFor();
    await sample(0);
    await sample(24);
    await page.waitForTimeout(380);
    assert.deepEqual(await page.evaluate(() => window.permissionsAsked), [true, true]);
    assert.ok(difference(centre, await currentImage()) > 7, "Tilting should change the visible angle");
    await tilt.tap();
    await page.waitForTimeout(360);
    if (mode === "live") assert.equal(sheets.length, 0, "A real-time visit does not need prerendered views");
    else assert(sheets.length > 0);
    if (session && mode === "live") {
      const contact = (type, ...touchPoints) => session.send("Input.dispatchTouchEvent", { type, touchPoints });
      const end = {x:214,y:255,id:1};
      await contact("touchStart", {x:162,y:267,id:1});
      await contact("touchMove", {x:195,y:260,id:1});
      await contact("touchMove", end);
      await page.waitForTimeout(310);
      await contact("touchStart", end, {x:326,y:407,id:2});
      await contact("touchEnd");
      await page.waitForTimeout(460);
      assert.equal(page.url(),base.href,"A second finger touching the journal must not open it mid-turn");
      await page.touchscreen.tap(345,90);
      await page.waitForTimeout(420);
    }
    for (const [x, y, path] of [[165,266,"works/arch_treehabitat"], [241,205,"profile"], [304,460,"devstories"]]) {
      await page.touchscreen.tap(x, y);
      await page.waitForURL(new URL(path, base).href);
      await page.locator(".studio-playhead").waitFor();
      await page.goBack();
      await ready.waitFor();
      await page.locator(".studio-sleeves").waitFor();
      await page.waitForTimeout(400);
    }
  }
  // Hold a tap across the real first frame. Replacing the preview under
  // the finger used to drop pointerup, leaving the work unopened.
  await page.unroute("**/studio/touch.html");
  let resume;
  const gate = new Promise(resolve => {resume=resolve});
  await page.route("**/studio/desk.bin",async route=>{await gate;await route.continue()});
  await page.goto(base.href,{waitUntil:"domcontentloaded"});
  await page.locator("canvas.studio-turntable").waitFor();
  if (session) await session.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:165,y:266}]});
  else { await page.mouse.move(165,266); await page.mouse.down(); }
  resume();
  await page.locator('.studio-stage[data-phase="painting"] canvas.studio-turntable').waitFor({timeout:45000});
  if (session) await session.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  else await page.mouse.up();
  await page.waitForURL(new URL("works/arch_treehabitat",base).href);
  await page.locator('.studio-stage[data-phase="live"]').waitFor();
  assert.deepEqual(errors, []);
  console.log("Passed cabinet rotation, screen/tree/journal taps and simulated orientation in both modes.");
} finally {
  await browser.close();
}
