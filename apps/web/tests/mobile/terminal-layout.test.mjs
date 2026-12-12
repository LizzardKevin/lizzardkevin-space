import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { readFileSync } from "node:fs";
import { publicPath, readSourceFile } from "../helpers/projectPaths.mjs";
import { packCloud } from "../../vite.point-clouds.ts";
import { createProjection } from "../../src/mobile/cloudProjection.ts";

// Execute the production layout policy with measured border-box fixtures.
// These tests exercise real source calculations; browser geometry is verified separately.
const source = readSourceFile("pages/MobileExperience.tsx");
const parsed = ts.createSourceFile("MobileExperience.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const selected = parsed.statements.filter((statement) =>
  ts.isVariableStatement(statement)
    ? statement.declarationList.declarations.every((declaration) => ts.isIdentifier(declaration.name) && /^(?:HEADER_COLLAPSE|SPACE_INLINE|SHELL_COLLAPSE|NAV_COLLAPSE|terminalExpanded)/.test(declaration.name.text))
    : ts.isFunctionDeclaration(statement) && statement.name?.text === "applyTerminalScrollState",
);
const javascript = ts.transpileModule(selected.map((statement) => statement.getText(parsed)).join("\n"), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
}).outputText;
const apply = vm.runInNewContext(`${javascript}; applyTerminalScrollState;`);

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
    test(`terminal shell clears measured navigation in ${language}/${theme} at every collapse state`, () => {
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

test("collapse compensates the actual header shrink while document scroll remains one-to-one", () => {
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
  assert.match(source, /applyTerminalScrollState\(terminalRootRef\.current, restore\);\s*shell\.scrollTop = restore;/);
});

test("rotating the studio, boat or city keeps every point inside narrow and landscape canvases", () => {
  for(const [id,yaw,pitch] of [["arch_storyline_studio",1.85,.21],["game_shenzhen_waters",-.54,.34],["arch_mongolia_new_city",-.52,.48]]) {
    const bytes=packCloud(readFileSync(publicPath("particles",id+".particles.bin")),"work");
    const samples=new Int16Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/2);
    for(const [w,h] of [[288,254],[650,192]]) {
      const paint=createProjection(samples,w,h,yaw,pitch,"model");
      const pixels=new Uint32Array(w*h);
      for(let step=0;step<12;step++){
        const dark=step%2===1;
        const ink=dark?0xf4f4ef:0x101010, accent=dark?0x4f8cff:0xd95420;
        paint(pixels,yaw+step*Math.PI/6,step*.5,1,ink,accent);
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
    print(pixels,0,0,1,ink,0x4f8cff);
    let count=0;
    for(let i=0;i<pixels.length;i++)if(pixels[i]>>>24){
      assert.equal(i%200>100,ink===0xfafafa);
      count++;
    }
    assert.ok(count>0);
  }
});
