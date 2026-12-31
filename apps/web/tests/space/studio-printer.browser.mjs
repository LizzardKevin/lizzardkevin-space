// Drive the shipped, sandboxed player through its real printer and rendered controls.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { projectLens } from "../../studio/Web/lens.mjs";
import assembly from "../../studio/assembly.json" with { type: "json" };

const base = new URL(process.argv[2]);
assert.ok(["localhost","127.0.0.1"].includes(base.hostname));
const { chromium, devices } = createRequire(import.meta.url)(resolve(process.env.SPACE_PLAYWRIGHT_MODULE));
const browser = await chromium.launch({ headless:true, executablePath:process.env.SPACE_CHROMIUM_EXECUTABLE,
  args:["--enable-gpu","--ignore-gpu-blocklist","--mute-audio"] });

async function exercise(touch) {
  const page = await browser.newPage({
    ...(touch && devices["iPhone 13"]), locale:touch ? "en-US" : "zh-CN",
    viewport:touch ? { width:390, height:844 } : { width:1920, height:954 },
    deviceScaleFactor:1, colorScheme:touch ? "dark" : "light"
  });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type()==="error") errors.push(m.text().slice(0,200)); });
  await page.addInitScript(() => {
    if (window === top) return;
    let inspector;
    Object.defineProperty(window, "__THREE_DEVTOOLS__", {
      configurable:true, get:() => inspector,
      set:events => {
        inspector = events;
        events.addEventListener("observe", ({detail: scene}) => {
          if (!scene.isScene) return;
          const after = scene.onAfterRender;
          scene.onAfterRender = function(...args) {
            after.apply(this,args);
            if (args[2].isPerspectiveCamera && scene.getObjectByName("T_IDSticker")) {
              window.printer = {scene, camera:args[2]};
            }
          };
        });
      }
    });
    window.__THREE_DEVTOOLS__ = new EventTarget();
  });
  await page.goto(new URL("#studio", base).href);
  await page.locator(touch ? ".studio-stage[data-phase=live]" : ".machine-room[data-stage=active]").waitFor({timeout:45000});
  const frame = page.frames().find(f => /studio\/(touch|index)\.html/.test(f.url()));
  await frame.waitForFunction(() => !!window.printer);
  await page.waitForTimeout(600);
  const bounds = await (await frame.frameElement()).boundingBox();
  async function project(target) {
    const [x,y,w,h] = await frame.evaluate(pt => {
      const {camera,scene} = window.printer;
      const point = camera.position.clone();
      if (typeof pt === "string") scene.getObjectByName(pt).getWorldPosition(point);
      else point.fromArray(pt);
      point.project(camera);
      return [(1+point.x)*innerWidth/2,(1-point.y)*innerHeight/2,innerWidth,innerHeight];
    }, target);
    const [u,v] = projectLens(x,y,w,h,-.025,false);
    return [bounds.x+u,bounds.y+v];
  }
  async function hit(target) {
    if (touch) return page.touchscreen.tap(...await project(target));
    for (const delay of [320,180,80]) {
      await page.mouse.move(...await project(target));
      await page.waitForTimeout(delay);
    }
    await page.mouse.click(...await project(target), {delay:65});
  }
  const instructions = frame.locator("aside[role=note]");
  await hit("T_IDSticker");
  await instructions.waitFor();
  assert.match(await instructions.innerText(), touch ? /text box.*Done.*unique ID/is : /输入框.*回车键.*数字标签/s);
  await hit([.354,.348,-.004]);
  await instructions.waitFor({state:"hidden"});
  await frame.locator("input[type=text]").fill("SPACE 06");
  await page.keyboard.press("Enter");
  // Hit Print before the 1.2 s particle animation has finished.
  await page.waitForTimeout(340);
  assert.equal(await frame.locator("#artbar").count(), 0);
  const paper = "T_Print_0";
  await hit(assembly.controls.controls.T_Confirm.clickGLB);
  await frame.waitForFunction(id => !!window.printer.scene.getObjectByName(id), paper, {timeout:5000});
  await page.waitForTimeout(2650);
  const [x,y] = await project(paper);
  assert.ok(x > bounds.x && x < bounds.x + bounds.width && y > bounds.y && y < bounds.y + bounds.height,
    "The newly printed card should land inside the visible area");
  if (process.env.SPACE_SHOTS) await page.screenshot({
    path:resolve(process.env.SPACE_SHOTS, "printed-" + (touch ? "phone" : "desk") + ".jpg"), quality:92
  });
  await hit(paper);
  await frame.locator("#copyimage").waitFor();
  assert.ok(await frame.locator("#savecode").isVisible());
  assert.deepEqual(errors, []);
  await page.close();
}
try {
  await exercise(false);
  await exercise(true);
  console.log("STUDIO printer: bilingual sticker, text input, orange key, landing and opening on both devices passed");
} finally { await browser.close(); }
