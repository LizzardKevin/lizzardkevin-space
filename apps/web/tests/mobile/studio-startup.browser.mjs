// Exercise visible inputs before the slowest part of STUDIO is ready.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const base = new URL(process.argv[2]);
assert.ok(["localhost","127.0.0.1"].includes(base.hostname));
const { chromium, webkit } = createRequire(import.meta.url)(resolve(process.env.SPACE_PLAYWRIGHT_MODULE));
const kit = process.argv[3] === "webkit";
const browser = kit ? await webkit.launch({headless:true}) : await chromium.launch({
  headless:true, executablePath:process.env.SPACE_CHROMIUM_EXECUTABLE,
  args:["--enable-gpu","--ignore-gpu-blocklist","--mute-audio"],
});
const errors = [];
const viewport = { width:390, height:844 };
async function phone() {
  const p=await browser.newPage({viewport,hasTouch:true,isMobile:true,deviceScaleFactor:3,locale:"en-US",colorScheme:"dark"});
  p.on("pageerror",e=>errors.push(e.message));
  p.setDefaultTimeout(16000);
  return p;
}
async function lateDownload() {
  const page=await phone();
  await page.clock.install();
  const stage=page.locator(".studio-stage");
  const mesh=page.locator('[data-cabinet="mesh"]');
  let release;
  const gate=new Promise(resolve=>{release=resolve});
  let starts=0;
  await page.route("**/studio/touch.bin",async route=>{ starts++; await gate; await route.continue(); });
  const request=page.waitForRequest("**/studio/touch.bin");
  await page.goto(base.href,{waitUntil:"domcontentloaded"});
  await request;
  await mesh.waitFor();
  await page.locator(".studio-intro").waitFor({state:"detached"});
  await page.clock.fastForward(47000);
  await page.locator(".studio-view-mode").waitFor();
  assert.equal(await stage.getAttribute("data-phase"),"loading","A slow transfer must survive a long idle period");
  assert.equal(await stage.locator("iframe").count(),1,"Retry is optional and keeps the same live request");
  const unexpected=[];
  for(const [x,y] of [[174,484],[248,512],[102,470],[200,248],[330,251]]){
    await page.touchscreen.tap(x,y);
    await page.waitForTimeout(130);
    if(page.url()!==base.href){
      unexpected.push([x,y,page.url().slice(base.href.length)]);
      await page.goBack();await mesh.waitFor();
    }
  }
  console.log("Unrelated jumps on the unselected cabinet",unexpected);
  assert.deepEqual(unexpected,[], "Tapping an unassigned part must not open a work");
  // Physical spine centres, read from the projected 390 x 844 resting shot.
  const targets=[
    [138,326,"works/arch_treehabitat"],[145,328,"works/arch_uabb_exhibit"],
    [151,329,"works/arch_3d_printing_architecture"],[158,331,"works/arch_sovereignty_of_voices"],
    [165,333,"works/arch_mongolia_new_city"],[171,334,"works/arch_sky_village"],
    [262,373,"works/photo_nyc_storybook"],[268,362,"works/game_shenzhen_waters"],
    [279,372,"works/tool_voxnip"],[285,363,"works/game_detective_study"],
    [244,349,"profile"],[307,593,"devstories"],
  ];
  for(const [x,y,path] of targets){
    await page.touchscreen.tap(x,y);
    await page.waitForTimeout(280);
    assert.equal(page.url(),new URL(path,base).href,"Unexpected preview hit at "+x+","+y);
    await page.locator(".projection-reader").waitFor();
    await page.goBack();
    await mesh.waitFor();
    await page.locator(".studio-stage:not([inert])").waitFor();
  }
  assert.equal(starts,1,"Reopening the shelf must not restart the assembly transfer");
  release();
  await page.locator('.studio-stage[data-phase="live"]').waitFor({timeout:45000});
  await page.evaluate(()=>{
    const el=document.querySelector(".studio-stage");
    window.phaseChanges=[];
    new MutationObserver(()=>window.phaseChanges.push(el.dataset.phase)).observe(el,{attributes:true,attributeFilter:["data-phase"]});
  });
  for (const height of [717,765,732,844])await page.setViewportSize({width:390,height});
  await page.waitForTimeout(430);
  assert.ok((await page.evaluate(()=>window.phaseChanges)).every(p=>p==="live"),"Resizing an interactive cabinet must not reinsert the unresponsive poster");
  console.log("12 physical targets, independent taps, handover and viewport changes passed",await stage.getAttribute("data-phase"));
  await page.close();
}
async function firstSwipe() {
  const p = await phone();
  const hold = pattern => {
    let go;
    const turn = new Promise(resolve => { go = resolve; });
    return p.route(pattern, async route => { await turn; await route.continue(); }).then(() => go);
  };
  const mesh = await hold(/\/cabinet[^/]*\.bin$/);
  const angles = await hold(/\/turntable-[^/]*\.webp$/);
  const full = await hold("**/studio/touch.bin");
  await p.goto(base.href, {waitUntil:"domcontentloaded"});
  await p.locator("canvas.studio-turntable").waitFor();
  await p.touchscreen.tap(164,400);
  await p.locator(".studio-intro").waitFor({state:"detached"});
  assert.equal(p.url(),base.href,"Skipping the intro cannot open a project");
  assert.equal(await p.locator(".studio-poster:visible").count(),0,"Do not expose a still picture while both orbits are waiting");
  angles();
  const orbit = p.locator(".studio-angle");
  const drawn=()=> {
    const c=document.querySelector(".studio-angle");
    return c && c.getContext("2d").getImageData(158,144,1,1).data[3] > 0;
  };
  await p.waitForFunction(drawn);
  const before=await orbit.screenshot();
  await p.mouse.move(165,400);
  await p.mouse.down();
  await p.mouse.move(280,361,{steps:10});
  await p.mouse.up();
  await p.waitForTimeout(300);
  assert.notDeepEqual(await orbit.screenshot(),before,"The very first visible machine must turn");
  assert.equal(p.url(),base.href);
  await p.touchscreen.tap(15,180);
  await p.waitForTimeout(320);
  await p.touchscreen.tap(190,480);
  assert.equal(p.url(),base.href,"No fallback work on the speaker");
  // The second visible case is several pixels farther left on the angle
  // sheet. A finger already on it must keep that identity during handoff.
  await p.mouse.move(141,324);
  await p.mouse.down();
  mesh();
  await p.locator('[data-cabinet="mesh"]').waitFor();
  await p.mouse.up();
  await p.waitForTimeout(350);
  assert.equal(p.url(),new URL("works/arch_uabb_exhibit",base).href,"Pick the visible case the finger originally touched");
  await p.goBack();
  await p.locator(".studio-stage:not([inert])").waitFor();
  full();
  await p.locator('.studio-stage[data-phase="live"]').waitFor({timeout:45000});
  console.log("Delayed startup can skip, rotate, reset and hand over without opening a project");
  await p.close();
}
async function recovery() {
  const p = await phone();
  let broken = true, count = 0;
  await p.route("**/studio/touch.html", route => {
    count++;
    return broken ? route.fulfill({contentType:"text/html",body:"<body></body>"}) : route.continue();
  });
  await p.goto(base.href,{waitUntil:"domcontentloaded"});
  const retry = p.getByRole("button", {name:"Retry 3D"});
  const live = p.locator('.studio-stage[data-phase="live"]');
  await retry.waitFor();
  await p.locator('[data-cabinet="mesh"]').waitFor();
  await p.touchscreen.tap(178,488);
  assert.equal(p.url(),base.href,"A failed player must not turn the case into a generic link");
  await p.touchscreen.tap(165,333);
  await p.waitForURL("**/works/arch_mongolia_new_city");
  await p.goBack();
  broken = false;
  await retry.tap();
  await live.waitFor({timeout:45000});
  assert.equal(count,2);
  const frame = p.frames().find(f=>f.url().endsWith("/studio/touch.html"));
  const loss = await frame.evaluate(() => {
    const canvas = document.querySelector("canvas#scene");
    const device = canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context");
    if (device) device.loseContext();
    else canvas.dispatchEvent(new Event("webglcontextlost"));
    return device ? "extension" : "event";
  });
  await retry.waitFor();
  await p.locator('[data-cabinet="mesh"]').waitFor();
  await p.getByRole("button", {name:"Retry 3D"}).tap();
  await live.waitFor({timeout:45000});
  assert.equal(count,3);
  await p.touchscreen.tap(110,165);
  assert.equal(p.url(),base.href);
  console.log("Recover after missing player and WebGL loss ("+loss+") without reloading the page");
  await p.close();
}
try { await firstSwipe(); await lateDownload(); await recovery(); assert.deepEqual(errors,[]); }
finally { await browser.close(); }
