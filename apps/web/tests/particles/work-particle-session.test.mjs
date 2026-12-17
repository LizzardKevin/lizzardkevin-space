import assert from "node:assert/strict";
import test from "node:test";
import { existsSync } from "node:fs";
import { sourcePath, importSourceModule } from "../helpers/projectPaths.mjs";
import { readSourceFile } from "../helpers/projectPaths.mjs";
import vm from "node:vm";
import ts from "typescript";
import * as THREE from "three";
import { ParticleFlight, FLIGHT_SECONDS } from "../../src/particles/ParticleFlight.ts";
import { loadParticleCache } from "../../src/particles/particleCacheLoader.ts";
const { centerAndTransformParticles, DEFAULT_PARTICLE_PRESENTATION, DEFAULT_PARTICLE_ELEVATION } = await importSourceModule("particles/particlePresentation.ts");
const deferred = () => { let resolve, reject; const promise = new Promise((a,b) => { resolve=a; reject=b; }); return {promise,resolve,reject}; };
const flush = () => new Promise(resolve => setImmediate(resolve));

test("latest particle generation owns preparation, readiness and disposal", async () => {
  assert.ok(existsSync(sourcePath("pages/works/WorkParticleSession.ts")), "persistent particle session is required");
  const { WorkParticleSession } = await importSourceModule("pages/works/WorkParticleSession.ts");
  const caches = new Map(), events = [], prep = deferred();
  const renderer = {
    commitTransition() {},
    prepareTransition: async data => { events.push(`prepare:${data}`); if(data === "b") await prep.promise; },
    cancelPreparedTransition: () => events.push("cancel"),
    startIntro: () => events.push("intro"), update: () => events.push("frame"),
  };
  const session = new WorkParticleSession(renderer, id => { const d=deferred(); caches.set(id,d); return d.promise; }, Promise.resolve(), (id,state) => events.push(`${id}:${state}`));
  session.request("a"); session.request("b"); caches.get("a").resolve("a"); caches.get("b").resolve("b"); await flush();
  assert.ok(!events.includes("prepare:a")); assert.ok(!events.includes("b:ready"));
  session.request("c"); caches.get("c").resolve("c"); prep.resolve(); await flush(); await flush();
  assert.ok(events.includes("cancel")); assert.ok(!events.includes("b:ready"));
  assert.ok(events.indexOf("frame") < events.indexOf("c:ready")); assert.equal(events.at(-1), "c:ready");
  session.request("d"); session.dispose(); caches.get("d").resolve("d"); await flush();
  assert.ok(!events.includes("prepare:d")); assert.ok(!events.includes("d:ready"));
});

test("cache and initialization failures never announce ready", async () => {
  assert.ok(existsSync(sourcePath("pages/works/WorkParticleSession.ts")));
  const { WorkParticleSession } = await importSourceModule("pages/works/WorkParticleSession.ts");
  const events=[];
  const session=new WorkParticleSession({cancelPreparedTransition(){}}, async () => { throw new Error("missing cache"); }, Promise.resolve(), (id,state,message)=>events.push({id,state,message}));
  session.request("a"); await flush();
  assert.equal(events.at(-1).state,"failed"); assert.equal(events.at(-1).message,"missing cache");
  session.dispose();
});

test("UABB receives its own particle orientation and size without leaking to the next work", async () => {
  const { WorkParticleSession } = await importSourceModule("pages/works/WorkParticleSession.ts");
  const prepared = [];
  const renderer = {
    commitTransition() {},
    prepareTransition: async (data, presentation) => prepared.push({ data, presentation }),
    cancelPreparedTransition() {}, startIntro() {}, update() {},
  };
  const session = new WorkParticleSession(renderer, async id => id, Promise.resolve(), () => {});
  session.request("arch_uabb_exhibit"); await flush(); await flush();
  session.request("arch_treehabitat"); await flush(); await flush();
  assert.deepEqual(prepared.map(item => item.presentation), [
    { scale: 1.5, rotationY: Math.PI },
    { scale: 1, rotationY: 0 },
  ]);
  session.dispose();
});

test("Mongolia's particle presentation follows the placed city orientation", async () => {
  const { WorkParticleSession } = await importSourceModule("pages/works/WorkParticleSession.ts");
  const prepared = [];
  const renderer = {
    commitTransition() {},
    prepareTransition: async (_data, presentation) => prepared.push(presentation),
    cancelPreparedTransition() {}, startIntro() {}, update() {},
  };
  const session = new WorkParticleSession(renderer, async id => id, Promise.resolve(), () => {});
  session.request("arch_mongolia_new_city"); await flush(); await flush();
  session.request("arch_treehabitat"); await flush(); await flush();
  assert.deepEqual(prepared, [{ scale: 1.25, rotationY: -Math.PI / 6 }, { scale: 1, rotationY: 0 }]);
  session.dispose();
});

test("only the first ready work plays the intro; stale samples cannot start a flight", async () => {
  const { WorkParticleSession } = await importSourceModule("pages/works/WorkParticleSession.ts");
  const events=[], sample=deferred();
  const renderer={
    prepareTransition:async data=>{if(data==="b") await sample.promise;},
    cancelPreparedTransition:()=>events.push("cancel"),
    commitTransition:()=>events.push("flight"),
    startIntro:()=>events.push("intro"),update:()=>{},
  };
  const session=new WorkParticleSession(renderer,async id=>id,Promise.resolve(),(id,state)=>events.push(`${id}:${state}`));
  session.request("a");await flush();
  session.request("b");await flush();
  session.request("c");sample.resolve();await flush();await flush();
  assert.deepEqual(events.filter(e=>e==="intro"||e==="flight"),["intro","flight"]);
  assert.ok(!events.includes("b:ready"));
  assert.equal(events.at(-1),"c:ready");
  session.dispose();
});

test("superseded loads and unmount receive abort signals", async () => {
  const { WorkParticleSession } = await importSourceModule("pages/works/WorkParticleSession.ts");
  const signals=[];
  const session=new WorkParticleSession({cancelPreparedTransition(){}},(_id,signal)=>{signals.push(signal);return new Promise(()=>{});},Promise.resolve(),()=>{});
  session.request('a');session.request('b');
  assert.equal(signals[0]?.aborted,true);
  session.dispose();assert.equal(signals[1]?.aborted,true);
});

test("GPU deadline rejects stalled work and clears its timer after normal completion", async () => {
  assert.ok(existsSync(sourcePath('particles/particleDeadline.ts')));
  const { particleDeadline } = await importSourceModule('particles/particleDeadline.ts');
  await assert.rejects(particleDeadline(new Promise(()=>{}),5), /timed out/);
  assert.equal(await particleDeadline(Promise.resolve('compiled'),1000),'compiled');
});

function rendererFixture(createWorker, fresh = false) {
  const prepareParticleField = ({data, presentation}) => ({
    merged: {...centerAndTransformParticles(data, presentation), rands: data.rands, totalCount: data.pointCount,
      alts:new Float32Array(3*data.pointCount), fades:new Float32Array(data.pointCount).fill(1)},
    modelCount: data.pointCount, pointSize: .05,
  });
  const source=readSourceFile("particles/ParticlePointsRenderer.ts");
  const parsed=ts.createSourceFile("renderer.ts",source,ts.ScriptTarget.Latest,true);
  const cls=parsed.statements.find(s=>ts.isClassDeclaration(s));
  const js=ts.transpileModule(cls.getText(parsed).replace("export class","class"),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
  const Renderer=vm.runInNewContext(`${js}; ParticlePointsRenderer;`,{
    ...THREE, ParticleFlight, FLIGHT_SECONDS, CAMERA_FOV:45,DEFAULT_PARTICLE_ELEVATION,FRAME_PADDING:1.15,CURSOR_LERP_PER_SEC:8,PARALLAX_LERP_PER_SEC:3,PARALLAX_SETTLE_EPSILON:1e-6,INTRO_DURATION_SEC:1,centerAndTransformParticles,DEFAULT_PARTICLE_PRESENTATION,
    particleDeadline:work=>work,
    createParticleUniforms:()=>new Proxy({cursorNdc:{value:new THREE.Vector2(10,10)},groundShift:{value:new THREE.Vector3()},groundScatterShift:{value:new THREE.Vector3()}},{get:(o,k)=>o[k]??=( {value:1} )}),
    createParticlePointsMaterial:(_uniforms,arrays)=>{const material=new THREE.SpriteMaterial();material.userData.arrays=arrays;return material;},
    prepareParticleField,
    createFieldWorker:createWorker ?? (() => ({
      postMessage(request){this.onmessage({data:prepareParticleField(request)});},
      terminate(){},
    })),
    GROUND_STYLE:{farClipFactor:160},
    groundFrameTransform:()=>({scale:1,shift:[0,0,0],scatterScale:1,scatterShift:[0,0,0]}),
  });
  const renderer=new Renderer();
  const renders=[],gpu={compileAsync:async()=>{},render:(scene)=>renders.push({scene, transfer:renderer.uniforms.transfer.value, intro:renderer.uniforms.introProgress.value}),clearDepth(){},dispose(){},setDrawingBufferSize(){}};
  renderer.renderer=gpu;
  const data={pointCount:2,boundsMin:[-1,-1,-1],boundsMax:[1,1,1],positions:new Float32Array(6),normals:new Float32Array(6),rands:new Float32Array(2)};
  if (!fresh) renderer.setParticleData(data);
  return {renderer,gpu,renders,data};
}

test("the canvas keeps one material and geometry; only the first field compiles", async () => {
  const {renderer,renders,data,gpu}=rendererFixture(undefined,true);
  let compiled=0;
  gpu.compileAsync=async()=>{compiled++};
  await renderer.prepareTransition(data);renderer.startIntro();renderer.update(2);
  const first=renderer.points, geometry=first.geometry, material=first.material;
  assert.notEqual(geometry,new THREE.Sprite().geometry);
  let geometryDisposed=0,materialDisposed=0;
  geometry.addEventListener("dispose",()=>geometryDisposed++);
  material.addEventListener("dispose",()=>materialDisposed++);
  const attr=renderer.flight.attributes.position;
  await renderer.prepareTransition({...data});renderer.commitTransition();
  const version=attr.version;
  renderer.update(.34);
  assert.equal(first,renderer.points);
  assert.equal(material,renderer.material);
  assert.equal(geometry,renderer.points.geometry);
  assert.equal(renderer.uniforms.introProgress.value,1);
  assert.ok(renders.at(-1).transfer > 0 && renders.at(-1).transfer < 1);
  renderer.update(1);
  assert.equal(renders.at(-1).transfer,1);
  assert.equal(compiled,1);
  assert.equal(attr.version,version,"animation frames must not rewrite GPU buffers");
  assert.equal(attr,renderer.flight.attributes.position);
  assert.equal(geometryDisposed+materialDisposed,0);
  renderer.dispose();
  assert.equal(geometryDisposed,1);assert.equal(materialDisposed,1);
});

test("work canvas resizes once per distinct logical size and effective pixel ratio", () => {
  const { renderer, gpu } = rendererFixture();
  const sizes = [];
  gpu.setDrawingBufferSize = (...size) => sizes.push(size);
  renderer.resize(1280, 800, 1);
  renderer.resize(1280, 800, 1);
  renderer.resize(1280, 800, 2);
  renderer.resize(1280, 800, 3);
  renderer.resize(800, 1280, 2);
  assert.deepEqual(sizes, [[1280,800,1], [1280,800,2], [800,1280,2]]);
  renderer.dispose();
});

test("aspect changes reframe the active flight without rebuilding particle membership",async()=>{
  const {renderer,data}=rendererFixture();renderer.resize(1440,900,1);
  const wide=renderer.baseDistance,points=renderer.points;
  renderer.resize(700,900,1);
  assert.ok(renderer.baseDistance > wide*1.2,'narrow horizontal FOV needs greater view distance');
  assert.equal(renderer.points,points,'resize must not resample or recreate particles');
  await renderer.prepareTransition(data);
  renderer.commitTransition();
  const oldDistance=renderer.baseDistance;
  renderer.resize(1920,1080,1);
  assert.ok(renderer.baseDistance < oldDistance);
  assert.equal(renderer.points,points);
  renderer.dispose();
});

test("title offset fits square and slightly wider windows continuously, without moving the widescreen camera",async()=>{
  const {renderer,data}=rendererFixture();
  renderer.resize(1920,1080,1);
  const wide = renderer.baseDistance;
  renderer.viewOffsetFactor = .33;
  assert.equal(renderer.baseDistance,wide);
  renderer.resize(1000,1000,1);
  const square = renderer.baseDistance;
  assert.ok(square >= wide*1.33);
  await renderer.prepareTransition(data);
  for (const w of [999,1000,1001,1280,1600]) {
    renderer.resize(w,1000,1);
    if (Math.abs(w-1000) <= 1) assert.ok(Math.abs(renderer.baseDistance/square-1)<.002);
    if (w===1280) assert.ok(renderer.baseDistance*1.28 > wide*1.38);
    if (w===1600) assert.equal(renderer.baseDistance, wide);
    assert.equal(renderer.camera.aspect,w/1000);
  }
  renderer.resize(1000,1000,1);
  renderer.viewOffsetFactor = 0;
  assert.equal(renderer.baseDistance, wide);
  assert.equal(renderer.camera.aspect,1);
  renderer.dispose();
});

test("a pending sample keeps the visible work intact and cannot commit after disposal", async()=>{
  let stopped=0;
  const {renderer,data,renders,gpu}=rendererFixture(()=>({postMessage(){},terminate(){stopped++;}}));
  gpu.compileAsync = () => assert.fail("retired field must not compile");
  const loading=renderer.prepareTransition(data);
  renderer.update(.25);
  assert.equal(renders.length,1);
  assert.equal(renders[0].transfer,1);
  assert.ok(renderer.points);
  renderer.dispose();
  await loading;
  assert.equal(stopped,1);
  assert.equal(renderer.points,null);
});

test("transformed particle framing and cached samples survive resize and transitions",async()=>{
  const {renderer,data}=rendererFixture();
  data.positions.set([1,.5,.75,-1,-.5,-.75]);
  data.normals.set([1,0,0,0,0,1]);
  // A new cache object ensures the modified fixture is sampled again.
  const source={...data};
  renderer.resize(1920,1080,1);
  renderer.setParticleData(source);
  const originalDistance=renderer.baseDistance;
  renderer.setParticleData(source,{scale:1.5,rotationY:Math.PI});
  const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-5,`${actual} should equal ${expected}`);
  [-1.5,.75,-1.125,1.5,-.75,1.125].forEach((value,i)=>close(renderer.flight.attributes.position.array[i],value));
  close(renderer.baseDistance,originalDistance);
  close(renderer.modelRadius,renderer.baseRadius*1.5);
  renderer.resize(2560,1440,1);
  close(renderer.uniforms.depthFadeFar.value,renderer.baseDistance+renderer.modelRadius);
  await renderer.prepareTransition(source);
  close(renderer.modelRadius,renderer.baseRadius*1.5);
  renderer.commitTransition();
  renderer.resize(1600,900,1);
  close(renderer.uniforms.depthFadeFar.value,renderer.baseDistance+renderer.modelRadius);
  [1,.5,.75,-1,-.5,-.75].forEach((value,i)=>close(renderer.flight.attributes.position.array[i],value));
  renderer.dispose();
});

test("slow initial compilation does not count as ready until the real compiler resolves",async()=>{
  const {renderer,gpu,data,renders}=rendererFixture(undefined,true);
  const compile=deferred();gpu.compileAsync=()=>compile.promise;
  let ready=false;const prep=renderer.prepareTransition(data).then(()=>ready=true);
  await flush();assert.equal(ready,false);
  assert.equal(renders.length,0);
  compile.resolve();await prep;renderer.startIntro();renderer.update(.2);
  assert.ok(renderer.uniforms.introProgress.value>0);renderer.dispose();
});

test("cancelled fields never replace the current buffers",async()=>{
  const {renderer,data}=rendererFixture();
  const first=renderer.points, attributes=renderer.flight.attributes,version=attributes.position.version;
  await renderer.prepareTransition({...data});renderer.cancelPreparedTransition();
  renderer.update(.6);
  assert.equal(renderer.points,first);
  assert.equal(attributes.position.version,version);
  assert.equal(renderer.uniforms.transfer.value,1);
  renderer.dispose();
});

test("compile failure releases the batch and a healthy renderer starts the transfer at the previous shape",async()=>{
  const failed=rendererFixture(undefined,true);failed.gpu.compileAsync=async()=>{throw new Error('compile failed');};
  await assert.rejects(failed.renderer.prepareTransition(failed.data),/compile failed/);
  assert.equal(failed.renderer.unavailable,true);assert.equal(failed.renderer.points,null);
  const {renderer,data,renders}=rendererFixture();
  await renderer.prepareTransition(data);renderer.commitTransition();
  renderer.update(0);
  assert.equal(renders.length,1);assert.equal(renders[0].transfer,0);
  assert.equal(renderer.uniforms.introProgress.value,1);renderer.dispose();
});

test("joining an in-flight worker and navigating back do not sample twice",async()=>{
  let worker, created=0;
  const {renderer,data}=rendererFixture(()=>{created++;return worker={postMessage(){},terminate(){}}});
  const warm=renderer.preloadField(data,DEFAULT_PARTICLE_PRESENTATION);
  const visit=renderer.prepareTransition(data);
  assert.equal(created,1);
  const field=renderer.flight.snapshot(1);
  worker.onmessage({data:{merged:field,modelCount:field.modelCount,pointSize:.01}});
  await Promise.all([warm,visit]);
  renderer.commitTransition();
  await renderer.prepareTransition(data);
  assert.equal(created,1);
  renderer.dispose();
});

function cloudBytes(seed = 0.4, count = 2) {
  const bytes = new ArrayBuffer(36 + count * 28);
  new Uint8Array(bytes,0,4).set([80,86,66,49]);
  new Uint32Array(bytes,4,2).set([1,count]);
  new Float32Array(bytes,12,6).set([-1,-1,-1,1,1,1]);
  new Float32Array(bytes,36).set([1,0,0,0,1,0,seed]);
  return bytes;
}

test("idle and foreground consumers share one transfer and parse, and only the last abort cancels it",async t=>{
  const gate=deferred(), calls=[];
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    calls.push({url,...options});
    await gate.promise;
    return new Response(cloudBytes());
  });
  const idle=new AbortController(),active=new AbortController();
  const warm=loadParticleCache("join",idle.signal,"low");
  const visit=loadParticleCache("join",active.signal);
  const also=loadParticleCache("join");
  idle.abort();
  await assert.rejects(warm,{name:"AbortError"});
  assert.equal(calls.length,1);
  assert.equal(calls[0].priority,"low");
  assert.equal(calls[0].signal.aborted,false);
  gate.resolve();
  const data=await visit;
  assert.equal(await also,data,"in-flight readers share the same parsed object");
  assert.equal(await loadParticleCache("join"),data);
  const stop=new AbortController(),last=loadParticleCache("stopped",stop.signal);
  stop.abort();
  await assert.rejects(last,{name:"AbortError"});
  assert.equal(calls.at(-1).signal.aborted,true);
  await loadParticleCache("stopped");
  assert.equal(calls.length,3);
});

test("a failed or malformed speculative cache is retryable; LRU touches protect the previous work",async t=>{
  const calls=[];
  t.mock.method(globalThis,"fetch",async url=>{
    calls.push(url);
    if(calls.length===1)return new Response(null,{status:503});
    if(calls.length===2)return new Response(new ArrayBuffer(3));
    return new Response(cloudBytes());
  });
  await assert.rejects(loadParticleCache("retry"),/503/);
  await assert.rejects(loadParticleCache("retry"),/too small/);
  const retry=await loadParticleCache("retry");
  const a=await loadParticleCache("one");
  const b=await loadParticleCache("two");
  assert.equal(await loadParticleCache("one"),a);
  await loadParticleCache("three");
  assert.equal(await loadParticleCache("two"),b);
  assert.equal(await loadParticleCache("one"),a);
  assert.notEqual(await loadParticleCache("retry"),retry);
  assert.deepEqual(calls,["retry","retry","retry","one","two","three","retry"]);
});

test("strict mode cleanup and immediate remount can claim one foreground response",async t=>{
  const requests=t.mock.method(globalThis,"fetch",async()=>new Response(cloudBytes()));
  const old=new AbortController();
  const abandoned=loadParticleCache("remount",old.signal);
  old.abort();
  const active=loadParticleCache("remount");
  await assert.rejects(abandoned,{name:"AbortError"});
  assert.equal((await active).pointCount,2);
  assert.equal(requests.mock.callCount(),1);
});

test("idle scheduling visits only two distinct neighbours, serially, and honours Save-Data",async t=>{
  const {warmNeighbours}=await importSourceModule("pages/works/WorkParticleSession.ts");
  const previous = new Map(["document","navigator","requestIdleCallback","cancelIdleCallback"].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  t.after(()=>{for(const [key,value] of previous) {
    if(value)Object.defineProperty(globalThis,key,value);
    else delete globalThis[key];
  }});
  t.mock.timers.enable({apis:["setTimeout"]});
  const idle=new Map(), log=[], gate=deferred();
  Object.defineProperty(globalThis,"navigator",{value:{connection:{saveData:true}},configurable:true});
  globalThis.document={hidden:false};
  globalThis.requestIdleCallback=fn=>{idle.set(1,fn);return 1};
  globalThis.cancelIdleCallback=id=>idle.delete(id);
  const fire=()=>{const run=idle.get(1);idle.delete(1);return run()};
  const load=async(id,signal,priority)=>{log.push([id,priority]);if(id==="next")await gate.promise;return id};
  const ids=["next","next",undefined,"previous","outside"];
  warmNeighbours(ids,load);
  t.mock.timers.tick(800);
  assert.equal(idle.size,0);
  navigator.connection.saveData=false;
  navigator.connection.effectiveType="3g";
  warmNeighbours(ids,load);t.mock.timers.tick(800);
  assert.equal(idle.size,0);
  navigator.connection.effectiveType="4g";
  const stop=warmNeighbours(ids,load);
  t.mock.timers.tick(100);assert.equal(idle.size,0,"no prefetch while stepping rapidly");
  t.mock.timers.tick(300);assert.equal(idle.size,1);
  const first=fire();t.mock.timers.tick(3000);
  assert.equal(idle.size,0,"a pending download blocks the other neighbour");
  gate.resolve();await first;
  t.mock.timers.tick(400);await fire();t.mock.timers.tick(600);
  assert.equal(idle.size,0);
  assert.deepEqual(log,[["next","low"],["previous","low"]]);
  stop();
  const leave=warmNeighbours(["abandoned"],load);
  t.mock.timers.tick(400);leave();assert.equal(idle.size,0);
});

function sampleField(models, floors, axis) {
  const n=models+floors;
  const positions=new Float32Array(n*3), normals=new Float32Array(n*3);
  for(let i=0;i<n;i++) {
    positions[3*i]=i<models?i/models*2-1:1+i;
    positions[3*i+1]=i<models?.45:-1;
    normals[3*i+(i<models?axis:1)]=1;
  }
  return {modelCount:models, pointSize:.04, merged:{
    positions, normals, totalCount:n, alts:positions.slice(),
    rands:Float32Array.from({length:n},(_,i)=>i/n),fades:new Float32Array(n).fill(1),
  }};
}

test("interrupted, differently sized clouds keep every moving model and ground anchor in view space",()=>{
  const flight=new ParticleFlight(false,64), a=sampleField(6,11,0), b=sampleField(13,3,2);
  flight.bind(a,1,1,true);
  const first=flight.attributes.position;
  flight.bind(b,100,1,false);
  assert.equal(flight.flightCount,24);
  assert.equal(flight.restCount,16);
  const start=flight.snapshot(0);
  assert.equal(start.presence.reduce((a,b)=>a+b,0),17);
  const sample=flight.snapshot(.42);
  assert.equal(sample.modelCount,13);
  assert.ok(sample.positions.every(Number.isFinite));
  assert.ok(sample.positions[2]>0,"the normal-directed arc must leave the linear path");
  flight.bind(a,.5,.42,false);
  const reversed=flight.snapshot(0);
  assert.deepEqual(reversed.presence,sample.presence);
  assert.deepEqual(reversed.normals,sample.normals);
  assert.equal(flight.attributes.position,first);
  assert.equal(flight.restCount,17);
  for(let i=0;i<reversed.positions.length;i++)
    assert.ok(Math.abs(reversed.positions[i]*200-sample.positions[i])<.0001,"reversal jumped at "+i);
  assert.deepEqual(first.array.slice(0,a.merged.positions.length),a.merged.positions);
  for(let i=0;i<flight.restCount;i++)assert.equal(flight.attributes.style.array[i*4+2],i<6?0:1);
});
