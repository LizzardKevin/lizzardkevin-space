import { createRequire } from "node:module";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { storageKey, defaults } from "../../src/desktop/workLens.ts";

const url = new URL(process.argv[2]);
assert.ok(["localhost","127.0.0.1"].includes(url.hostname));
const { chromium } = createRequire(import.meta.url)(resolve(process.env.SPACE_PLAYWRIGHT_MODULE));
const browser = await chromium.launch({
  executablePath:process.env.SPACE_CHROMIUM_EXECUTABLE, headless:true,
  args:["--mute-audio","--enable-gpu","--ignore-gpu-blocklist"],
});
try {
  const page = await browser.newPage({ viewport:{width:2560,height:1271},locale:"zh-CN" });
  const issues = [];
  page.on("pageerror", e => { issues.push(e.message); console.log(String(e.message).slice(0,150)); });
  page.setDefaultTimeout(15000);
  const active = () => page.locator('.machine-room[data-stage="active"]').waitFor({timeout:45000});
  const entries = page.locator(".work-list__row");
  const index = page.locator('.work-directory button[aria-haspopup="dialog"]');
  const settings = page.locator('.topbar__settingsButton');
  const sliders = page.locator('.studio-lens input');
  const shot = async name => {
    if(process.env.SPACE_SHOTS) await page.screenshot({path:resolve(process.env.SPACE_SHOTS, name+".jpg"),quality:94});
  };
  const pause = ms => page.waitForTimeout(ms);
  await page.addInitScript(() => {
    if(top===self) return;
    window.trace = { events: [] };
    window.addEventListener("studio-lens", e => { window.trace.lens = e.detail; });
    window.addEventListener("studio-directory", e => { window.trace.browsing = e.detail; });
    window.addEventListener("studio-preview", e => { window.trace.events.push(e.detail); });
  });
  const player = () => page.frames().find(f => f.url().includes("studio/index.html"));
  const trace = () => player().evaluate(() => window.trace);
  await page.goto(url.href);
  await page.locator('.start-lobby[data-ready=true]').waitFor();
  await page.locator('[data-room=studio]').click();
  await active();
  await index.click();
  await pause(700);
  const list=page.locator('.work-list[open]');
  const rect=await list.boundingBox();
  assert.ok(rect.y<115&&rect.x>2000&&rect.height<900);
  assert.equal(await list.evaluate(el=>getComputedStyle(el,"::backdrop").backgroundColor),"rgba(0, 0, 0, 0)");
  assert.equal(await entries.count(),15);
  await entries.nth(10).hover();
  await pause(430);
  assert.equal((await trace()).events.at(-1),"arch_sky_village");
  await shot('work-menu');
  for (const i of [0,1,2,3,4,5,6,7,8,9,10,11,12,13,14]) {
    await entries.nth(i).hover();
    await pause(58);
  }
  assert.equal(new Set((await trace()).events.filter(Boolean)).size,15);
  await page.keyboard.press("Escape");
  await list.waitFor({state:"hidden"});
  await pause(110);
  assert.equal((await trace()).events.at(-1),null);
  await index.click();
  await entries.nth(8).click();
  await page.locator(".studio-enlarge").waitFor();
  await page.mouse.move(1280,620);
  await pause(1350);
  assert.deepEqual((await trace()).lens,defaults);
  await shot('work-large');
  for (const [shotName, key, yaw, pitch] of [
    ['work-straight','Home',0,0], ['work-tilt','End',25,24],
  ]) {
    await settings.click();
    await sliders.nth(1).press(key);
    await sliders.nth(2).press(key);
    await settings.click();
    await page.mouse.move(1280,620);
    await pause(460);
    assert.deepEqual((await trace()).lens,{scale:1,yaw,pitch});
    await shot(shotName);
  }
  await settings.click();
  await page.getByRole('button',{name:'恢复默认',exact:true}).click();
  await settings.click();
  const prior = await page.locator('.studio-enlarge').innerText();
  await index.click();
  await entries.nth(12).hover();
  await pause(1040);
  assert.equal((await trace()).browsing,true);
  assert.equal((await trace()).events.at(-1),"game_shenzhen_waters");
  assert.ok(await page.locator('.studio-enlarge').isHidden());
  await shot('work-in-directory');
  await page.keyboard.press('Escape');
  await list.waitFor({state:"hidden"});
  await pause(1020);
  assert.equal((await trace()).browsing,false);
  assert.equal(await page.locator('.studio-enlarge').innerText(), prior);
  await shot('work-restored');
  await settings.click();
  await sliders.first().waitFor();
  const range=await sliders.first().boundingBox();
  await page.mouse.move(range.x+range.width*.55,range.y+range.height/2);
  await page.mouse.down();
  await page.mouse.move(range.x+range.width*.82,range.y+range.height/2,{steps:9});
  await page.mouse.up();
  await sliders.nth(1).press('Home');
  await sliders.nth(2).press('Home');
  await pause(510);
  const custom=(await trace()).lens;
  assert.ok(custom.scale>1 && custom.yaw===0 && custom.pitch===0);
  assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),storageKey),custom);
  await shot('work-tuning');
  await settings.click();
  await page.mouse.move(1250,580);
  await pause(650);
  await shot('work-flat');
  await page.mouse.click(1190,566);
  await pause(870);
  await shot('work-words');
  await page.mouse.click(110,190);
  await pause(1100);
  await page.getByRole('button',{name:'个人简介',exact:true}).click();
  await page.mouse.move(1260,610);
  await pause(1850);
  await shot('work-bio');
  await page.reload();
  await active();
  await pause(310);
  assert.deepEqual((await trace()).lens,custom);
  await settings.click();
  await page.getByRole('button',{name:'恢复默认',exact:true}).click();
  await pause(210);
  assert.deepEqual((await trace()).lens,defaults);
  await settings.click();
  await page.setViewportSize({width:1366,height:820});
  await pause(540);
  await index.click();
  await pause(700);
  await entries.nth(13).hover();
  await pause(370);
  await shot('work-menu-narrow');
  const last=await entries.last().boundingBox();
  assert.ok(last.y+last.height<820);
  assert.deepEqual(issues,[]);
  console.log("15 works, escape, real range drag, persistence, reset",custom);
} finally {await browser.close();}
