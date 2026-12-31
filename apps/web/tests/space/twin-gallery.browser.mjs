// Check both engines, including the transition from a wide film to two portrait studies.
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {resolve} from "node:path";

const base=new URL(process.argv[2]);
assert.ok(["localhost","127.0.0.1"].includes(base.hostname));
const kit=process.env.SPACE_ENGINE==="webkit";
const playwright=createRequire(import.meta.url)(resolve(process.env.SPACE_PLAYWRIGHT_MODULE));
const browser=await (kit?playwright.webkit:playwright.chromium).launch({
  headless:true,
  ...(!kit && {executablePath:process.env.SPACE_CHROMIUM_EXECUTABLE,args:["--enable-gpu","--mute-audio","--ignore-gpu-blocklist"]}),
});
const requests=[],issues=[];
const preview="video[data-projection=game_twin_gallery]";
async function visit(touch) {
  const page=await browser.newPage({
    ...(touch && playwright.devices["iPhone 13"]),locale:"zh-CN",deviceScaleFactor:1,
    viewport:touch?{width:390,height:844}:{width:1600,height:950},
  });
  page.setDefaultTimeout(45000);
  page.on("pageerror",e=>issues.push(e.message));
  page.on("console",m=>{if(m.type()==="error")issues.push(m.text().slice(0,220))});
  const sideA=[];
  page.on("request",r=>{
    if(r.url().endsWith(".mp4"))requests.push(r.url());
    if(r.url().includes("/exhibits/arch_sky_village/"))sideA.push(r.url());
  });
  const shot=async name=>{
    if(process.env.SPACE_SHOTS)await page.screenshot({
      path:resolve(process.env.SPACE_SHOTS,"06B-"+(kit?"wk-":"chrome-")+(touch?"phone-":"desk-")+name+".jpg"),quality:92,
    });
  };
  await page.goto(new URL(touch?"works/game_twin_gallery/":"#studio",base).href);
  await page.locator(touch?".studio-stage[data-phase=live]":".machine-room[data-stage=active]").waitFor();
  if(!touch){
    await page.locator(".work-directory [aria-haspopup=dialog]").click();
    const name=page.locator(".work-list__row").filter({hasText:"双生画廊"});
    await name.hover();
    await page.waitForTimeout(380);
    assert.equal(requests.length,0,"Hover must not start a movie");
    await name.click();
    await page.getByText("双生画廊",{exact:true}).first().waitFor();
  }
  const silent=page.locator(preview);
  const waitForFrame=async()=>page.waitForFunction(selector=>{
    const decoder=document.querySelector(selector);
    return decoder?.currentTime>0.45 && !decoder.paused;
  },preview);
  await waitForFrame();
  assert.ok(requests.every(url=>url.endsWith("changeover.mp4")),"Only the small projection can autoplay");
  if(touch)assert.deepEqual(sideA,[],"Opening 06B directly must not preload Sky Village while mounting the disc");
  assert.equal(await silent.evaluate(v=>v.muted),true);
  await silent.evaluate(v=>{v.currentTime=7.3});
  await page.waitForTimeout(650);
  await shot("changeover");
  await page.locator(".screening-trigger").click();
  const player=page.locator(".screening video");
  await page.waitForFunction(()=>document.querySelector(".screening video")?.currentTime>0.2);
  await page.waitForFunction(s=>document.querySelector(s)?.paused,preview);
  const frozen=await silent.evaluate(v=>v.currentTime);
  assert.equal(await player.evaluate(v=>v.currentSrc.split("/").pop()),"black-market.mp4");
  assert.equal(await player.evaluate(v=>v.playbackRate),1,"The speedup is already baked into the supplied clip");
  const tabs=page.locator(".screening nav button");
  assert.equal(await tabs.count(),3);
  for(const [i,slug] of ["black-market","plotter","row-six"].entries()) {
    if(i)await tabs.nth(i).click();
    await page.waitForFunction(src=>{
      const v=document.querySelector(".screening video");
      return v.currentSrc.endsWith(src+".mp4") && v.readyState>=2 && v.currentTime>.17;
    },slug);
    if(!i){
      await player.evaluate(v=>{v.currentTime=17});
      await page.locator(".screening header span").filter({hasText:"看台"}).waitFor();
      await shot("player");
    }
  }
  assert.ok(Math.abs(await silent.evaluate(v=>v.currentTime)-frozen)<.1);
  if(touch)await page.locator(".screening header button").tap();
  else await page.keyboard.press("Escape");
  await page.locator("dialog.screening").waitFor({state:"detached"});
  await waitForFrame();
  await silent.evaluate(v=>{v.currentTime=23.9});
  await page.waitForTimeout(950);
  await shot("auction");
  await silent.evaluate(v=>{v.currentTime=v.duration-.2});
  await silent.waitFor({state:"detached"});
  await page.waitForTimeout(1240);
  await shot("characters");
  if(touch){
    await page.getByRole("button",{name:"切换到英文"}).tap();
    await page.setViewportSize({width:320,height:640});
    await page.locator(".projection-title").filter({hasText:"Twin Gallery"}).waitFor();
    await page.locator(".screening-trigger span").filter({hasText:"Watch"}).waitFor();
    const compact=await page.locator(".projection-copy").evaluate(el=>el.scrollWidth<=el.clientWidth+1);
    assert.ok(compact,"The title and player must fit a 320px reading area");
    await page.getByRole("button",{name:"Switch to Chinese"}).tap();
    await page.setViewportSize({width:390,height:844});
    const photos=page.locator(".projection-frame img").first();
    await photos.waitFor();
    assert.equal(await page.locator(".projection-steps i").count(),2);
    await page.locator(".projection-frame button").last().tap();
    await page.locator(".projection-steps i:last-child[data-active=true]").waitFor();
    await page.locator(".screening-trigger").tap();
    await page.locator("dialog.screening[open]").waitFor();
    await tabs.last().tap();
    await page.goBack();
    await page.locator("dialog.screening").waitFor({state:"detached"});
    assert.ok(new URL(page.url()).pathname.replace(/\/$/, "").endsWith("/works/game_twin_gallery"),"Back should leave the film, not the work");
    assert.equal(await page.locator(".projection-steps i:last-child[data-active=true]").count(),1);
    const noInkFrame=async()=>assert.equal(await page.locator(".projection-copy").evaluate(el=>getComputedStyle(el).outlineStyle),"none");
    await noInkFrame();
    await page.goForward();
    await page.locator("dialog.screening[open]").waitFor();
    assert.equal(await tabs.last().getAttribute("aria-current"),"true");
    await page.locator(".screening header button").tap();
    await page.locator("dialog.screening").waitFor({state:"detached"});
    await noInkFrame();
    await page.locator(".projection-flip").tap();
    await page.waitForURL("**/works/arch_sky_village");
    await page.locator(".projection-format").filter({hasText:"LP 06A"}).waitFor();
    await page.locator(".projection-flip").tap();
    await page.waitForURL("**/works/game_twin_gallery");
    await page.locator(".projection-format").filter({hasText:"LP 06B"}).waitFor();
    await page.locator('.md-key[aria-current="true"]').tap();
    const sky=page.locator('[data-project="arch_sky_village"]');
    await page.keyboard.press("Tab");
    await sky.focus();
    await sky.tap();
    await page.locator('[data-project="arch_sky_village"][aria-pressed=true]').waitFor();
    await sky.tap();
    await page.waitForURL("**/works/arch_sky_village");
  }else{
    await page.locator(".work-directory [aria-haspopup=dialog]").click();
    await page.locator(".work-list__row").filter({hasText:"Sky Village"}).click();
    await page.locator(".studio-enlarge").filter({hasText:"Sky Village"}).waitFor();
  }
  assert.equal(await silent.count(),0);
  assert.equal(await page.locator("dialog.screening").count(),0);
  assert.deepEqual(issues.slice(0,2),[]);
  await page.close();
}
try{
  await visit(false);
  requests.length=0;
  await visit(true);
  console.log(kit?"WebKit":"Chromium","06B: full-screen clips, preview pause and release, mobile and desktop, 06A intact");
}finally{await browser.close()}
