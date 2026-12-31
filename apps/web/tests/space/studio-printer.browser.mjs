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
  async function exposure(zone) {
    const png = await page.screenshot({clip:zone});
    return page.evaluate(async data => {
      const image = new Image();
      image.src = "data:image/png;base64," + data;
      await image.decode();
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      ctx.drawImage(image, 0, 0);
      const pixels = ctx.getImageData(0,0,image.width,image.height).data;
      const luminance = [];
      const linear = byte => byte < 11 ? byte/3294.6 : ((byte/255+.055)/1.055)**2.4;
      for (let j=0;j<pixels.length;j+=4) {
        luminance.push(.2126*linear(pixels[j])+.7152*linear(pixels[j+1])+.0722*linear(pixels[j+2]));
      }
      luminance.sort((a,b)=>a-b);
      const high = luminance[Math.floor(luminance.length*.98)];
      return {high, contrast:(.05+high)/(.05+luminance[Math.floor(luminance.length*.03)])};
    }, png.toString("base64"));
  }
  if (touch) {
    // A printed card and the acrylic share an emissive texture, but only
    // the card changes its lighting and draw order when picked up.
    const center = await frame.evaluate(name => {
      const print = window.printer.scene.getObjectByName(name);
      print.geometry.computeBoundingBox();
      return print.localToWorld(print.geometry.boundingBox.getCenter(print.position.clone())).toArray();
    }, assembly.standee.print);
    const [x,y] = await project(center);
    const {high} = await exposure({x:Math.round(x)-6, y:Math.round(y)-9, width:12, height:15});
    assert(high > .32, "The standee's printed face has lost its lighting.");
  }
  const evidence = await frame.evaluate(() => {
    const {scene} = window.printer;
    const mark = scene.getObjectByName("T_IDSticker");
    mark.geometry.computeBoundingBox();
    const size = mark.geometry.boundingBox.getSize(mark.position.clone());
    return [size.x,size.y,mark.rotation.z,mark.material.map.image.getContext("2d").font];
  });
  assert.ok(Math.abs(evidence[0]-evidence[1]) < .0001 && evidence[0] < .023, "Keep the upper-left badge small and square");
  assert.ok(Math.abs(evidence[2]) > .08 && Math.abs(evidence[2]) < .5, "Keep the slight hand-applied angle");
  assert.match(evidence[3], /SPACE Ink/);
  const instructions = frame.locator("#printer-memory");
  const visibleInk = async (id, hex) => frame.waitForFunction(([id,hex]) => {
    const letters = window.printer.scene.getObjectByName(id);
    return letters?.visible && letters.material.color.getHexString()===hex;
  }, [id,hex], { timeout:5000 });
  const pose = id => frame.evaluate(name => {
    const {scene,camera} = window.printer;
    const lettering = scene.getObjectByName(name);
    const normal = lettering.getWorldDirection(camera.position.clone());
    const v = lettering.getWorldPosition(camera.position.clone()).project(camera);
    return { x:v.x, y:v.y, face:Math.abs(normal.x)>.9999 ? "side" : Math.abs(normal.z)>.9999 ? "front" : "tilted" };
  }, id);
  const label = "T_IDMemory";
  assert.equal(await frame.locator("aside[role=note]").count(), 0);
  await hit("T_IDSticker");
  await visibleInk(label,touch?"f9f9f6":"191918");
  assert.match(await instructions.textContent(), touch ? /Done.*orange/is : /输入.*回车.*橙键/s);
  assert.ok((await instructions.textContent()).length < (touch ? 65 : 26), "Keep the two-line prompt brief");
  assert.ok(await instructions.evaluate(node=>node.offsetWidth===1), "The accessible copy should not be a visible panel");
  if (touch) {
    const cdp = await page.context().newCDPSession(page);
    const gestures = [
      ["T_IDSticker",label],["K_Tape","K_MusicMemory"],
      ["Knight_Print","Knight_Memory"],["Subway_Entrance","Columbia_Memory"]
    ];
    for (const [target, name] of gestures) {
      if (name !== label) await hit(target);
      await visibleInk(name,"f9f9f6");
      const before = await pose(name);
      assert.equal(before.face,"front", name+" starts on the front after centring");
      await page.emulateMedia({ colorScheme:"light" });
      await visibleInk(name,"191918");
      await page.emulateMedia({ colorScheme:"dark" });
      await visibleInk(name,"f9f9f6");
      const [x,y] = await project([.144,.291,-.004]);
      for (let i=0;i<=10;i++) {
        await cdp.send("Input.dispatchTouchEvent",{type:i?"touchMove":"touchStart",touchPoints:[{x:x-i*8,y}]});
        if (!i) await visibleInk(name,"f9f9f6");
      }
      await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
      await page.waitForTimeout(680);
      await visibleInk(name,"f9f9f6");
      assert.equal((await pose(name)).face,"side",name+" must follow the cabinet after a turn");
      await page.touchscreen.tap(15,220);
      await frame.waitForFunction(id=>!window.printer.scene.getObjectByName(id)?.visible,name,{timeout:3000});
      // The first blank tap dismisses the caption. A separate tap resets the orbit.
      await page.touchscreen.tap(15,220);
      await page.waitForTimeout(750);
    }
    await cdp.detach();
    await hit("T_IDSticker");
    await visibleInk(label,"f9f9f6");
  } else {
    const before = await pose(label);
    await page.mouse.move(225,860);
    await page.waitForTimeout(780);
    const after = await pose(label);
    assert.ok(Math.abs(after.y-before.y)>.05 && after.face==="front", "View movement must carry the ink with the front panel");
  }
  await hit([.354,.348,-.004]);
  await frame.waitForFunction(() => !window.printer.scene.getObjectByName("T_IDMemory").visible);
  assert.ok(await frame.evaluate(()=>!!window.printer.scene.getObjectByName("T_IDMemory_Dust")));
  await frame.locator("input[type=text]").fill(touch ? "许澄" : "SPACE 06");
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
  if (touch) {
    // Sample the rendered card, not its source canvas. The mobile material
    // used to add uniform white light even to the dark parts of the print.
    const zone = { x:174, y:410, width:42, height:24 };
    for (let i=0; i<4; i++) {
      await page.waitForTimeout(280);
      const {contrast} = await exposure(zone);
      assert(contrast > 3, "Keep the lifted name visible across bright bands, contrast was " + contrast);
    }
  }
  assert.deepEqual(errors, []);
  await page.close();
}
try {
  await exercise(false);
  await exercise(true);
  console.log("STUDIO printer: bilingual sticker, text input, orange key, landing and opening on both devices passed");
} finally { await browser.close(); }
