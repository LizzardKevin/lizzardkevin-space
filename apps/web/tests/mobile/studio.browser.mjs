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
page.on("pageerror", error => errors.push(error.message));
page.on("console", message => {
  if (message.type() === "error") errors.push(message.text().slice(0, 200));
});
page.on("request", request => {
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

try {
  await page.goto(url.href);
  await checkFrame();
  const poster = page.locator(".studio-poster");
  await poster.waitFor({ state: "hidden" });
  assert.equal(await page.locator(".pocket-cloud").count(), 0);
  assert.match(await page.title(), /STUDIO/);
  const sky = page.locator('[data-project="arch_sky_village"]');
  await sky.scrollIntoViewIfNeeded();
  await sky.tap();
  await page.waitForURL("**/works/arch_sky_village");
  const details = page.locator(".studio-selection");
  await details.filter({hasText:'06A'}).waitFor();
  await page.getByRole("button", { name: "切换到英文" }).tap();
  await details.filter({hasText:"View"}).waitFor({timeout:3000});
  assert.equal(await page.locator(".studio-about").innerText(),"About");
  await page.getByRole("button", { name: "Switch to Chinese" }).tap();
  await details.filter({hasText:"详情"}).waitFor({timeout:3000});
  assert.equal(await page.locator(".studio-about").innerText(),"关于我");
  await page.getByRole("button", { name: "下一件" }).tap();
  await page.waitForURL("**/works/game_twin_gallery");
  await details.filter({hasText:"06B"}).waitFor();
  await page.getByRole("button", { name: "下一件" }).tap();
  await page.waitForURL("**/works/photo_nyc_storybook");
  await details.filter({hasText:'SD 01'}).waitFor();
  await details.tap();
  await page.locator(".studio-photos").waitFor();
  await page.goBack();
  await page.locator(".studio-photos").waitFor({ state: "detached" });
  await checkFrame();
  await page.getByRole("button", { name: "收起投影" }).tap();
  await page.locator(".studio-sleeves").waitFor();
  await page.setViewportSize({ width: 844, height: 390 });
  await checkFrame();
  await page.locator(".studio-rack a").tap();
  const rows = page.locator(".studio-index a");
  await rows.first().waitFor();
  assert.equal(await rows.count(), 16);
  await rows.last().tap();
  await page.waitForURL("**/works/game_detective_study");
  await checkFrame();
  await page.goBack();
  await rows.last().waitFor();
  await page.goBack();
  await page.locator(".studio-about").tap();
  await page.waitForURL("**/profile");
  await checkFrame();
  await details.tap();
  await page.waitForURL("**/devstories");
  await checkFrame();
  await page.getByRole("button", { name: "切换到英文" }).tap();
  await page.waitForFunction(()=>document.title.startsWith("Dev Stories"),null,{timeout:3000});
  await page.getByRole("button", { name: "Switch to Chinese" }).tap();
  await page.waitForFunction(()=>document.title.startsWith("开发日志"),null,{timeout:3000});
  assert.equal(frames, 1, "Keep one machine through reading, history and rotation");

  await page.route("**/studio/touch.html", route =>
    route.fulfill({ contentType: "text/html", body: "<body></body>" }));
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(new URL("works/arch_treehabitat", url).href);
  await page.locator('.studio-stage[data-phase="paper"]').waitFor();
  assert.equal(await page.locator(".studio-photos img").count(), 5);
  await page.getByRole("button", { name: "收起投影" }).tap();
  await page.locator(".studio-sleeves").waitFor();
  await poster.waitFor({ state: "visible" });
  await poster.evaluate(image => image.decode());
  assert.match(await poster.getAttribute("src"), /studio-dark/);
  await page.locator(".studio-theme").tap();
  await page.waitForFunction(() => document.querySelector(".studio-poster")?.src.includes("studio-light"));
  await poster.evaluate(image => image.decode());
  await page.locator(".studio-about").tap();
  await page.locator(".studio-text").waitFor();
  assert.equal(frames, 2);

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
  assert.deepEqual(errors, []);
  console.log("Mobile STUDIO touch, GPU readiness, direct links, history and reading mode passed.");
} finally {
  await browser.close();
}
