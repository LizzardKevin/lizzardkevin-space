import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import React from "react";
import { readSourceFile, importSourceModule, publicPath } from "../helpers/projectPaths.mjs";
import { canonicalWorkId } from "../../src/app/routeConfig.ts";
import { readFileSync } from "node:fs";
import { packCloud } from "../../vite.point-clouds.ts";

test("catalogue keeps one clear focal row and a symmetric falloff across the loop seam", async () => {
  const { wheelRow, distance } = await importSourceModule("pages/works/catalogueMotion.ts");
  const { generatedExhibitLabels } = await importSourceModule("generated/exhibitLabels.generated.ts");
  const size = Object.keys(generatedExhibitLabels).length;
  const centre = wheelRow(0);
  assert.equal(centre.scale, 1);
  assert.equal(centre.opacity, 1);
  for (let i = 1; i <= 5; i++) {
    const row = wheelRow(i);
    assert.deepEqual(row, wheelRow(distance(size - i, 0, size)));
    assert.ok(row.scale < wheelRow(i - 1).scale && row.opacity < wheelRow(i - 1).opacity);
  }
  assert.doesNotMatch(readSourceFile("pages/works/WorkLoop.tsx"), /<h1/, "The header already names the catalogue");
});

test("catalogue leaves room for the wheel, with a smaller silhouette and extra space around covers", async () => {
  const { arrange } = await importSourceModule("pages/works/catalogueMotion.ts");
  const { createProjection } = await importSourceModule("mobile/cloudProjection.ts");
  function bounds(x, y, flat, w = 1920, h = 1080) {
    const source = new Int16Array([-x, -y, 0, 32000, x, y, 0, 32000]);
    const points = arrange(source, [0, 0], w / h);
    const pixels = new Uint32Array(w * h);
    const paint = createProjection(points, w, h, 0, 0, "morph", { catalogue: true });
    paint(pixels, 0, 1, 0xffffff, 0xffffff, flat);
    let left = w, right = -1, top = h, bottom = -1;
    for (let i = 0; i < pixels.length; i++) {
      if (!pixels[i]) continue;
      left = Math.min(left, i % w);
      right = Math.max(right, i % w);
      top = Math.min(top, Math.floor(i / w));
      bottom = Math.max(bottom, Math.floor(i / w));
    }
    const centreX = w > h ? .55 : .5;
    assert.ok(Math.abs((left + right) / 2 - centreX * w) < 2, "Shift the cloud right only beside the wheel");
    assert.ok(Math.abs((top + bottom) / 2 - h / 2) < 2);
    return Math.max((right - left) / w, (bottom - top) / h);
  }
  for (const fill of [bounds(30, 5, 0), bounds(5, 30, 0), bounds(5, 30, 0, 390, 700)]) {
    assert.ok(fill > .82 && fill < .84, "Models should fill about 83% of the limiting axis");
  }
  const cover = bounds(30, 5, 1);
  assert.ok(cover > .76 && cover < .79, "Covers should fill about 77% of the limiting axis");
});

test("an isolated catalogue point at 1080p has no opaque circular disc", async () => {
  const { createProjection } = await importSourceModule("mobile/cloudProjection.ts");
  const pixels = new Uint32Array(1920 * 1080);
  const paint = createProjection(new Float32Array([0, 0, 0, 32767]), 1920, 1080, 0, 0, "morph", { catalogue: true });
  paint(pixels, 0, 1, 0xffffff, 0xffffff);
  const footprint = pixels.filter(Boolean);
  assert.ok(footprint.length >= 1 && footprint.length <= 4, "Keep a centred sample within the four neighbouring pixels");
});

test("Lunar Station unfolds along its original vertical axis without replacing points or accumulating drift", async () => {
  const { lunarSection } = await importSourceModule("pages/works/catalogueMotion.ts");
  const pitch = .25, c = Math.cos(pitch), s = Math.sin(pitch);
  const model = new Float32Array([0, 10, 21, 35, 53].flatMap(y => [5, y*c, y*s, 113]));
  const saved = model.slice();
  const study = lunarSection(model, pitch);
  const frame = new Float32Array(model.length);
  study.apply(frame, 1);
  assert.ok(frame[1] < model[1] && frame[17] > model[17]);
  assert.equal(frame[9], model[9]);
  assert.ok(Math.abs((frame[17] - model[17])*s - (frame[18] - model[18])*c) < .00001);
  for (let i = 3; i < frame.length; i += 4) assert.equal(frame[i], 113);
  study.apply(frame, .5);
  assert.ok(frame.every(Number.isFinite));
  study.apply(frame, 0);
  assert.deepEqual(frame, saved);
  assert.deepEqual(model, saved);
});

test("animated components retain the source identity of every sorted catalogue point", async () => {
  const { arrange, count } = await importSourceModule("pages/works/catalogueMotion.ts");
  const data = new Int16Array(count * 4);
  for (let i = 0; i < count; i++) data.set([i % 180, Math.floor(i / 180), 0, i], i * 4);
  const layout = { order: new Uint16Array(count), scale: 0 };
  const frame = arrange(data, [0, 0], 16 / 9, layout);
  assert.ok(layout.scale > 0);
  assert.equal(new Set(layout.order).size, count);
  assert.ok(layout.order.every((source, i) => source === frame[i * 4 + 3]));
});

test("only articulated models separate, preserving point identity and complete static silhouettes", async () => {
  const { createStudy } = await importSourceModule("pages/works/catalogueStudies.ts");
  const { views } = await importSourceModule("mobile/cloudSource.ts");
  for (const id of Object.keys(views).filter(id => id.startsWith("arch_") || id === "game_detective_study")) {
    const data = packCloud(readFileSync(publicPath("particles", id + ".particles.bin")), "work");
    const study = createStudy(id, new Int16Array(data.buffer, data.byteOffset, data.length / 2), 16/9);
    const original = study.model.slice(), frame = new Float32Array(original.length);
    assert.equal(original.length, 20000 * 4);
    assert.ok(study.rims.some(Boolean) && study.rims.some(x => !x), id);
    study.apply(frame, 1, 1.7);
    assert.ok(frame.every(Number.isFinite), id);
    if (["arch_treehabitat", "arch_uabb_exhibit", "arch_3d_printing_architecture", "arch_lunar_station",
      "arch_the_home_alive", "arch_sovereignty_of_voices"].includes(id)) {
      assert.notDeepEqual(frame, original, id);
    } else if (id === "arch_waterfront_complex") {
      assert.notDeepEqual(frame, original, id);
      study.apply(frame, 1, 0);
      assert.deepEqual(frame, original, "Only time rotates the wheel");
    } else assert.deepEqual(frame, original, id);
    for (let i = 3; i < frame.length; i += 4) assert.equal(frame[i], original[i]);
    study.apply(frame, 0, 0);
    assert.deepEqual(frame, original, id);
    assert.deepEqual(study.model, original, id);
  }
});

test("Tree Habitat has three horizontal moves above one fixed podium and lift core", async () => {
  const { createStudy } = await importSourceModule("pages/works/catalogueStudies.ts");
  const { arrange, count } = await importSourceModule("pages/works/catalogueMotion.ts");
  const bytes = packCloud(readFileSync(publicPath("particles", "arch_treehabitat.particles.bin")), "work");
  const data = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2);
  const study = createStudy("arch_treehabitat", data, 16/9);
  const layout = { order: new Uint16Array(count), scale: 1 };
  const view = [.286, .29];
  arrange(data, view, 16/9, layout);
  const frame = study.model.slice(), arms = new Map();
  study.apply(frame, 1, 1);
  for (let i=0; i<count; i++) {
    const k = i*4, source = layout.order[i];
    const dx = frame[k] - study.model[k], dy = frame[k+1] - study.model[k+1], dz = frame[k+2] - study.model[k+2];
    if (source >= count * .67 || data[source*4+1] / 65534 + .5 < .338) {
      assert.ok(dx === 0 && dy === 0 && dz === 0, "Keep the core, roots and shared base in place");
    }
    assert.ok(Math.abs(dy*Math.cos(view[1]) + dz*Math.sin(view[1])) < .01);
    if (dx) arms.set(Math.round(dx), (arms.get(Math.round(dx)) ?? 0)+1);
  }
  assert.equal(arms.size, 3);
  assert.ok(Math.min(...arms.values()) > 500);
});

test("single images do not split into strips", async () => {
  const { createStudy } = await importSourceModule("pages/works/catalogueStudies.ts");
  const data = Int16Array.from({ length: 80000 }, (_, i) => (i * 127) % 65535 - 32767);
  for (const id of ["arch_storyline_studio", "photo_nyc_storybook", "tool_voxnip"]) {
    const study = createStudy(id, data, 16/9), frame = study.model.slice();
    study.apply(frame, 1, 3);
    assert.deepEqual(frame, study.model);
  }
});

test("live colour follows a swept stroke and settles without connecting separate gestures", async () => {
  const { concertWake } = await importSourceModule("pages/works/liveCloud.ts");
  const wake = concertWake(1920, 1080);
  wake.stroke(.22, .5, 100);
  wake.stroke(.78, .5, 150);
  const mid = 63 * wake.width + 104;
  const peak = wake.y[mid];
  assert.ok(peak > 10);
  wake.lift();
  wake.stroke(.22, .1, 160);
  assert.equal(wake.y[36 * wake.width + 104], 0);
  wake.step(2500);
  assert.ok(wake.y[mid] < peak * .01);
});

test("the concert leaves a feathered margin on all sides and limits video readback", async () => {
  const { concertCrop, concertStage, concertFade } = await importSourceModule("pages/works/liveCloud.ts");
  for (const [vw,vh] of [[1920,1080],[3440,1440],[390,844],[844,390],[2560,1270]]) {
    const {w,h,left:x,top:y,cols,rows} = concertStage(vw,vh);
    assert.ok(x > 0 && x+w < vw && y > 0 && y+h < vh, "Leave clear space around the stage");
    assert.ok(cols*rows <= 79000 && (vw > 480 || cols*rows < 16000));
    assert.equal(concertFade(0,0), 1);
    for (const side of [-1,1]) {
      assert.equal(concertFade(side,0), 0);
      assert.equal(concertFade(0,side), 0);
      const fade = concertFade(side*.88,0);
      assert.ok(fade > 0 && fade < 1);
    }
    const {left,top,width,height} = concertCrop(w,h,480,270);
    assert.ok(Math.abs(width/height - w/h)<1e-6);
    assert.ok(left >= 0 && top >= 0 && Math.abs(left*2 + width-480)<1e-6 && Math.abs(top*2 + height-270)<1e-6);
    assert.ok(width === 480 || height === 270);
  }
});

test("the live cloud uses the short, silent preview and releases it when leaving", async () => {
  const { createLiveCloud } = await importSourceModule("pages/works/liveCloud.ts");
  const video = {
    paused: true, src: "",
    async play() { this.paused = false; },
    pause() { this.paused = true; },
    removeAttribute(key) { this[key] = ""; }, load() {},
  };
  const doc = Object.assign(new EventTarget(), { hidden: false, createElement: () => video });
  let start;
  const globals = { document: globalThis.document, window: globalThis.window };
  globalThis.document = doc;
  globalThis.window = { setTimeout(callback) { start = callback; } };
  try {
    const player = createLiveCloud();
    assert.equal(video.src, "");
    start();
    assert.ok(video.muted && video.loop && video.playsInline && !video.paused);
    assert.equal(video.src, "/exhibits/music_peekaboo_live/video/cloud-loop.mp4");
    doc.hidden = true;
    doc.dispatchEvent(new Event("visibilitychange"));
    assert.ok(video.paused);
    doc.hidden = false;
    doc.dispatchEvent(new Event("visibilitychange"));
    assert.ok(!video.paused);
    player.dispose();
    doc.dispatchEvent(new Event("visibilitychange"));
    assert.ok(video.paused && !video.src);
  } finally {
    Object.assign(globalThis, globals);
  }
});

test("catalogue wraps in both directions and morphs the same points from an interrupted frame", async () => {
  const { wrap, distance, arrange, interpolate, count } = await importSourceModule("pages/works/catalogueMotion.ts");
  const { generatedExhibitLabels } = await importSourceModule("generated/exhibitLabels.generated.ts");
  const { views } = await importSourceModule("mobile/cloudSource.ts");
  const ids = Object.keys(generatedExhibitLabels);
  const size = ids.length;
  assert.deepEqual(ids.filter(id => !views[id]), ["photo_nyc_storybook", "arch_storyline_studio", "music_peekaboo_live", "tool_voxnip"],
    "Every new model needs a catalogue view. Keep flat works on their own images or wordmarks.");
  for (let i = -size * 3; i < size * 3; i++) {
    assert.equal(distance(wrap(i + 1, size), i, size), 1);
    assert.equal(distance(wrap(i - 1, size), i, size), -1);
  }
  const sample = new Int16Array([-6, 9, 3, 12000, 5, -12, 4, 15000, 1, -3, -12, 26000]);
  const a = arrange(sample, views[ids[0]], 1.45);
  const b = arrange(sample, views[ids[1]], 1.45);
  const points = a.slice();
  const buffer = points.buffer;
  interpolate(points, a, b, .47);
  assert.equal(points.length, count * 4);
  assert.ok(points.every(Number.isFinite));
  assert.notDeepEqual(points, a);
  assert.notDeepEqual(points, b);
  const interrupted = points.slice();
  interpolate(points, interrupted, a, 0);
  assert.deepEqual(points, interrupted);
  interpolate(points, interrupted, a, 1);
  assert.deepEqual(points, a);
  assert.equal(points.buffer, buffer);
});

test("scroll bus refreshes stale loading dimensions before restoring a ready work", async () => {
  const bus = await importSourceModule("scroll/scrollBus.ts");
  let limit=0, actual=0;
  bus.registerScrollBusLenis({
    resize(){limit=1500;},
    scrollTo(position){actual=Math.min(position,limit);},
  });
  try {
    bus.scrollBusJumpTo(917);
    assert.equal(actual,917,"the loading hero's cached zero limit must not clamp Back");
  } finally { bus.registerScrollBusLenis(null); }
});

function component(file, name) {
  const source = ts.createSourceFile(file, readSourceFile(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const node = source.statements.find(s => ts.isFunctionDeclaration(s) && s.name?.text === name);
  return ts.transpileModule(node.getText(source).replace("export default function", "function")
    .replace("export function", "function").replaceAll("import.meta.env.DEV", "false")
    .replaceAll("import.meta.env.BASE_URL", '"/"'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
  }).outputText + `; ${name};`;
}

const WorkTitleText = vm.runInNewContext(component("pages/works/WorkTitleText.tsx", "WorkTitleText"), { React });

test("VoXnip plays on request and releases its silent demo when leaving the work", () => {
  const file = "pages/works/VoXnip.tsx";
  const document = new EventTarget();
  const observeDemo = vm.runInNewContext(component(file, "observeDemo"), { document });
  const source = "/exhibits/tool_voxnip/video/showcase.mp4";
  for (const language of ["zh", "en"]) {
    const video = {
      async play() { this.playing = true; },
      pauses: 0, pause() { this.pauses++; }, removeAttribute(name) { delete this[name]; },
      load() { assert.equal(this.src, undefined); this.released = true; },
    };
    let detach, started = false;
    const demo = vm.runInNewContext(component(file, "VoXnipDemo"), {
      React, observeDemo, workVideoPoster: id => "/covers/" + id + ".webp",
      useRef: () => ({ current: video }), useEffect: setup => { detach = setup(); },
      useState: () => [started, value => { started = value; }],
    });
    const [stage, caption] = demo({ language, source }).props.children;
    const [player, button] = stage.props.children;
    assert.equal(player.props.poster, "/covers/tool_voxnip.webp");
    assert.equal(player.props.preload, "none");
    assert.ok(player.props.playsInline && !player.props.autoPlay);
    assert.match(caption.props.children, /模拟|simulated/);
    assert.equal(video.src, undefined);
    button.props.onClick();
    assert.ok(started && video.playing);
    assert.equal(video.src, source);
    document.hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
    assert.equal(video.pauses, 1);
    detach();
    assert.equal(video.released, true);
    document.dispatchEvent(new Event("visibilitychange"));
    assert.equal(video.pauses, 2);
  }
});

test("a journal language switch updates the tab, description and sharing tags together", async () => {
  const preview = await import("../../src/app/sitePreview.ts");
  const tags = new Map();
  const document = { head: { querySelector: selector => ({
    set content(value) { tags.set(selector.match(/="([^"]+)"/)[1], value); },
  }) } };
  const title = vm.runInNewContext(component("app/usePageTitle.ts", "usePageTitle"), {
    ...preview, document, URL, window: { location: { origin: "https://example.com" } },
    useLocation: () => ({ pathname: "/devstories" }), resolveAppRoute: () => ({ kind: "devstories" }),
    useEffect: effect => effect(),
  });
  for (const [lang, name, locale] of [["zh", "开发日志", "zh_CN"], ["en", "Dev Stories", "en_US"]]) {
    title(lang, name);
    assert.equal(document.title, preview.documentTitle(name));
    assert.equal(tags.get("og:title"), document.title);
    assert.equal(tags.get("og:locale"), locale);
    for (const key of ["description", "og:description", "twitter:description"])
      assert.equal(tags.get(key), preview.siteSections.devstories[lang]);
  }
});

test("mixed titles keep the Latin text intact and adjust only Han runs", () => {
  for (const title of ["PeeKaBoo Live", "PeeKaBoo", "月面空间站", "3D Printing Architecture"]) {
    assert.equal(WorkTitleText({ title }), title);
  }
  for (const [prefix, han] of [["PeeKaBoo ", "现场"], ["3D ", "打印建筑"], ["UABB · ", "华强北档口研究"]]) {
    const [latin, part, tail] = WorkTitleText({ title: prefix + han });
    assert.equal(latin, prefix);
    assert.equal(part.props.className, "title-han");
    assert.equal(part.props.children, han);
    assert.equal(tail, "");
  }
});

test("particle failure keeps one video player in the work media section", () => {
  const exhibit={exhibitId:"video",type:"model3d",media:{videoUrl:"/media/demo.mp4",imageUrls:[]}};
  const states=[];
  let stateCursor=0;
  const render=vm.runInNewContext(component("pages/works/WorkDetailPage.tsx","WorkDetailPage"), {
    React, WorkTitleText, workCover:id=>"/covers/"+id+".webp", leadingDrawing:()=>undefined, usePageTitle(){}, useGallerySelection:()=>({selection:null}), useFilmSound:()=>({current:null}), STORYBOOK_EXHIBIT_ID:"photo_nyc_storybook", useParams:()=>({exhibitId:exhibit.exhibitId}), usePageLanguage:()=>"en",
    getScrollPagesCopy:()=>({work:{},scrollHint:"Scroll"}),
    useWorkDetail:()=>({status:"ready",exhibit,content:{title:"Video work"},works:[exhibit],index:0}),
    useRef:()=>({current:null}), useState:initial=>{
      const slot=stateCursor++;
      if (!(slot in states)) states[slot]=initial;
      return [states[slot],value=>{states[slot]=value;}];
    },
    useEffect(){},useLayoutEffect(){},useCallback:fn=>fn,useMemo:fn=>fn(),
    useGalleryAutoFlow:()=>({galleryRef:null,galleryCopies:1}),useScrubSections(){},useHeroTitleShrink(){},
    resolveWorkTitle:(_,content)=>content?.title ?? "Video work", workVideoPoster:()=>undefined,
    ScrollPageShell:"shell",WorkParticleHost:"particles",
    WorkEdgeNav:"edge-nav",DataStrip:"metadata",
    Reveal:"reveal",SectionHeader:"section-header",ImageLightbox:"lightbox",
  });
  const find=(element,predicate)=>React.Children.toArray(element).flatMap(child=>
    React.isValidElement(child) ? [...(predicate(child) ? [child] : []),...find(child.props.children,predicate)] : []);
  for (const failed of [false,true]) {
    stateCursor=0;
    const tree=render({onNavigateToSpace(){}});
    const videos=find(tree,node=>node.type==="video");
    assert.equal(videos.length,1,`one native player when particleFailed=${failed}`);
    assert.equal(videos[0].props.src,exhibit.media.videoUrl);
    assert.equal(videos[0].props.controls,true);
    const media=find(tree,node=>node.props.id==="work-media");
    assert.equal(find(media,node=>node.type==="video").length,1,"the player remains in the standard media section");
    assert.equal(find(tree,node=>node.props["data-work-particle-state"]==="failed").length,Number(failed));
    find(tree,node=>node.type==="particles")[0].props.onError("cache unavailable");
  }
});

test("a requested work preserves the last ready content while loading its replacement", () => {
  const previous = { status: "ready", exhibit: { exhibitId: "tree" }, content: { title: "Tree" }, works: [], index: 0 };
  const hook = vm.runInNewContext(component("pages/works/useWorkDetail.ts", "useWorkDetail"), {
    isKnownExhibitId: () => true, canonicalWorkId, useEffect: () => {}, useRef: () => ({ current: null }),
    useState: () => [{ key: "tree|en", value: previous }, () => {}],
  });
  const next = hook("uabb", "en");
  assert.equal(next.status, "ready", "a loading-only hero would unmount the live canvas");
  assert.equal(next.exhibit.exhibitId, "tree");
  assert.equal(next.pending, true);
  previous.works = [previous.exhibit, { exhibitId: "uabb" }, { exhibitId: "printing" }];
  const pending = hook("uabb", "en");
  assert.equal(pending.index, 1, "a second arrow press must advance from the requested work");
  assert.equal(pending.exhibit.exhibitId, "uabb");
  assert.equal(pending.content, null, "do not attribute Tree copy to UABB");
  assert.equal(hook("printing", "en").index, 2);
  assert.equal(hook("tree", "zh").exhibit.exhibitId, "tree");
});

test("Back closes the preview first, Forward can revisit it and a departed work releases its DOM references", () => {
  let state=null;
  const base={key:"base", pathname:"/works/tree", search:"",hash:"", state:{workSource:"profile"}};
  let location=base,preview;
  const hook=vm.runInNewContext(component("scroll/useGallerySelection.ts","useGallerySelection"), {
    useLocation:()=>location,
    useNavigate:()=> (to,options)=>{
      if(to===-1) location=base;
      else preview=location={...to,key:"photo",state:options.state};
    },
    useState:()=>[state,value=>{state=value;}],
    readGalleryImage:button=>button,
  });
  const image={src:"drawing.webp",alt:"Drawing"};
  hook("tree").openImage(image);
  assert.equal(location.pathname,base.pathname);
  assert.equal(location.state.imageParent,"base");
  assert.equal(location.state.workSource,"profile");
  assert.equal(hook("tree").selection,image,"same work language change retains an open modal");
  hook("tree").closeImage();
  assert.equal(hook("tree").selection,null);
  location=preview;
  assert.equal(hook("tree").selection,image);
  assert.equal(hook("uabb").selection,null);
  assert.equal(state,null);
  assert.equal(hook("tree").selection,null,"Back must not reopen the departed modal");
});

test("work history resets new entries, restores Back, and leaves language rerenders in place", () => {
  const events = new Map(), ref = { current: null }, jumps = [];
  const scroller = { scrollTop: 0, addEventListener:(type, fn)=>events.set(type,fn), removeEventListener: type=>events.delete(type) };
  let location = { key:"tree" }, navigation = "PUSH", cleanup;
  const hook = vm.runInNewContext(component("scroll/useRouteScrollPosition.ts","useRouteScrollPosition"), {
    positions:new Map(), useRef:()=>ref, useLocation:()=>location, useNavigationType:()=>navigation,
    useLayoutEffect:fn=>{ cleanup?.(); cleanup=fn(); },
    scrollBusJumpTo:position=>{ jumps.push(position); scroller.scrollTop=position; },
  });
  hook(scroller,true);
  scroller.scrollTop=917; events.get("scroll")();
  location={key:"uabb"}; hook(scroller,false);
  assert.deepEqual(jumps,[0],"loading must not clamp a saved position");
  hook(scroller,true);
  assert.equal(scroller.scrollTop,0);
  scroller.scrollTop=400; events.get("scroll")();
  hook(scroller,true);
  assert.equal(scroller.scrollTop,400,"same history entry/language does not jump");
  location={key:"tree"}; navigation="POP"; hook(scroller,true);
  assert.equal(scroller.scrollTop,917);
  location={key:"overlay",state:{imageParent:"tree"}}; navigation="PUSH";
  hook(scroller,true);
  assert.equal(scroller.scrollTop,917,"gallery preview shares the underlying work entry");
  location={key:"profile"};scroller.scrollTop=5822;
  hook(scroller,true,true);
  assert.equal(scroller.scrollTop,5822,"the live archive keeps its own scroll position on a tab switch");
  events.get("scroll")();
  location={key:"game"};hook(scroller,true);
  assert.equal(scroller.scrollTop,0);
  location={key:"profile"};navigation="POP";hook(scroller,true,true);
  assert.equal(scroller.scrollTop,5822,"Back from a project restores the profile chapter");
  cleanup(); assert.equal(events.size,0);
});

test("lightbox isolates background, contains both Tab directions and restores trigger without scrolling", () => {
  const docEvents=new Map(), windowEvents=new Map();
  let active, closed=0;
  class Element {
    constructor(parent=null) { this.parentElement=parent; this.children=[]; this.inert=false; this.isConnected=true; this.events=new Map(); parent?.children.push(this); }
    focus(options) { active=this; this.focusOptions=options; }
    contains(node) { return node===this || this.children.some(child=>child.contains(node)); }
    closest() { return this.inert ? this : this.parentElement?.closest() ?? null; }
    addEventListener(type,fn) { this.events.set(type,fn); }
    removeEventListener(type) { this.events.delete(type); }
  }
  const body=new Element(), background=new Element(body), branch=new Element(body), trigger=new Element(branch), root=new Element(branch), close=new Element(root);
  const preserved=new Element(body); preserved.inert=true;
  active=trigger;
  const refs=[], effects=[];
  const document={body,querySelector:()=>null,get activeElement(){return active;},addEventListener:(t,f)=>docEvents.set(t,f),removeEventListener:t=>docEvents.delete(t)};
  const render = vm.runInNewContext(component("scroll/ImageLightbox.tsx","ImageLightbox"), {
    React, bindImageGestures:()=>()=>{}, createPortal:child=>child, HTMLElement:Element, Node:Element, document,
    useState:value=>[value,()=>{}], useRef:value=>{const ref={current:value};refs.push(ref);return ref;},
    useEffect:fn=>effects.push(fn),useLayoutEffect:fn=>effects.push(fn),useCallback:fn=>fn,
    thumbnailFrame:()=>({transform:"scale(.4)",clipPath:"inset(0px)"}),getComputedStyle:()=>({transform:"scale(.7)",clipPath:"inset(0px)"}),
    window:{addEventListener:(t,f)=>windowEvents.set(t,f),removeEventListener:t=>windowEvents.delete(t)},
  });
  const attributes=new Map(), flights=[];
  const source={setAttribute:(key,value)=>attributes.set(key,value),removeAttribute:key=>attributes.delete(key)};
  const tree=render({src:"image.webp",source,alt:"Drawing",language:"en",onClose:()=>closed++});
  const stage=React.Children.toArray(tree.props.children).find(child=>child.type==="figure");
  assert.deepEqual(React.Children.toArray(stage.props.children).map(child=>child.type),["img"],"the drawing has no visible caption");
  refs[0].current=root; refs[1].current=close;
  refs[3].current={complete:true,naturalWidth:1000,parentElement:{},removeEventListener(){},
    animate(frames){const animation={frames,cancel(){this.cancelled=true;}};flights.push(animation);return animation;}};
  const cleanups=effects.map(fn=>fn());
  assert.equal(flights.length,1); assert.ok(attributes.has("data-lightbox-source"));
  assert.equal(active,close); assert.equal(background.inert,true); assert.equal(trigger.inert,true);
  for(const shiftKey of [false,true]) {
    let prevented=false;
    windowEvents.get("keydown")({key:"Tab",shiftKey,preventDefault(){prevented=true;},stopPropagation(){}});
    assert.equal(prevented,true); assert.equal(active,close);
  }
  const original=new Element(root);
  refs[2].current=original;
  for(const destination of [original,close]) {
    windowEvents.get("keydown")({key:"Tab",preventDefault(){},stopPropagation(){}});
    assert.equal(active,destination);
  }
  let stopped=false;
  let defaultPrevented=false;
  root.events.get("wheel")({preventDefault(){defaultPrevented=true;},stopPropagation(){stopped=true;}});
  assert.equal(stopped,true); assert.equal(defaultPrevented,true);
  windowEvents.get("keydown")({key:"Escape",preventDefault(){},stopPropagation(){}});
  assert.equal(closed,0); assert.equal(flights[0].cancelled,true);
  assert.equal(flights[1].frames[0].transform,"scale(.7)","interrupted entry closes from the displayed frame");
  flights[1].onfinish(); assert.equal(closed,1);
  cleanups.reverse().forEach(fn=>fn?.());
  assert.equal(attributes.size,0);
  assert.equal(background.inert,false); assert.equal(trigger.inert,false); assert.equal(preserved.inert,true);
  assert.equal(active,trigger); assert.equal(trigger.focusOptions.preventScroll,true);
  assert.equal(docEvents.size,0); assert.equal(windowEvents.size,0); assert.equal(root.events.size,0);
});

test("unmount releases both GSAP scroll axes without retaining a detached route", () => {
  const viewport = {isConnected:true}, old = {isConnected:false}, live = {isConnected:true};
  const entry = element => [element,{target:element,axis:"y"},{target:element,axis:"x"}];
  const registry = [...entry(viewport),...entry(old),...entry(live)];
  const release = vm.runInNewContext(component("scroll/scrollGsap.ts","releasePageScroller"), {
    ScrollTrigger: {core: {_scrollers: registry}},
  });
  release(live);
  assert.equal(registry.length,9);
  release(old);
  release(old);
  assert.deepEqual(registry,[...entry(viewport),...entry(live)]);
  assert.match(readSourceFile("scroll/useScrollTriggerRefresh.ts"),/releasePageScroller\(scroller\)/);
});
