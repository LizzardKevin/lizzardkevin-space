import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import React from "react";
import { readSourceFile } from "../helpers/projectPaths.mjs";
import { WorkParticleSession, warmNeighbours } from "../../src/pages/works/WorkParticleSession.ts";
const source = readSourceFile("pages/works/WorkParticleHost.tsx");
const parsed = ts.createSourceFile("host.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const component = parsed.statements.find(s => ts.isFunctionDeclaration(s) && s.name?.text === "WorkParticleHost");
const javascript = ts.transpileModule(component.getText(parsed).replace("export function", "function").replaceAll("import.meta.env.DEV", "false"), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
}).outputText;
const flush = () => new Promise(resolve => setImmediate(resolve));
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes,no) => { resolve=yes; reject=no; });
  return { promise, resolve, reject };
}
async function mount(reduced=false, initialId="tree", engineGate) {
  const frames=new Map();
  let frameID=0;
  const init = deferred(), caches = new Map(), events = [], canvases = [];
  const host = { dataset: {}, appendChild() {} };
  const text = {
    bounds: {right: 550, bottom: 429}, scrollTop: 0,
    getBoundingClientRect() { return this.bounds; },
    closest(selector) { return selector === ".ark-scroll" ? this : null; },
  };
  let observeCopy;
  const measurements = [];
  const refs=[], states=[], effects=[], pending=[];
  let refCursor=0, stateCursor=0, effectCursor=0, rerender=false;
  const effect = (fn,deps) => {
    const slot=effectCursor++, previous=effects[slot];
    if (!previous || deps.some((dep,i)=>dep!==previous.deps[i])) pending.push(()=>{
      previous?.cleanup?.(); effects[slot]={deps,cleanup:fn()};
    });
  };
  const renderHost = vm.runInNewContext(`${javascript}; WorkParticleHost;`, {
    React, Error, WorkParticleSession, warmNeighbours, particleDeadline:work=>work,
    useRef: initial => { const slot=refCursor++; return refs[slot] ??= {current:initial}; },
    useState: initial => {
      const slot=stateCursor++;
      if (!(slot in states)) states[slot]=initial;
      return [states[slot], value => {
        const next=typeof value === "function" ? value(states[slot]) : value;
        if (!Object.is(next,states[slot])) { states[slot]=next; rerender=true; }
      }];
    },
    useEffect:effect, useLayoutEffect:effect,
    async loadParticleEngine() {
      events.push("engine");
      await engineGate?.promise;
      return { ParticlePointsRenderer: class {
        init() { events.push("init"); return init.promise; }
        commitTransition() { events.push("transfer"); }
        prepareTransition(data) { events.push("data:"+data); return Promise.resolve(); }
        cancelPreparedTransition() {}
        startIntro() { events.push("intro"); }
        skipIntro() { events.push("skip"); }
        update() { events.push("frame"); }
        resize() {} setMorphProgress() {}
        setCopyBounds({right,bottom}) { measurements.push([right,bottom]); }
        dispose() { events.push("dispose"); }
      } };
    },
    particleCacheUrlFor:id=>id,
    loadParticleCache:id=>{const cache=deferred();caches.set(id,cache);events.push("cache:"+id);return cache.promise;},
    requestAnimationFrame:fn=>{frames.set(++frameID,fn);return frameID;},
    cancelAnimationFrame:id=>frames.delete(id), devicePixelRatio:1,
    window:{matchMedia:()=>({matches:reduced,addEventListener(){},removeEventListener(){}}),addEventListener(){},removeEventListener(){},innerWidth:1440,innerHeight:900},
    ResizeObserver: class {
      constructor(callback) { this.callback = callback; }
      observe(element) { assert.equal(element, text); observeCopy = this.callback; }
      disconnect() { observeCopy = undefined; }
    },
    document:{hidden:false,querySelector:key=>key==="#work-hero .ark-work-reading"?text:null,getElementById:()=>null,addEventListener(){},removeEventListener(){},
      createElement:()=>{const canvas={dataset:{},style:{},setAttribute(){},remove(){canvas.removed=true;}};canvases.push(canvas);return canvas;}},
  });
  const render = id => {
    do {
      rerender=false; refCursor=stateCursor=effectCursor=0;
      renderHost({exhibitId:id,onReady:()=>events.push("ready:"+id),onError:message=>events.push("error:"+message)});
      refs[0].current=host; pending.splice(0).forEach(run=>run());
    } while (rerender);
  };
  render(initialId);
  await flush();
  if (rerender) render(initialId);
  return {init,caches,text,measurements,frames,tick:()=>{const callbacks=[...frames.values()];frames.clear();callbacks.forEach(fn=>fn(100));},notifyTextResize:()=>observeCopy?.(),get canvas(){return canvases.at(-1) ?? host;},canvases,events,render,
    restart:()=>{effects.toReversed().forEach(e=>e.cleanup?.());effects.length=0;render("tree");},
    cleanup:()=>effects.toReversed().forEach(e=>e.cleanup?.())};
}
test("non-model visits skip the engine and cancelled imports cannot open an obsolete canvas", async () => {
  const gate = deferred();
  const host = await mount(false, null, gate);
  assert.equal(host.events.length, 0);
  host.render("tree");
  assert.deepEqual(host.events, ["engine"]);
  host.render(null);
  gate.resolve();
  await flush();
  host.render("uabb");
  assert.equal(host.canvases.length, 0);
  await flush();
  host.render("uabb");
  assert.equal(host.canvases.length, 1);
  assert.deepEqual([...host.caches.keys()], ["uabb"]);
  host.cleanup();
});

test("a module load failure uses the current work's error handler without starting a renderer", async () => {
  const gate = deferred();
  const host = await mount(false, "tree", gate);
  gate.reject(new Error("module unavailable"));
  await flush();
  assert.ok(host.events.some(e => e.startsWith("error:") && e.includes("module unavailable")));
  assert.equal(host.canvases.length, 0);
  host.cleanup();
});

test("StrictMode initialization generations own distinct canvases", async () => {
  const host=await mount(); const first=host.canvas;
  host.restart();
  assert.equal(host.canvases.length,2,"each init must acquire its own canvas/context");
  assert.notEqual(first,host.canvas);assert.equal(first.removed,true);
  host.cleanup();
});
test("readiness waits for both cache and GPU, while work/callback changes reuse the renderer", async () => {
  const host=await mount();
  assert.equal(host.canvas.dataset.workParticleState,"pending");
  host.caches.get("tree").resolve("tree"); await flush();
  assert.ok(!host.events.includes("ready:tree"));
  host.init.resolve(); await flush(); await flush();
  assert.equal(host.canvas.dataset.workParticleState,"ready");
  assert.ok(host.events.indexOf("frame") < host.events.indexOf("ready:tree"));
  host.render("uabb"); assert.equal(host.canvas.dataset.workParticleState,"pending");
  assert.equal(host.events.filter(e=>e==="init").length,1);
  assert.equal(host.events.filter(e=>e==="dispose").length,0);
  host.caches.get("uabb").resolve("uabb"); await flush(); await flush();
  assert.equal(host.canvas.dataset.workParticleExhibit,"uabb");
  host.cleanup(); assert.equal(host.events.filter(e=>e==="dispose").length,1);
});
test("reflow follows translated headings without shifting the frame by the current scroll", async () => {
  const host = await mount();
  host.init.resolve(); host.caches.get("tree").resolve("tree"); await flush(); await flush();
  assert.deepEqual(host.measurements.at(-1),[550,429]);
  host.text.bounds = { right: 561, bottom: 92 };
  host.text.scrollTop = 389;
  host.notifyTextResize();
  assert.deepEqual(host.measurements.at(-1),[561,481]);
  const count = host.measurements.length;
  host.cleanup(); host.notifyTextResize();
  assert.equal(host.measurements.length,count);
});
test("browser motion preference cannot skip the intro or stop the active point cloud during a switch",async()=>{
  const host=await mount(true);
  host.init.resolve();host.caches.get("tree").resolve("tree");await flush();await flush();
  assert.equal(host.frames.size,1);
  host.tick();assert.equal(host.frames.size,1);
  host.render("uabb");host.tick();
  assert.equal(host.frames.size,1,"the previous shape remains animated while waiting for data");
  host.caches.get("uabb").resolve("uabb");await flush();await flush();
  host.tick();assert.equal(host.frames.size,1);
  assert.ok(host.events.includes("ready:uabb"));
  assert.ok(host.events.includes("intro") && host.events.includes("transfer"));
  assert.ok(!host.events.includes("skip"));
  host.cleanup();assert.equal(host.frames.size,0);
});
test("failed and cancelled initialization cannot announce readiness", async () => {
  const failed=await mount();failed.init.reject(new Error("GPU unavailable"));await flush();
  assert.equal(failed.canvas.dataset.workParticleState,"failed");
  assert.ok(failed.events.includes("error:GPU unavailable"));failed.cleanup();
  const cancelled=await mount();cancelled.cleanup();cancelled.init.resolve();cancelled.caches.get("tree").resolve("tree");await flush();
  assert.ok(!cancelled.events.includes("ready:tree"));assert.ok(!cancelled.events.includes("data:tree"));
});

test("a failed replacement hides stale geometry and retains the working canvas for navigation", async () => {
  const host=await mount();
  host.init.resolve(); host.caches.get("tree").resolve("tree"); await flush(); await flush();
  const previous=host.canvas;
  assert.equal(previous.dataset.workParticleState,"ready");

  host.render("uabb"); host.caches.get("uabb").reject(new Error("cache unavailable")); await flush();
  assert.equal(previous.style.visibility,"hidden","do not show the preceding geometry under a different title");
  assert.equal(host.events.filter(e=>e==="dispose").length,0);
  assert.ok(host.events.includes("error:cache unavailable"));
  assert.ok(!host.events.includes("ready:uabb"));

  host.render("printing"); host.caches.get("printing").resolve("printing"); await flush(); await flush();
  assert.equal(host.canvas,previous);
  assert.equal(host.canvas.style.visibility,"");
  assert.equal(host.canvas.dataset.workParticleState,"ready");
  assert.equal(host.canvas.dataset.workParticleExhibit,"printing");
  assert.equal(host.events.filter(e=>e==="init").length,1);

  const recovered=host.canvas;
  host.render("uabb"); host.caches.get("uabb").resolve("uabb"); await flush(); await flush();
  assert.equal(host.canvas,recovered,"successful retry reuses the recovered renderer");
  assert.equal(host.canvas.dataset.workParticleExhibit,"uabb");
  assert.ok(host.events.includes("ready:uabb"));
  host.cleanup(); assert.equal(host.events.filter(e=>e==="dispose").length,1);
});

test("an obsolete cache failure cannot remove the current work's canvas", async () => {
  const host=await mount();
  host.init.resolve(); host.caches.get("tree").resolve("tree"); await flush(); await flush();
  const canvas=host.canvas;
  host.render("uabb"); const obsolete=host.caches.get("uabb");
  host.render("printing"); host.caches.get("printing").resolve("printing"); await flush(); await flush();
  obsolete.reject(new Error("late failure")); await flush();
  assert.equal(canvas.removed,undefined);
  assert.equal(canvas.dataset.workParticleExhibit,"printing");
  assert.equal(canvas.dataset.workParticleState,"ready");
  assert.ok(!host.events.includes("error:late failure"));
  host.cleanup();
});
