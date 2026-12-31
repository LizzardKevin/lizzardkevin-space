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
async function exercise(touch){
  const page=await browser.newPage({locale:"zh-CN",hasTouch:touch,isMobile:touch,
    viewport:touch?{width:390,height:844}:{width:1440,height:920}});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(m.type()==="error")errors.push(m.text().slice(0,300))});
  await page.addInitScript(()=>{
    if(window===top)return;
    // Measure only contact buffers at the local gain stage. This captures
    // the real player trim independently of system volume and the master bus.
    window.contacts=[];
    const source=AudioBufferSourceNode.prototype,connect=source.connect;
    source.connect=function(...args){
      const buffer=this.buffer,ms=buffer&&Math.round(buffer.duration*1000);
      if(args[0] instanceof GainNode&&(ms===141||ms===245)){
        const data=buffer.getChannelData(0),n=Math.round(buffer.sampleRate*.035);
        let peak=0,sum=0,power=0;
        for(let i=0;i<data.length;i++){
          peak=Math.max(peak,Math.abs(data[i]));
          sum+=data[i]**2-(i>=n?data[i-n]**2:0);
          power=Math.max(power,sum);
        }
        const db=20*Math.log10(args[0].gain.value*Math.max(Math.sqrt(power/n),peak/8));
        window.contacts.push({ms,db});
      }
      return connect.apply(this,args);
    };
    const scenes=window.scenes=[];
    let inspector;
    Object.defineProperty(window,"__THREE_DEVTOOLS__",{
      configurable:true,get:()=>inspector,
      set:events=>{
        inspector=events;
        events.addEventListener("observe",({detail})=>{if(detail.isScene)scenes.push(detail)});
      },
    });
    window.__THREE_DEVTOOLS__=new EventTarget();
  });
  await page.goto(touch?base.href:new URL("#studio",base).href);
  await page.locator(touch?".studio-stage[data-phase=live]":".machine-room[data-stage=active]").waitFor({timeout:45000});
  const frame=page.frames().find(f=>/studio\/(touch|index)\.html/.test(f.url()));
  const wait=t=>page.waitForTimeout(t);
  await frame.evaluate(slots=>{
    const root=scenes.find(s=>s.getObjectByName(slots[0].sleeve));
    const each=slots.map(s=>[root.getObjectByName(s.sleeve),root.getObjectByName(s.node),root.getObjectByName(s.lid)]);
    const door=root.getObjectByName("VP_Door");
    const draw=root.onAfterRender;
    window.historyOfMotion=[];
    // Test both the fixed rack slots and the actual coloured spine after it
    // slides forward. The left edge moves over the neighbouring slot in projection.
    window.target=(i,edge=false)=>{
      const [box,disc]=each[i],point=box.position.clone();
      if(edge==="record")disc.getWorldPosition(point);
      else if(edge==="drive")point.set(.404,.123,-.068);
      else if(edge==="rails")point.set(.361,.108,0);
      else{
        if(edge){point.x-=.0034;point.y-=.012;}
        else point.fromArray(slots[i].sleeveCenter);
        point.z+=.0602;
        box.parent.localToWorld(point);
      }
      point.project(window.eye);
      return [(1+point.x)*innerWidth/2,(1-point.y)*innerHeight/2];
    };
    window.rack=()=>slots.map((s,i)=>{
      const [box,disc,lid]=each[i];
      const normal=disc.position.clone().set(1,0,0).applyQuaternion(disc.quaternion);
      return {
        up:normal.y,axis:normal.x,visible:normal.dot(eye.position)-normal.dot(disc.position),
        lift:box.position.y-s.sleeveCenter[1],discY:disc.position.y-s.center[1],z:disc.position.z-s.center[2],
        spin:disc.rotation.x,yaw:disc.rotation.y,lean:disc.rotation.z,
        y:disc.position.y,lid:lid.rotation.y,door:door.rotation.y};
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
    const [x,y]=await frame.evaluate(([i,edge])=>target(i,edge),[i,edge]);
    return touch?[x,y]:projectLens(x,y,width,height,-.025,false);
  };
  await frame.waitForFunction(()=>window.eye!==undefined);
  const eye=()=>frame.evaluate(()=>window.eye.position.toArray());
  if(!touch){
    await page.mouse.move(125,230);
    await wait(650);
    await page.mouse.down();
    await wait(600);
    const before=await eye();
    await page.mouse.move(1270,814,{steps:14});
    await wait(760);
    const after=await eye();
    assert.ok(Math.hypot(...before.map((x,i)=>x-after[i]))>.28,"Dragging empty space must still turn the camera");
    await page.mouse.up();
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
  }
  const session=touch?await page.context().newCDPSession(page):null;
  const finger=(type,x,y)=>session.send("Input.dispatchTouchEvent",{type,touchPoints:x==null?[]:[{x,y,id:1}]});
  const move=([x,y])=>touch?finger("touchMove",x,y):page.mouse.move(x,y,{steps:9});
  const up=()=>touch?finger("touchEnd"):page.mouse.up();
  async function aimAt(i,where){
    for(const ms of [360,230,120,0]){
      await page.mouse.move(...await point(i,where));
      await wait(ms);
    }
  }
  async function verifyFace(i,face){
    const expected=assembly.vinyl.discs[i].project.sides[face<0?1:0];
    const label=page.locator(touch?".projection-reader":".studio-enlarge");
    await label.filter({hasText:expected.zh}).waitFor({timeout:7500});
    assert.ok(page.url().endsWith("/works/"+expected.projectId),"Open the work on the physical face that was uppermost");
    assert.ok((await state())[i].axis*face>.99,"Keep that same face outward on the spindle");
    if(touch){
      await page.goBack();
      await page.locator(".studio-stage[data-phase=live]").waitFor();
    }else await page.keyboard.press("Escape");
    await wait(1050);
  }
  async function grab(where){
    if(touch)await finger("touchStart",...await point(2,where));
    else{
      // The camera is still following the pointer as it approaches the target.
      if(where)await aimAt(2,where);
      await page.mouse.down();
    }
    await wait(touch?595:340);
  }
  const blank=touch?[125,632]:[342,265];
  await grab();
  await move(blank);
  // The disc reaches the front of the rack before the fingers take over.
  await frame.waitForFunction(()=>{
    const v=rack()[2];
    return v.z>.2 && !v.lift && !v.lid;
  },null,{timeout:4500});
  await wait(440);
  assert.equal((await state())[2].lift,0,"Once the record is in hand, the empty sleeve belongs on the rack");
  const locked=await eye();
  if(!touch){
    await start();
    for(const [x,y] of [[1060,505],[430,377],[753,393]])await page.mouse.move(x,y,{steps:14});
    await wait(860);
    const path=(await stop()).map(s=>s[2]);
    assert.ok(Math.max(...path.map(x=>x.lean))-Math.min(...path.map(x=>x.lean))>.24,"Reversing direction must swing the record");
    assert.ok(Math.abs(path.at(-1).lean)<.06);
  }
  await move(await point(2,"drive"));
  await frame.waitForFunction(()=>rack()[2].door>1.8);
  const [bayX,bayY]=await point(2,"drive");
  await move([bayX+(touch?44:109),bayY]);
  await wait(560);
  assert.ok((await state())[2].door<.02,"Do not attract a record dropped in the blank area beside the drive");
  await move(await point(2));
  await frame.waitForFunction(()=>rack()[2].lid>.1&&rack()[2].door<.02);
  await move(blank);
  await wait(850);
  assert.deepEqual(await eye(),locked,"The camera must remain fixed while the record is held");
  await up();
  await frame.waitForFunction(y=>Math.abs(rack()[2].y-y)<.0001&&Math.abs(rack()[2].lean)>1.56,
    -.022+assembly.vinyl.disc.thickness/2);
  const upper=(await state())[2].up;
  await grab("record");
  // The visible black rails also accept a record from a frontal view.
  await move(await point(2,"rails"));
  await frame.waitForFunction(()=>rack()[2].door>1.8&&rack()[2].y>.08);
  await wait(370);
  assert.ok((await state())[2].visible*upper>0,"Re-gripping a record must not turn it over");
  await up();
  await frame.waitForFunction(y=>Math.abs(rack()[2].y-y)<.0001&&rack()[2].door<.001,assembly.vinyl.spindle.center[1]);
  const levels=await frame.evaluate(()=>window.contacts);
  if(!touch){
    const hover=levels.filter(s=>s.ms===141);
    assert.ok(hover.length&&hover.every(s=>s.db>=-51&&s.db<=-47.5),"Keep sleeve hover quiet on repeated desktop passes");
  }
  const insert=levels.find(s=>s.ms===245);
  assert.ok(insert&&Math.abs(insert.db-(touch?-25:-22))<.5,"Keep the 3 dB insertion trim exclusive to the phone");
  await verifyFace(2,upper);
  await start();
  await grab("drive");
  await move(blank);
  await frame.waitForFunction(()=>rack()[2].z>.2&&rack()[2].door<.05);
  const pull=await stop();
  assert.ok(pull.some(s=>s[2].door>1.8)&&pull.every(s=>!s[2].lid),"Pull from the drive directly to the hand");
  await move(await point(2));
  await frame.waitForFunction(()=>rack()[2].lid>.1);
  await up();
  if(!touch)await page.mouse.move(1250,170);
  await wait(1500);
  const home=await state();
  assert.ok(home.every(v=>Math.abs(v.z)<.0001 && !v.lift && !v.lean && !v.yaw && !v.spin),
    "Restore the base pose only when released over the rack");
  // The last record can land either way up. Check the visible label after
  // settling, not a predetermined result of a timing-sensitive throw.
  if(touch)await finger("touchStart",185,327);
  else{await aimAt(5,false);await page.mouse.down();}
  await wait(1300);
  await move(touch?[354,636]:[665,650]);
  await wait(690);
  await up();
  await frame.waitForFunction(()=>rack()[5].y<.03&&Math.abs(rack()[5].up)>.9999);
  await wait(420);
  const last=(await state())[5].up;
  if(touch)await page.touchscreen.tap(...await point(5,"record"));
  else{await aimAt(5,"record");await page.mouse.click(...await point(5,"record"));}
  await verifyFace(5,last);
  if(touch){
    await finger("touchStart",70,190);
    await wait(740);
    await move([285,193]);
    await up();
    await wait(850);
    await finger("touchStart",181,349);
    await wait(1020);
    await move([24,191]);
    await wait(1450);
    const near=async (x,y)=>{
      const [u,v]=await point(0,"record");
      assert.ok(Math.hypot(u-x,v-y)<9,"Keep the record under the finger after a leftward orbit");
    };
    await near(24,191);
    await up();
    await wait(1560);
    const [x,y]=await point(0,"record");
    assert.ok(x>5&&x<385&&y>5&&y<770,"The fallen record must remain within reach");
    await finger("touchStart",x,y);
    await wait(800);
    await move([50,200]);
    await wait(1600);
    await near(50,200);
    await move(await point(0));
    await wait(550);
    await up();
    await wait(1100);
    assert.ok(Math.abs((await state())[0].z)<.0001,"The original sleeve receives the record at an oblique view");
    assert.deepEqual(errors,[]);
    await page.close();
    return;
  }
  const titles=page.locator(".studio-enlarge");
  const directory=page.locator(".work-directory [aria-haspopup=dialog]");
  const rows=page.locator(".work-list__row");
  await directory.click();
  await rows.nth(1).hover();
  await wait(450);
  assert.ok((await state())[0].lift>.019);
  await rows.nth(1).click();
  await titles.filter({hasText:"Storyline Studio"}).waitFor();
  await frame.waitForFunction(()=>Math.abs(rack()[0].yaw)>3&&rack()[0].door<.001,null,{timeout:7500});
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
  await page.close();
}
try{
  await exercise(false);
  await exercise(true);
  console.log("Desktop and touch pickup, drop, recovery, drive and sleeve handoffs, camera aim, two-way sweep and A/B playback passed.");
}finally{
  await browser.close();
}
