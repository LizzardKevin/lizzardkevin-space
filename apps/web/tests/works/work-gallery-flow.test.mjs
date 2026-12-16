import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import {
  WORK_GALLERY_FLOW_SPEED_PX_S,
  galleryOverflowEdges,
  resolveGalleryCopyCount,
  wrapGalleryScrollLeft,
} from "../../src/pages/works/workGalleryFlow.ts";
import * as flow from "../../src/pages/works/workGalleryFlow.ts";

test("edge fades reflect reachable content at each end and in a looping gallery", () => {
  assert.deepEqual(galleryOverflowEdges(0, 800, 800, false), { left: false, right: false });
  assert.deepEqual(galleryOverflowEdges(0, 2400, 800, false), { left: false, right: true });
  assert.deepEqual(galleryOverflowEdges(800, 2400, 800, false), { left: true, right: true });
  assert.deepEqual(galleryOverflowEdges(1600, 2400, 800, false), { left: true, right: false });
  assert.deepEqual(galleryOverflowEdges(0, 2400, 800, true), { left: true, right: true });
});

test("release velocity converges continuously in either direction with frame-independent travel", () => {
  assert.equal(typeof flow.advanceGalleryMotion, "function");
  for (const initial of [-1200, 0, 1600]) {
    let velocity = initial, position = 0;
    for (let i = 0; i < 120; i++) {
      const next = flow.advanceGalleryMotion(velocity, 1 / 60, 32);
      assert.ok(next.velocity >= Math.min(velocity, 32) && next.velocity <= Math.max(velocity, 32));
      velocity = next.velocity; position += next.distance;
    }
    const whole = flow.advanceGalleryMotion(initial, 2, 32);
    assert.ok(Math.abs(position - whole.distance) < 1e-8);
    assert.ok(Math.abs(velocity - whole.velocity) < 1e-8);
    assert.ok(Math.abs(flow.advanceGalleryMotion(initial, 12, 32).velocity - 32) < .001);
  }
});

test("wrapGalleryScrollLeft wraps both directions into [0, period)", () => {
  const period = 1000;
  assert.equal(wrapGalleryScrollLeft(0, period), 0);
  assert.equal(wrapGalleryScrollLeft(320, period), 320);
  assert.equal(wrapGalleryScrollLeft(1000, period), 0, "exact period wraps to origin");
  assert.equal(wrapGalleryScrollLeft(1030, period), 30, "forward overflow wraps by one period");
  assert.equal(wrapGalleryScrollLeft(-30, period), 970, "backward overflow wraps to the tail");
  assert.equal(wrapGalleryScrollLeft(2530, period), 530, "multi-period overflow wraps by modulo");
  assert.equal(wrapGalleryScrollLeft(-2530, period), 470, "negative multi-period wraps by modulo");
});

test("wrapGalleryScrollLeft passes values through when the period is unknown", () => {
  assert.equal(wrapGalleryScrollLeft(500, 0), 500);
  assert.equal(wrapGalleryScrollLeft(-5, 0), -5);
  assert.equal(wrapGalleryScrollLeft(500, -1), 500);
});

test("resolveGalleryCopyCount keeps the wrap landing spot scrollable", () => {
  // 不变量:maxScroll = copies * setWidth - clientWidth >= setWidth
  assert.equal(resolveGalleryCopyCount(1000, 0), 2, "unmeasured period falls back to two copies");
  assert.equal(resolveGalleryCopyCount(1200, 15000), 2, "a long set needs only two copies");
  assert.equal(resolveGalleryCopyCount(1000, 1000), 2, "set exactly one viewport wide still fits");
  assert.equal(resolveGalleryCopyCount(1010, 1000), 3, "just over one viewport wide needs a third copy");
  assert.equal(resolveGalleryCopyCount(2300, 1000), 4, "ultra-wide viewports scale copies accordingly");
  for (const [clientWidth, setWidth] of [[1700, 1772], [2560, 1772], [800, 1200]]) {
    const copies = resolveGalleryCopyCount(clientWidth, setWidth);
    assert.ok(
      copies * setWidth - clientWidth >= setWidth,
      `copies=${copies} must keep maxScroll >= setWidth for ${clientWidth}/${setWidth}`,
    );
  }
});

test("auto-flow speed stays slow, constant and inside the 24-40px/s budget", () => {
  assert.ok(WORK_GALLERY_FLOW_SPEED_PX_S >= 24);
  assert.ok(WORK_GALLERY_FLOW_SPEED_PX_S <= 40);
});

test("work galleries keep semantic images without an auto-scroll pause control", () => {
  const page = readFileSync(new URL("../../src/pages/works/WorkDetailPage.tsx", import.meta.url), "utf8");
  const lunar = readFileSync(new URL("../../src/pages/works/LunarStationStory.tsx", import.meta.url), "utf8");
  const mobile = readFileSync(new URL("../../src/pages/MobileExperience.tsx", import.meta.url), "utf8");
  for (const source of [page, lunar, mobile]) {
    assert.doesNotMatch(source, /暂停自动滚动|继续自动滚动|Pause auto-scroll|Resume auto-scroll/);
  }
  assert.match(page, /Array\.from\(\{ length: galleryCopies \}/);
  assert.match(page, /aria-hidden=\{copyIndex > 0 \|\| undefined\}/);
  assert.match(page, /tabIndex=\{copyIndex > 0 \? -1 : 0\}/);
  assert.doesNotMatch(page, /playingExhibitId|galleryPlaying|ark-wgallery__controls|useDragScroll/);
  const css = readFileSync(new URL("../../src/styles/scroll-pages.css", import.meta.url), "utf8");
  assert.match(css, /\.ark-wgallery__item img\s*\{[^}]*object-fit: cover/);
});

test("the gallery keeps flowing on hover and keyboard focus, carries reverse drag momentum, and cleans up", () => {
  const source = readFileSync(new URL("../../src/pages/works/useGalleryAutoFlow.ts", import.meta.url), "utf8");
  const parsed = ts.createSourceFile("flow.ts", source, ts.ScriptTarget.Latest, true);
  const fn = parsed.statements.find(s => ts.isFunctionDeclaration(s) && s.name?.text === "useGalleryAutoFlow");
  const body = [fn.getText(parsed)];
  for (const [file,name] of [["pages/works/useDragScroll.ts","bindGalleryMotion"],["scroll/useGalleryEntrance.ts","observeGalleryVisibility"]]) {
    const part=ts.createSourceFile(file,readFileSync(new URL(`../../src/${file}`,import.meta.url),"utf8"),ts.ScriptTarget.Latest,true);
    body.push(part.statements.find(s=>ts.isFunctionDeclaration(s)&&s.name?.text===name).getText(part));
  }
  const js = ts.transpileModule(body.join("\n").replaceAll("export function", "function").replaceAll("import.meta.env.DEV", "false"), { compilerOptions: {target:ts.ScriptTarget.ES2022} }).outputText;
  const refs=[], effects=[], frames=new Map(), trackEvents=new Map(), globalEvents=new Map(), docEvents=new Map();
  let now=100, seq=0, keyboard=false, measure=1000, resize, reduced=false;
  const track={scrollLeft:0,scrollWidth:2200,clientWidth:900,dataset:{},firstElementChild:{},
    querySelector:()=>keyboard?{}:null,hasPointerCapture:()=>false,setPointerCapture(){},releasePointerCapture(){},
    addEventListener:(t,f)=>trackEvents.set(t,f),removeEventListener:t=>trackEvents.delete(t)};
  const document={hidden:false,addEventListener:(t,f)=>docEvents.set(t,f),removeEventListener:t=>docEvents.delete(t)};
  const hook=vm.runInNewContext(`${js}; useGalleryAutoFlow;`,{
    ...flow, measureGallerySetWidth:()=>measure, prefersReducedMotion:()=>reduced, document,
    useRef:initial=>{const ref={current:initial};refs.push(ref);return ref;},useState:initial=>[initial,()=>{}],
    useCallback:fn=>fn,useLayoutEffect:fn=>effects.push(fn),Date,Math,
    requestAnimationFrame:fn=>{frames.set(++seq,fn);return seq;},cancelAnimationFrame:id=>frames.delete(id),
    matchMedia:()=>({addEventListener(){},removeEventListener(){}}),
    ResizeObserver:class {constructor(fn){resize=fn;}observe(){}disconnect(){}},
    IntersectionObserver:class {observe(){}disconnect(){}},
    window:{addEventListener:(t,f)=>globalEvents.set(t,f),removeEventListener:t=>globalEvents.delete(t)},
  });
  const result=hook({itemCount:2,identity:"tree"});
  assert.equal(result.galleryCopies,2);result.galleryRef(track);const cleanup=effects.map(fn=>fn());
  const step=()=>{now+=16;const pending=[...frames.values()];frames.clear();pending.forEach(fn=>fn(now));assert.ok(frames.size<=1,"only one RAF owns motion");};
  for(let i=0;i<60;i++)step();assert.ok(track.scrollLeft>20);
  trackEvents.get("pointerenter")?.({pointerType:"mouse"});
  const hovered=track.scrollLeft;for(let i=0;i<10;i++)step();
  assert.ok(track.scrollLeft>hovered, "hover must not stop the automatic flow");
  const motion = refs.find(ref => typeof ref.current?.setPaused === "function").current;
  motion.setPaused(true);
  const atOpen = track.scrollLeft;
  document.hidden=true;docEvents.get("visibilitychange")();
  document.hidden=false;docEvents.get("visibilitychange")();
  for(let i=0;i<30;i++)step();
  assert.equal(frames.size,0);assert.equal(track.scrollLeft,atOpen);
  motion.setPaused(false);
  step();assert.equal(track.scrollLeft,atOpen,"resume starts at the paused frame");
  for(let i=0;i<240;i++)step();
  assert.ok(track.scrollLeft>atOpen);
  keyboard=true;const focused=track.scrollLeft;for(let i=0;i<10;i++)step();
  assert.ok(track.scrollLeft>focused, "keyboard focus must not stop the automatic flow");keyboard=false;
  trackEvents.get("pointerdown")({pointerId:6,pointerType:"mouse",button:0,clientX:300,timeStamp:now});
  globalEvents.get("pointerup")({pointerId:6,type:"pointerup",timeStamp:now+20});step();
  assert.ok(+track.dataset.flowVelocity>31, "a click without dragging keeps the existing flow velocity");
  track.scrollLeft=10;
  trackEvents.get("pointerdown")({pointerId:7,pointerType:"mouse",button:0,clientX:300,timeStamp:now});
  trackEvents.get("pointermove")({pointerId:7,clientX:500,timeStamp:now+100});
  assert.equal(track.scrollLeft,810,"reverse drag crosses the seam without clamping");
  globalEvents.get("pointerup")({pointerId:7,type:"pointerup",timeStamp:now+100});
  const released=track.scrollLeft;step();
  assert.ok(+track.dataset.flowVelocity<0,"release retains reverse velocity");
  assert.ok(track.scrollLeft<released,"drag momentum continues while the pointer remains over the gallery");
  for(let i=0;i<700;i++)step();assert.ok(Math.abs(+track.dataset.flowVelocity-32)<.01);
  const phase=track.scrollLeft/measure;measure=1200;resize();assert.ok(Math.abs(track.scrollLeft/measure-phase)<1e-8);
  document.hidden=true;docEvents.get("visibilitychange")();assert.equal(frames.size,0);
  document.hidden=false;docEvents.get("visibilitychange")();assert.equal(frames.size,1);
  cleanup.toReversed().forEach(fn=>fn?.());assert.equal(frames.size,0);assert.equal(trackEvents.size,0);assert.equal(globalEvents.size,0);assert.equal(docEvents.size,0);
  reduced = true;
  effects.length = 0;
  const still = hook({itemCount:2,identity:"tree"});
  still.galleryRef(track);
  const release = effects.map(fn=>fn());
  assert.equal(still.galleryCopies,1);
  assert.equal(frames.size,0,"reduced motion must not continuously rewrite the scroll position");
  track.scrollLeft=80;
  trackEvents.get("scroll")();
  trackEvents.get("pointerdown")({pointerId:8,pointerType:"mouse",button:0,clientX:300,timeStamp:now});
  trackEvents.get("pointermove")({pointerId:8,clientX:225,timeStamp:now+100});
  globalEvents.get("pointerup")({pointerId:8,type:"pointerup",timeStamp:now+100});
  assert.equal(track.scrollLeft,155,"drag resumes from the actual native scroll offset");
  assert.equal(frames.size,0);
  assert.equal(track.dataset.flowVelocity,"0");
  release.toReversed().forEach(fn=>fn?.());
});
