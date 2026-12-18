import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { readFileSync } from "node:fs";
import { publicPath, readSourceFile } from "../helpers/projectPaths.mjs";
import { packCloud } from "../../vite.point-clouds.ts";
import { createProjection, resizeCloudImage } from "../../src/mobile/cloudProjection.ts";

test("an unchanged physical cloud size preserves the existing canvas and pixel data", () => {
  const writes = [];
  const context = {
    canvas: { set width(value) { writes.push(value); }, set height(value) { writes.push(value); } },
    createImageData: (width, height) => ({ width, height }),
  };
  const image = resizeCloudImage(context, undefined, 715.8, 540);
  assert.equal(resizeCloudImage(context, image, 716.2, 540.1), image);
  assert.deepEqual(writes, [716,540]);
  const rotated = resizeCloudImage(context, image, 540, 716);
  assert.notEqual(rotated, image);
  assert.deepEqual(writes, [716,540,540,716]);
});

// Execute the production layout policy with measured border-box fixtures.
// These tests exercise real source calculations; browser geometry is verified separately.
const source = readSourceFile("pages/MobileExperience.tsx");
const parsed = ts.createSourceFile("MobileExperience.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const selected = parsed.statements.filter((statement) =>
  ts.isFunctionDeclaration(statement) && statement.name?.text === "measureTerminalHeader",
);
const javascript = ts.transpileModule(selected.map((statement) => statement.getText(parsed)).join("\n"), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
}).outputText;
const apply = vm.runInNewContext(`${javascript}; measureTerminalHeader;`);

function createTerminal({ navHeight = 147.2, safeTop = 16, settingsHeight = 16 } = {}) {
  const properties = new Map();
  const number = (name, fallback = 0) => Number.parseFloat(properties.get(name) ?? String(fallback));
  const headerHeight = () => Math.max(number("--terminal-header-height", 82), safeTop + 8 + 1 + Math.max(number("--terminal-brand-height", 58), settingsHeight));
  const header = { getBoundingClientRect: () => ({ height: headerHeight() }) };
  const nav = { getBoundingClientRect: () => ({ height: navHeight }) };
  const root = {
    style: { setProperty: (name, value) => properties.set(name, value), getPropertyValue: (name) => properties.get(name) ?? "" },
    querySelector: (selector) => selector === ".mobile-terminal-header" ? header : selector === ".mobile-terminal-nav" ? nav : null,
  };
  return { root, number, headerHeight, setNavHeight: (next) => { navHeight = next; } };
}

for (const language of ["en", "zh"]) {
  for (const theme of ["light", "dark"]) {
    test(`terminal shell clears measured navigation in ${language}/${theme} at every scroll position`, () => {
      const fixture = createTerminal({ navHeight: language === "zh" ? 156.8 : 147.2 });
      for (const scrollTop of [0, 9, 18, 27, 36, 120, 18, 0]) {
        apply(fixture.root, scrollTop);
        const navTop = fixture.number("--terminal-nav-top") + fixture.number("--terminal-nav-scroll-y");
        assert.ok(navTop >= fixture.headerHeight(), `navigation overlaps header at ${scrollTop}`);
        const navHeight = language === "zh" ? 156.8 : 147.2;
        assert.ok(fixture.number("--terminal-shell-top") >= navTop + navHeight, `shell overlaps navigation at ${scrollTop}`);
      }
    });
  }
}

test("safe-area and font/row reflow change the shell boundary without changing the scroll owner", () => {
  for (const safeTop of [16, 47, 59]) {
    const fixture = createTerminal({ safeTop });
    apply(fixture.root, 0);
    fixture.setNavHeight(191.5);
    apply(fixture.root, 0);
    assert.equal(fixture.number("--terminal-shell-top"), fixture.headerHeight() + 191.5);
    apply(fixture.root, 36);
    assert.equal(fixture.number("--terminal-shell-top"), fixture.headerHeight() + 191.5);
  }
});

test("the header remains fully expanded and the content scrolls one-to-one", () => {
  const fixture = createTerminal();
  apply(fixture.root, 0);
  const expandedTop = fixture.number("--terminal-shell-top");
  for (const scrollTop of [9, 18, 36, 120]) {
    apply(fixture.root, scrollTop);
    const documentTop = fixture.number("--terminal-shell-top") - scrollTop + fixture.number("--terminal-content-scroll-y");
    assert.equal(documentTop, expandedTop - scrollTop);
  }
});

const component = parsed.statements.find((statement) => ts.isFunctionDeclaration(statement) && statement.name?.text === "MobileExperience");
const layoutEffect = component.body.statements.find((statement) => ts.isExpressionStatement(statement)
  && ts.isCallExpression(statement.expression) && statement.expression.expression.getText(parsed) === "useLayoutEffect");

test("layout ownership measures before paint, tracks chrome reflow, and disconnects on cleanup", () => {
  assert.ok(layoutEffect, "terminal chrome must be measured in a layout effect before paint");
  const fixture = createTerminal();
  const shell = { scrollTop: 0 };
  let cleanup;
  let observer;
  const effectScript = ts.transpileModule(layoutEffect.getText(parsed), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(`${javascript}\n${effectScript}`, {
    booting: false,
    selectedProject: null,
    language: "en",
    fontStatus: "ready",
    terminalRootRef: { current: fixture.root },
    terminalShellRef: { current: shell },
    useLayoutEffect: (effect) => { cleanup = effect(); },
    ResizeObserver: class {
      observed = [];
      disconnected = false;
      constructor(callback) { this.callback = callback; observer = this; }
      observe(element, options) {
        assert.equal(options.box, "border-box", "include safe-area and detail padding in the measured navigation");
        this.observed.push(element);
      }
      disconnect() { this.disconnected = true; }
    },
  });
  assert.equal(observer.observed.length, 2);
  assert.equal(fixture.number("--terminal-shell-top"), fixture.headerHeight() + 147.2);
  fixture.setNavHeight(177.5);
  observer.callback();
  assert.equal(fixture.number("--terminal-shell-top"), fixture.headerHeight() + 177.5);
  shell.scrollTop = 36;
  observer.callback();
  assert.equal(fixture.number("--terminal-shell-top"), fixture.headerHeight() + 177.5);
  cleanup();
  assert.equal(observer.disconnected, true);
});

test("switching from a detail to an index remeasures the new header before restoring near-bottom scroll", () => {
  assert.match(source, /<header key=\{selectedProject \? "detail" : "index"\}/);
  assert.match(source, /\[booting, language, fontStatus, selectedProject\]/);
  assert.match(source, /shell\.scrollTop = restore;/);
  assert.doesNotMatch(source, /HEADER_COLLAPSE|terminalCollapse|--terminal-space-size/);
});

test("the home cycle visits each project, and scatter preserves its endpoints", async () => {
  const { shuffledCycle, fly, turn, flightMs, holdMs, makeWake, strands, samples, weave } =
    await import("../../src/mobile/pointChoreography.ts");
  const { generatedExhibitLabels } = await import("../../src/generated/exhibitLabels.generated.ts");
  const keys = Object.keys(generatedExhibitLabels);
  const deck = shuffledCycle(keys, keys[0], () => .999);
  assert.notEqual(deck[0], keys[0]);
  assert.deepEqual([...deck].sort(), keys.sort());
  assert.equal(holdMs, 5000);
  assert.equal(flightMs, 1500);
  assert.equal(turn, Math.PI/6);
  const a = new Float32Array(strands*samples*4), b = a.slice(), output = a.slice();
  weave(a, 0, 0, 1.3); weave(b, 1, 2, 1.3);
  assert.notDeepEqual(a,b);
  fly(output,a,b,0); assert.deepEqual(output,a);
  fly(output,a,b,.5); assert.ok(output.every(Number.isFinite)); assert.notDeepEqual(output,b);
  fly(output,a,b,1); assert.deepEqual(output,b);
  const brush = makeWake(1);
  brush.push(100,80,42);
  brush.step(.03).velocity[0] = 150;
  brush.release();
  assert.ok(brush.step(.03).offset[0]>1);
  for(let i=0;i<40;i++) brush.step(.03);
  assert.ok(Math.abs(brush.step(.03).offset[0])<.02);
});

test("rotating Sky Village, the Moyu fishing boat or the city keeps every point inside narrow and landscape canvases", async () => {
  const { views } = await import("../../src/mobile/cloudSource.ts");
  for(const id of ["arch_sky_village", "game_shenzhen_waters", "arch_mongolia_new_city"]) {
    const [yaw, pitch] = views[id];
    const bytes=packCloud(readFileSync(publicPath("particles",id+".particles.bin")),"work");
    const samples=new Int16Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/2);
    for(const [w,h] of [[288,254],[650,192]]) {
      const paint=createProjection(samples,w,h,yaw,pitch,"model");
      const pixels=new Uint32Array(w*h);
      for(let step=0;step<12;step++){
        const dark=step%2===1;
        const ink=dark?0xf4f4ef:0x101010, accent=dark?0x4f8cff:0xd95420;
        paint(pixels,yaw+step*Math.PI/6,1,ink,accent);
        let count=0;
        for(let i=0;i<pixels.length;i++)if(pixels[i]>>>24) {
          const x=i%w,y=Math.floor(i/w);
          if(x<3||y<3||x>=w-3||y>=h-3)assert.fail(id+" hit the viewport edge at rotation "+step);
          count++;
        }
        assert.ok(count>700,id+" vanished at rotation "+step);
      }
    }
  }
});

test("photo relief uses dark marks on the light theme and reverses the halftone on dark backgrounds", () => {
  const points=new Int16Array([-24000,0,0,0,24000,0,0,32767,-24000,16000,0,0,24000,16000,0,32767]);
  const pixels=new Uint32Array(200*140);
  const print=createProjection(points,200,140,0,0,"photograph");
  for(const ink of [0x101010,0xfafafa]){
    print(pixels,0,1,ink,0x4f8cff);
    let count=0;
    for(let i=0;i<pixels.length;i++)if(pixels[i]>>>24){
      assert.equal(i%200>100,ink===0xfafafa);
      count++;
    }
    assert.ok(count>0);
  }
});
