import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const url = new URL(process.argv[2]);
assert.ok(["127.0.0.1", "localhost"].includes(url.hostname));
const { chromium, webkit } = createRequire(import.meta.url)(resolve(process.env.SPACE_PLAYWRIGHT_MODULE));
const browser = process.argv[3] === "webkit" ? await webkit.launch({ headless: true }) : await chromium.launch({
  headless: true,
  executablePath: process.env.SPACE_CHROMIUM_EXECUTABLE,
  args: ["--mute-audio", "--enable-gpu", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({
  isMobile: true, hasTouch: true, locale: "zh-CN", reducedMotion: "reduce",
  viewport: { width: 390, height: 844 }, colorScheme: "dark",
});
const errors = [];
let frames = 0;
const openingRequests = [];
page.on("pageerror", error => errors.push(error.message));
page.on("console", message => {
  if (message.type() === "error") errors.push(message.text().slice(0, 200));
});
page.on("request", request => {
  openingRequests.push(request.url());
  if (request.url().endsWith("/studio/touch.html")) {
    assert.equal(request.method(), "GET");
    frames++;
  }
});
await page.context().route(/^https?:/, route => new URL(route.request().url()).origin === url.origin
  ? route.continue() : route.abort());

async function checkFrame() {
  const stage = page.locator('.studio-stage[data-phase="live"]');
  await stage.waitFor({ timeout: 60000 });
  // A history change precedes the React commit and the next compositor frame.
  const frame = stage.locator("iframe");
  await frame.waitFor({state:"visible"});
  const end = Date.now() + 3500;
  let bytes = 0;
  do {
    bytes = (await frame.screenshot()).length;
  } while (bytes <= 8000 && Date.now() < end);
  assert.ok(bytes > 8000, "The live STUDIO frame must contain a rendered scene");
  assert.equal(await page.locator("vite-error-overlay").count(), 0);
}

page.setDefaultTimeout(8500);
// Observe real taps, the compositor masks, and text added by lazy readers.
async function languagePixels() {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const language = page.locator(".studio-language");
  for (const target of ["en", "zh"]) {
    await page.evaluate(() => {
      window.inkFrames = [];
      function sample(e) {
        const root = document.querySelector(".mobile-studio");
        const missing = [];
        const brand = root.querySelector(".studio-brand h1,.studio-back,.studio-wordmark");
        const cell = e.detail[0];
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let visible = 0;
        while (walker.nextNode()) {
          const node = walker.currentNode, element = node.parentElement;
          if (!node.textContent.trim() || !element || brand?.contains(element) ||
              element.closest("svg,.studio-tray-host[aria-hidden=true]")) continue;
          const rect = element.getBoundingClientRect();
          if (!rect.width || !rect.height || rect.right < 0 || rect.bottom < 0 ||
              rect.left >= innerWidth || rect.top >= innerHeight ||
              getComputedStyle(element).fontSize === "0px" || getComputedStyle(element).visibility === "hidden") continue;
          visible++;
          const ink = element.closest('[style*="repeating-conic-gradient"]');
          if (!!cell !== !!ink) missing.push(node.textContent.slice(0, 32));
        }
        window.inkFrames.push({ cell, lang: root.lang, visible, missing,
          staticBrand: !!brand && !brand.closest('[style*="repeating-conic-gradient"]') });
        if (!cell) window.removeEventListener("studio-ink", sample);
      }
      window.addEventListener("studio-ink", sample);
    });
    await language.tap();
    await page.waitForFunction(() => window.inkFrames.at(-1)?.cell === 0);
    const steps = await page.evaluate(() => window.inkFrames);
    assert.equal(steps.at(-1).lang, target);
    assert.notEqual(steps[0].lang, target);
    assert.ok(steps.some(s => s.cell > 0 && s.lang === target));
    for (const frame of steps) {
      assert(frame.visible >= 3 && frame.staticBrand, "Keep STUDIO still while switching language");
      assert.deepEqual(frame.missing, [], "Every visible label should dissolve together");
    }
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
}

async function selectCard(id) {
  const card=page.locator('[data-project="'+id+'"]');
  await page.keyboard.press("Tab");
  await card.focus();
  await card.tap();
  await page.locator('[data-project="'+id+'"][aria-pressed="true"]').waitFor();
  assert.equal(await page.locator(".projection-reader").count(),0);
  await page.locator(".md-subject").waitFor();
  await card.tap();
  await page.waitForURL("**/works/"+id);
  await page.locator('.media-drawer[data-mode="peek"]').waitFor();
}

try {
  await page.goto(url.href);
  await checkFrame();
  assert.ok(!openingRequests.some(url => url.endsWith("/studio/desk.bin")), "Keep the desktop assembly off the phone");
  const mesh = openingRequests.findIndex(url=>/\/cabinet-[^/]+\.bin$/.test(url) || url.endsWith("/cabinet.bin"));
  assert.ok(mesh>=0 && mesh<openingRequests.findIndex(url=>url.endsWith("/studio/touch.bin")), "Load the first orbit before the full assembly");
  assert.ok(!openingRequests.some(url=>url.endsWith(".mp4") || url.endsWith("/SPACE-Ink.woff2") || url.includes("DesktopApp-")), "Opening the desk must not load movies, desktop entry or the full typeface");
  const poster = page.locator(".studio-poster");
  await poster.waitFor({ state: "hidden" });
  assert.equal(await page.locator(".pocket-cloud").count(), 0);
  assert.match(await page.title(), /STUDIO/);
  assert.equal(await page.locator(".media-drawer").getAttribute("data-mode"),"closed");
  assert.equal(await page.locator(".mobile-studio").getAttribute("data-theme"),"dark");
  await languagePixels();
  await page.locator(".md-trigger").tap();
  await page.locator('.media-drawer[data-mode="open"]').waitFor();
  assert.equal(await page.locator(".md-key").count(),16);
  await languagePixels();
  await selectCard("arch_treehabitat");
  const reader=page.locator(".projection-reader");
  await reader.waitFor();
  await languagePixels();
  const picture=reader.locator(".projection-frame img");
  const src=await picture.getAttribute("src");
  await reader.locator(".projection-frame button").last().tap();
  await page.waitForFunction(src => document.querySelector(".projection-frame img")?.getAttribute("src") !== src, src);
  await reader.locator(".projection-frame button").first().tap();
  await page.waitForFunction(src => document.querySelector(".projection-frame img")?.getAttribute("src") === src, src);
  const zoom = reader.locator(".projection-magnify");
  const size = () => picture.evaluate(img => img.getBoundingClientRect().width);
  const originalWidth = await size();
  await zoom.tap();
  assert(await size() > originalWidth * 2);
  await zoom.tap();
  if (process.argv[3] !== "webkit") {
    const input = await page.context().newCDPSession(page);
    const touch = (type, ...xx) => input.send("Input.dispatchTouchEvent", {
      type, touchPoints:xx.map((x,i) => ({id:i+1,x,y:210})),
    });
    await touch("touchStart",145,245);
    await touch("touchMove",95,295);
    await touch("touchEnd");
    assert(await size() > originalWidth * 1.6);
    const left = () => picture.evaluate(img => img.getBoundingClientRect().left);
    const startX = await left();
    await touch("touchStart",162);
    await touch("touchMove",250);
    await touch("touchEnd");
    assert(await left() > startX + 40);
    assert.equal(await picture.getAttribute("src"), src, "Dragging a magnified plan must never turn the page.");
    await zoom.tap();
    await touch("touchStart",250);
    await touch("touchMove",128);
    await touch("touchEnd");
    assert.notEqual(await picture.getAttribute("src"), src, "Swiping a fitted image still turns exactly one page.");
    await reader.locator(".projection-frame button").first().tap();
    await page.waitForFunction(src => document.querySelector(".projection-frame img")?.getAttribute("src") === src, src);
    await input.detach();
  }
  await page.getByRole("button", { name:"切换到英文" }).tap();
  await page.getByRole("button", { name:"Switch to Chinese" }).waitFor();
  assert.equal(await page.locator(".studio-about").innerText(),"About");
  assert.equal(await picture.getAttribute("src"),src);
  await page.getByRole("button", { name:"Switch to Chinese" }).tap();
  await page.locator('.md-key[aria-current="true"]').tap();
  await page.locator('.media-drawer[data-mode="open"]').waitFor();
  assert.equal(await reader.count(),1);
  await selectCard("arch_sky_village");
  await reader.filter({hasText:'06A'}).waitFor();
  await page.locator('.md-key[aria-current="true"]').tap();
  await selectCard("game_twin_gallery");
  await reader.filter({hasText:'06B'}).waitFor();
  assert.equal(await reader.locator(".projection-steps i").count(),2);
  await page.locator('.md-key[aria-current="true"]').tap();
  await selectCard("photo_nyc_storybook");
  await reader.filter({hasText:'SD 01'}).waitFor();
  await reader.locator(".projection-frame button").last().tap();
  await reader.getByRole("status").filter({hasText:"02 / 04"}).waitFor();
  const spread = await picture.getAttribute("src");
  for (const enlarged of [true, false]) {
    await page.touchscreen.tap(272,212);
    await page.waitForTimeout(112);
    await page.touchscreen.tap(273,213);
    await page.waitForTimeout(320);
    assert.equal(await reader.locator(".projection-frame").getAttribute("data-zoomed"), String(enlarged));
    assert.equal(await picture.getAttribute("src"), spread, "Double tap must never advance the spread.");
  }
  await page.locator('.md-key[aria-current="true"]').tap();
  await selectCard("tool_voxnip");
  const demo = page.locator(".demo-trigger");
  await demo.waitFor();
  assert(!openingRequests.some(url=>url.endsWith("showcase.mp4")), "Do not download the demo before an explicit tap.");
  await demo.tap();
  await page.waitForFunction(() => document.querySelector(".work-demo[open] video")?.currentTime > 0);
  await page.locator(".work-demo[open] button").tap();
  await page.locator(".work-demo[open]").waitFor({state:"detached"});
  await page.getByRole("button", {name:"收起投影"}).tap();
  await reader.waitFor({state:"detached"});
  await page.setViewportSize({width:844,height:390});
  await checkFrame();
  await page.locator(".md-trigger").tap();
  await selectCard("game_detective_study");
  await checkFrame();
  if (process.argv[3] !== "webkit") {
    await page.setViewportSize({width:390,height:844});
    await reader.locator(".projection-frame button").first().tap();
    await reader.getByRole("status").filter({hasText:"05 / 05"}).waitFor();
    await picture.evaluate(img => img.decode());
    const input = await page.context().newCDPSession(page);
    const point = async () => picture.evaluate(img => {
      const b = img.getBoundingClientRect();
      return {u:(243-b.x)/b.width, v:(291-b.y)/b.height};
    });
    const origin = await point();
    const pinch = (type, half) => input.send("Input.dispatchTouchEvent", {
      type, touchPoints:half ? [{id:1,x:243-half,y:291},{id:2,x:243+half,y:291}] : [],
    });
    await pinch("touchStart",27);
    for (const gap of [38,50,68,84,102]) await pinch("touchMove",gap);
    await pinch("touchEnd",0);
    const end = await point();
    const rect = await picture.boundingBox();
    assert(rect.width > 1000 && Math.hypot((end.u-origin.u)*rect.width, (end.v-origin.v)*rect.height)<2,
      "The chosen line of dialogue must stay under the midpoint of the pinch.");
    await input.detach();
    await zoom.tap();
  }
  await page.locator(".studio-about").tap();
  await page.waitForURL("**/profile");
  await page.locator('.projection-reader[data-reader="archive"]').waitFor();
  await page.locator(".projection-copy").waitFor();
  await languagePixels();
  assert.equal(await page.locator(".studio-tray-host").getAttribute("aria-hidden"),"true");
  assert.equal(await page.locator(".media-drawer").getAttribute("data-mode"),"closed");
  await checkFrame();
  await page.locator(".projection-sections button").last().tap();
  await page.waitForURL("**/devstories");
  await checkFrame();
  await languagePixels();
  await page.getByRole("button", { name: "切换到英文" }).tap();
  await page.waitForFunction(()=>document.title.startsWith("Dev Stories"),null,{timeout:3000});
  await page.getByRole("button", { name: "Switch to Chinese" }).tap();
  await page.waitForFunction(()=>document.title.startsWith("开发日志"),null,{timeout:3000});
  await page.setViewportSize({width:390,height:844});
  const boat = page.locator("#devlog-14 a[href*='game_shenzhen_waters']");
  await boat.scrollIntoViewIfNeeded();
  const boatY = (await boat.boundingBox()).y;
  await boat.tap();
  await page.waitForURL("**/works/game_shenzhen_waters");
  await page.locator(".studio-back").tap();
  await boat.waitFor();
  assert(Math.abs((await boat.boundingBox()).y - boatY) < 3, "Return to the same sentence in the log.");
  await page.locator(".projection-sections button").first().tap();
  const profile = page.locator(".projection-copy");
  const link = profile.locator('#profile-experiments a[href*="game_shenzhen_waters"]');
  await link.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelector(".projection-copy")?.scrollTop > 100);
  const saved = await profile.evaluate(node => node.scrollTop);
  for (const back of ["site", "browser"]) {
    await link.tap();
    await page.waitForURL("**/works/game_shenzhen_waters");
    await page.locator(".projection-title").waitFor();
    if (back === "site") await page.locator(".studio-back").tap();
    else await page.goBack();
    await link.waitFor();
    await page.waitForFunction(y => Math.abs(document.querySelector(".projection-copy").scrollTop - y) < 3, saved);
  }
  assert.equal(frames, 1, "Keep one machine through reading, history and rotation");

  await page.route("**/studio/touch.html", route =>
    route.fulfill({ contentType: "text/html", body: "<body></body>" }));
  await page.route(/\/cabinet[^/]*\.bin$/, route => route.fulfill({ status: 204 }));
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(new URL("works/arch_treehabitat", url).href);
  await page.locator('.studio-stage[data-phase="paper"]').waitFor();
  assert.equal(await page.locator(".projection-steps i").count(), 5);
  await page.getByRole("button", { name: "收起投影" }).tap();
  await page.locator(".md-trigger").waitFor();
  await poster.waitFor({ state: "visible" });
  await poster.evaluate(image => image.decode());
  assert.match(await poster.getAttribute("src"), /studio-dark/);
  await page.locator(".studio-theme").tap();
  await page.waitForFunction(() => document.querySelector(".studio-poster")?.src.includes("studio-light"));
  await poster.evaluate(image => image.decode());
  await page.locator(".studio-about").tap();
  await page.locator(".projection-copy").waitFor();
  assert.equal(frames, 2);

  await page.unroute(/\/cabinet[^/]*\.bin$/);
  // WebKit may deliver the port in a later task than iframe.onload. A load
  // alone is neither success nor failure. Delay connection deliberately.
  await page.route("**/studio/touch.html", route => route.fulfill({ contentType: "text/html", body:
    '<body><script>window.onload=()=>setTimeout(()=>{' +
    'const c=new MessageChannel();c.port1.onmessage=e=>{if(e.data.type==="paint")' +
    'c.port1.postMessage({type:"ready",ticket:e.data.ticket})};' +
    'parent.postMessage("space:touch-studio",location.origin,[c.port2])},200)</script></body>'
  }));
  await page.goto(url.href);
  await page.locator('.studio-stage[data-phase="live"]').waitFor({ timeout: 5000 });
  assert.equal(frames, 3);
  await page.goto(new URL("works/",url).href);
  await page.locator('.media-drawer[data-mode="open"]').waitFor();
  assert.equal(await page.locator(".md-key").count(),16);
  assert.deepEqual(errors, []);
  console.log("Mobile STUDIO touch, GPU readiness, direct links, history and reading mode passed.");
} finally {
  await browser.close();
}
