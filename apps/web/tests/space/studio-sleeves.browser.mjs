// Inspect the actual rendered nodes without adding a review API to the player.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { projectLens } from "../../studio/Web/lens.mjs";
import assembly from "../../studio/assembly.json" with { type: "json" };

const base=new URL(process.argv[2]);
assert.ok(["localhost","127.0.0.1"].includes(base.hostname));
const {chromium}=createRequire(import.meta.url)(resolve(process.env.SPACE_PLAYWRIGHT_MODULE));
const browser=await chromium.launch({headless:true,executablePath:process.env.SPACE_CHROMIUM_EXECUTABLE,
  args:["--enable-gpu","--ignore-gpu-blocklist","--mute-audio"]});
try{
  const page=await browser.newPage({locale:"zh-CN",viewport:{width:1440,height:920}});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(m.type()==="error")errors.push(m.text().slice(0,300))});
  await page.addInitScript(()=>{
    if(window===top)return;
    const scenes=window.scenes=[];
    let inspector;
    Object.defineProperty(window,"__THREE_DEVTOOLS__",{
      configurable:true,get:()=>inspector,
      set:events=>{
        inspector=events;
        events.addEventListener("observe",({detail})=>{if(detail.isScene)scenes.push(detail)});
      },
    });
  });
  await page.goto(new URL("#studio",base).href);
  await page.locator(".machine-room[data-stage=active]").waitFor({timeout:45000});
  const frame=page.frames().find(f=>f.url().endsWith("studio/index.html"));
  const wait=t=>page.waitForTimeout(t);
  await frame.evaluate(slots=>{
    const root=scenes.find(s=>s.getObjectByName(slots[0].sleeve));
    const each=slots.map(s=>[root.getObjectByName(s.sleeve),root.getObjectByName(s.node)]);
    const draw=root.onAfterRender;
    window.historyOfMotion=[];
    // Test both the fixed rack slots and the actual coloured spine after it
    // slides forward. The left edge moves over the neighbouring slot in projection.
    window.spine=(i,edge=false)=>{
      const box=each[i][0],point=box.position.clone();
      if(edge){point.x-=.0034;point.y-=.012;}
      else point.fromArray(slots[i].sleeveCenter);
      point.z+=.0602;
      box.parent.localToWorld(point);
      point.project(window.eye);
      return [(1+point.x)*innerWidth/2,(1-point.y)*innerHeight/2];
    };
    window.rack=()=>slots.map((s,i)=>{
      const [box,disc]=each[i];
      return {
        lift:box.position.y-s.sleeveCenter[1],discY:disc.position.y-s.center[1],z:disc.position.z-s.center[2],
        spin:disc.rotation.x,yaw:disc.rotation.y,lean:disc.rotation.z};
    });
    root.onAfterRender=function(...args){
      draw.apply(this,args);
      if(!args[2].isPerspectiveCamera)return;
      window.eye=args[2];
      if(window.tracking)historyOfMotion.push(rack());
    };
  },assembly.vinyl.discs);
  const state=()=>frame.evaluate(()=>rack());
  const start=()=>frame.evaluate(()=>{historyOfMotion.length=0;window.tracking=true;});
  const stop=()=>frame.evaluate(()=>{window.tracking=false;return historyOfMotion;});
  const point=async (i,edge=false)=>{
    const {width,height}=page.viewportSize();
    const [x,y]=await frame.evaluate(([i,edge])=>spine(i,edge),[i,edge]);
    return projectLens(x,y,width,height,-.025,false);
  };
  await page.mouse.move(1270,814);
  await frame.waitForFunction(()=>window.eye!==undefined);
  await wait(760);
  // A fast entrance changes the orbit. Let the slot under the pointer change
  // with it instead of pinning the sleeve seen on the very first frame.
  const from=await point(3);
  await page.mouse.move(...from);
  await wait(710);
  const to=await point(3);
  assert.ok(to[1]-from[1]>50,"Crossing onto the rack must not stop a camera turn");

  await start();
  await page.mouse.move(...await point(5));
  await wait(700);
  const entry=await stop();
  const end=entry.at(-1)[5];
  assert.ok(end.lift>.016,"The case under the settled pointer must lift");
  assert.ok(Math.max(...entry.map(s=>s[5].lift))>end.lift*1.1,"The first lift must rebound");
  const [x,y]=await point(5);
  await page.mouse.move(x,y-25,{steps:4});
  await wait(480);
  assert.ok((await point(5))[1]>y+3,"The lens must still follow movement within one sleeve");
  assert.ok((await state())[5].lift>.016);

  await start();
  for(const i of [4,3,2,1,0,1,2,3,4,5,4,3,2]){
    await page.mouse.move(...await point(i));
    await wait(65);
  }
  await wait(660);
  const sweep=await stop();
  assert.ok(sweep.every(s=>s.every(v=>v.lift>=-.00001 && v.lift<.033)),"Do not cross the shelf or the load path");
  assert.ok([...entry,...sweep].every(s=>s.every(v=>Math.abs(v.discY-v.lift)<.00001)),
    "Do not lift the cover away from the record");
  assert.ok(sweep.at(-1).every((_,i)=>sweep.some(s=>s[i].lift>.002)),"Every slot should respond to a fast sweep");
  assert.deepEqual(sweep.at(-1).map(v=>v.lift>.001),[false,false,true,false,false,false]);
  await page.mouse.move(...await point(2,true));
  await wait(220);
  assert.ok((await state())[2].lift>.016,"The visible spine must win over the slot behind its edge");
  await page.mouse.down();
  await wait(340);
  await page.mouse.move(620,320,{steps:12});
  // The disc reaches the front of the rack before the fingers take over.
  await frame.waitForFunction(()=>{
    const v=rack()[2];
    return v.z>.2 && Math.abs(v.yaw)>.05;
  },null,{timeout:4500});
  await wait(160);
  assert.equal((await state())[2].lift,0,"Once the record is in hand, the empty sleeve belongs on the rack");
  await start();
  for(const [x,y] of [[1060,505],[430,377],[753,393]])await page.mouse.move(x,y,{steps:14});
  await wait(860);
  const path=(await stop()).map(s=>s[2]);
  assert.ok(Math.max(...path.map(x=>x.lean))-Math.min(...path.map(x=>x.lean))>.24,"Reversing direction must swing the record");
  assert.ok(Math.abs(path.at(-1).lean)<.06);
  await page.mouse.up();
  await wait(1750);
  const home=await state();
  assert.ok(home.every(v=>Math.abs(v.z)<.0001 && !v.lift && !v.lean && !v.yaw && !v.spin),
    "Restore the base pose before returning to the sleeve");
  const titles=page.locator(".studio-enlarge");
  const directory=page.locator(".work-directory [aria-haspopup=dialog]");
  const rows=page.locator(".work-list__row");
  await directory.click();
  await rows.nth(1).hover();
  await wait(450);
  assert.ok((await state())[0].lift>.019);
  await rows.nth(1).click();
  await titles.filter({hasText:"Storyline Studio"}).waitFor();
  await wait(2850);
  const sideB=(await state())[0];
  assert.ok(Math.abs(Math.abs(sideB.yaw)-Math.PI)<.001 && !sideB.lift);
  await directory.click();
  await rows.nth(0).hover();
  await wait(440);
  const empty=(await state())[0];
  assert.ok(empty.lift>.019 && Math.abs(empty.z-sideB.z)<.0001,"An empty sleeve cannot pull the loaded record out of the player");
  await rows.nth(0).click();
  await titles.filter({hasText:"Tree Habitat"}).waitFor();
  await wait(2030);
  const sideA=(await state())[0];
  assert.ok(!sideA.lift && Math.abs(sideA.yaw)<.0001);
  assert.deepEqual(errors,[]);
  console.log("Moving aim, visible spine, two-way sweep, throw, return, directory selection and A/B playback passed.");
}finally{
  await browser.close();
}
