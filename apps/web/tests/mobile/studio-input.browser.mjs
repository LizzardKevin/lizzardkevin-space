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
    await page.mouse.move(165, 400);
    await page.mouse.down();
    await page.mouse.move(273, 370, {steps:12});
    await page.mouse.up();
    return;
  }
  for (let i=0; i<=12; i++) {
    await session.send("Input.dispatchTouchEvent", {
      type: i ? "touchMove" : "touchStart",
      touchPoints: [{x:165 + 9*i, y:400 - 2.5*i}],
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
    const side = image.width;
    ctx.drawImage(image, 0, (image.height - side) / 2, side, side, 0, 0, 40, 56);
    return [...ctx.getImageData(0, 0, 40, 56).data].filter((_,i) => i % 4 === 1);
  }, bytes.toString("base64"));
};
const difference = (a, b) => a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / a.length;

try {
  for (const mode of ["live","paper"]) {
    if (mode === "paper") {
      await page.route("**/studio/touch.html", r => r.fulfill({contentType:"text/html",body:"<body></body>"}));
      await page.route(/\/cabinet[^/]*\.bin$/, route => route.fulfill({ status: 204 }));
    }
    await page.goto(base.href);
    page.setDefaultTimeout(7000);
    const ready = page.locator('.studio-stage[data-phase="' + mode + '"]');
    await ready.waitFor({timeout:60000});
    if (mode === "paper") await page.locator('[data-cabinet="angles"]').waitFor({state:"attached"});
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
      // Opening the drawer on a close-up used to clip the image at both
      // sides of the shrunken iframe, leaving strips ~24px wide on a phone.
      await contact("touchStart", {x:124,y:312,id:1}, {x:229,y:416,id:2});
      await contact("touchMove", {x:69,y:239,id:1}, {x:282,y:486,id:2});
      await contact("touchEnd");
      await page.waitForTimeout(300);
      const zoomed = await currentImage();
      await page.locator(".md-trigger").tap();
      await page.locator('.media-drawer[data-mode="open"]').waitFor();
      const frame = stage.locator("iframe");
      const bounds = await frame.boundingBox();
      assert.equal(bounds.x, 0, "Do not move the live player inside the left edge");
      assert.equal(bounds.width, 390, "Reframe the camera, not the touch canvas");
      const edge = await page.evaluate(() => [2,387].map(x => document.elementFromPoint(x,340)?.tagName));
      assert.deepEqual(edge, ["IFRAME","IFRAME"], "Both edges must still accept gestures");
      // Inspect both sides of the model, above the drawer, in the 40 × 56 sample.
      const opened = await currentImage();
      for (const x of [0,39]) {
        const strip = Array.from({length:45}, (_,y) => opened[y*40+x]);
        assert.ok(Math.max(...strip)-Math.min(...strip)>20, "The image must reach both screen edges");
      }
      await page.locator(".md-collapse").tap();
      await page.waitForTimeout(300);
      assert.ok(difference(zoomed, await currentImage()) < 6, "Closing must preserve zoom and pan");
      await page.touchscreen.tap(345,90);
      await page.waitForTimeout(420);

      const end = {x:214,y:255,id:1};
      await contact("touchStart", {x:162,y:267,id:1});
      await contact("touchMove", {x:195,y:260,id:1});
      await contact("touchMove", end);
      await page.waitForTimeout(310);
      await contact("touchStart", end, {x:326,y:600,id:2});
      await contact("touchEnd");
      await page.waitForTimeout(460);
      assert.equal(page.url(),base.href,"A second finger touching the journal must not open it mid-turn");
      await page.touchscreen.tap(345,90);
      await page.waitForTimeout(420);
    }
    for (const [x, y, path] of [[165,400,"works/arch_treehabitat"], [241,343,"profile"], [304,592,"devstories"]]) {
      await page.touchscreen.tap(x, y);
      await page.waitForURL(new URL(path, base).href);
      await page.locator(".projection-reader").waitFor();
      await page.goBack();
      await ready.waitFor();
      await page.locator(".md-trigger").waitFor();
      await page.waitForTimeout(400);
    }
    // Switch from a mounted title to a different LP. A tap on the main
    // display must agree with the raised card, even in the angle-sheet view.
    await page.locator(".md-trigger").tap();
    const card = id => page.locator('[data-project="' + id + '"]');
    await card("arch_uabb_exhibit").tap();
    await card("arch_uabb_exhibit").tap();
    await page.waitForURL("**/works/arch_uabb_exhibit");
    await page.locator(".md-key[aria-current=true]").tap();
    await card("arch_3d_printing_architecture").tap();
    await card("arch_3d_printing_architecture").locator(".md-play").waitFor();
    await page.waitForTimeout(560);
    await page.touchscreen.tap(167,289);
    await page.waitForURL("**/works/arch_3d_printing_architecture");
    await page.locator(".projection-title").filter({hasText:"3D"}).waitFor();
  }
  // Hold a tap across the real first frame. Replacing the preview under
  // the finger used to drop pointerup, leaving the work unopened.
  await page.unroute("**/studio/touch.html");
  await page.unroute(/\/cabinet[^/]*\.bin$/);
  let resume;
  const gate = new Promise(resolve => {resume=resolve});
  await page.route("**/studio/touch.bin",async route=>{await gate;await route.continue()});
  await page.goto(base.href,{waitUntil:"domcontentloaded"});
  await page.locator('[data-cabinet="mesh"]').waitFor();
  await page.locator(".studio-intro").waitFor({state:"detached"});
  if (session) await session.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:165,y:400}]});
  else { await page.mouse.move(165,400); await page.mouse.down(); }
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
