// Exercise the shipped scene through real mouse and touch input. Observe
// world transforms through Three's inspector event, never a game command.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { projectLens } from "../../studio/Web/lens.mjs";

const base = new URL(process.argv[2]);
assert.ok(["127.0.0.1", "localhost"].includes(base.hostname));
const { chromium } = createRequire(import.meta.url)(resolve(process.env.SPACE_PLAYWRIGHT_MODULE));
const browser = await chromium.launch({
  headless: true, executablePath: process.env.SPACE_CHROMIUM_EXECUTABLE,
  args: ["--enable-gpu", "--ignore-gpu-blocklist", "--mute-audio"],
});

async function visit(touch) {
  const viewport = touch ? { width: 390, height: 844 } : { width: 1440, height: 920 };
  const page = await browser.newPage({
    viewport, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 3 : 1, locale: "zh-CN",
  });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text().slice(0, 160)); });
  const client = touch && await page.context().newCDPSession(page);
  const wait = ms => page.waitForTimeout(ms);
  const mouse = page.mouse;
  const finger = (type, pos) => client.send("Input.dispatchTouchEvent", {
    type, touchPoints: pos ? [{ x: pos[0], y: pos[1], id: 1 }] : [],
  });
  const down = async pos => {
    if (touch) await finger("touchStart", pos);
    else { await mouse.move(...pos); await mouse.down(); }
    await wait(880);
  };
  const drag = async (from, to) => {
    for (let i = 1; i <= 20; i++) {
      const pos = from.map((v, j) => v + (to[j] - v) * i / 20);
      if (touch) await finger("touchMove", pos);
      else await mouse.move(...pos);
      await wait(16);
    }
    await wait(430);
  };
  const up = async () => {
    if (touch) await finger("touchEnd");
    else await mouse.up();
    await wait(1450);
  };
  await page.addInitScript(() => {
    if (window === top) return;
    let inspector;
    Object.defineProperty(window,"__THREE_DEVTOOLS__",{
      configurable:true,
      get:()=>inspector,
      set:events=>{ inspector=events; events.addEventListener("observe",observe); },
    });
    window.__THREE_DEVTOOLS__ = new EventTarget();
    function observe({detail}) {
      if (!detail.isScene) return;
      const previous = detail.onAfterRender;
      detail.onAfterRender = function (...args) {
        previous.apply(this, args);
        if (args[2].isPerspectiveCamera && this.getObjectByName("Carry_SD1")) {
          window.desk = this;
          window.eye = args[2];
        }
      };
    }
  });
  const sd = "Carry_SD1", book = "Archive_book", usb = "Carry_USB1";
  let frame;
  async function open() {
    if(frame) await page.goto("about:blank");
    await page.goto(touch ? base.href : new URL("#studio", base).href);
    await page.locator(touch ? ".studio-stage[data-phase=live]" : ".machine-room[data-stage=active]").waitFor({timeout:45000});
    frame = page.frames().find(f => /studio\/(touch|index)\.html/.test(f.url()));
    await frame.waitForFunction(() => !!window.eye);
    await wait(490);
  }
  async function point(name, offset=[0,0,0]) {
    const xy = await frame.evaluate(([name, offset]) => {
      const o = desk.getObjectByName(name);
      const v = o.localToWorld(o.position.clone().fromArray(offset)).project(eye);
      return [(1+v.x)*innerWidth/2, (1-v.y)*innerHeight/2];
    }, [name, offset]);
    return touch ? xy : projectLens(...xy, viewport.width, viewport.height, -.025, false);
  }
  async function aim(name, offset) {
    if (!touch) for (const delay of [440,200,110]) {
      await mouse.move(...await point(name,offset));
      await wait(delay);
    }
    return point(name,offset);
  }
  const stack = () => frame.evaluate(() => {
    const item = desk.getObjectByName("Carry_SD1"), cover = desk.getObjectByName("Archive_book");
    const p = item.getWorldPosition(item.position.clone());
    return { card:p.y, book:cover.getWorldPosition(p.clone()).y, above:cover.worldToLocal(p).y };
  });
  const shot = async label => {
    if (process.env.SPACE_SHOTS) await page.screenshot({
      path:resolve(process.env.SPACE_SHOTS,(touch?"touch-":"mouse-")+label+".jpg"), quality:92, scale:"css",
    });
  };
  async function place() {
    await open();
    const from = await aim(sd);
    await down(from);
    const mid = touch ? [222,449] : [1007,572];
    await drag(from,mid);
    await drag(mid,touch?[303,592]:[1085,741]);
    await up();
    const held = await stack();
    await shot("placed");
    assert(held.above>.015 && held.above<.023,"The SD card must be on top of the visible book: "+JSON.stringify(held));
  }
  await place();
  const corner = await aim(book,[.021,.015,-.043]);
  await down(corner);
  const lift = await stack();
  assert(lift.book>-.012 && lift.above>.015,"Lifting the book must lift its load");
  await shot("raised");
  await drag(corner,touch?[186,626]:[911,654]);
  const dropped = await stack();
  assert(dropped.card<0 && dropped.card<lift.card-.015,"Removing a support lets the card fall");
  await up();
  await shot("separated");
  await place();
  const onCard = await aim(sd);
  if (touch) await page.touchscreen.tap(...onCard);
  else await mouse.click(...onCard);
  await page.waitForURL("**/works/photo_nyc_storybook");
  if (!touch) {
    await open();
    const start = await aim(usb);
    await down(start);
    await drag(start,[1200,335]);
    await up();
    const goal=await point(usb);
    const before=await frame.evaluate(()=>eye.position.toArray());
    await drag([1200,335],goal);
    const after=await frame.evaluate(()=>eye.position.toArray());
    const end=await point(usb);
    assert(Math.hypot(...before.map((v,i)=>v-after[i]))>.1,"Orbit should continue over a loose USB drive");
    assert(Math.hypot(...end.map((v,i)=>v-goal[i]))<13,"The USB drive moved away from the target");
    await mouse.click(...goal);
    await page.waitForURL("**/works/game_shenzhen_waters");
  }
  assert.deepEqual(errors, []);
  await page.close();
}
try {
  await visit(true);
  await visit(false);
  console.log("Both devices preserve SD/book contact, topmost selection and release. Desktop orbit keeps the USB reachable.");
} finally {
  await browser.close();
}
