import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const harness = resolve(repoRoot, "scripts/measure-space-browser-performance.mjs");
const harnessUrl = pathToFileURL(harness).href;

test("browser performance harness is explicitly wired but kept outside release gates", () => {
  const scripts = JSON.parse(readFileSync(resolve(repoRoot, "package.json"), "utf8")).scripts;
  const source = readFileSync(harness, "utf8");
  assert(existsSync(harness), "scripts/measure-space-browser-performance.mjs must exist");
  assert.equal(
    scripts["performance:browser"],
    "node scripts/measure-space-browser-performance.mjs",
  );
  assert.equal(
    scripts["test:browser-baseline"],
    "node --test apps/web/tests/performance/browser-baseline.test.mjs",
  );
  assert.doesNotMatch(scripts["verify:quick"], /performance:browser/);
  assert.doesNotMatch(scripts["verify:release"], /performance:browser/);
  assert.match(source, /type === "mobile"[\s\S]*?hasTouch:\s*true/);
  assert.match(source, /type === "mobile"[\s\S]*?isMobile:\s*true/);
  assert.match(source, /repeatedWorkReturnViaUi/);
  assert.doesNotMatch(source, /history\.pushState|navigateSpa\(/, "Performance probes must use real navigation controls");
  assert.match(source, /--source-git-head/);
});

test("sample summaries use median, range, and nearest-rank p95 without hiding dispersion", async () => {
  const { summarizeNumbers } = await import(harnessUrl);
  assert.deepEqual(summarizeNumbers([40, 10, 30, 20]), {
    count: 4,
    min: 10,
    max: 40,
    median: 25,
    p95: 40,
  });
  assert.deepEqual(summarizeNumbers([12, 11, 10]), {
    count: 3,
    min: 10,
    max: 12,
    median: 11,
    p95: 12,
  });
  assert.equal(summarizeNumbers([]), null);
});

test("request classification distinguishes all 3D, pre-Enter, and persistent core costs", async () => {
  const { classifyRequestUrl } = await import(harnessUrl);
  assert.deepEqual(classifyRequestUrl("http://localhost/assets/rapier-vendor-abc.js"), {
    threeDimensional: true,
    preEnterForbidden: true,
    persistentCore: true,
  });
  assert.deepEqual(classifyRequestUrl("http://localhost/models/space_main.glb"), {
    threeDimensional: true,
    preEnterForbidden: true,
    persistentCore: true,
  });
  assert.deepEqual(classifyRequestUrl("http://localhost/exhibits/a/focus_a.glb"), {
    threeDimensional: true,
    preEnterForbidden: true,
    persistentCore: false,
  });
  assert.deepEqual(classifyRequestUrl("http://localhost/exhibits/a/img/1.webp"), {
    threeDimensional: false,
    preEnterForbidden: false,
    persistentCore: false,
  });
});

test("hard-gate evaluation reports exact violating URLs and route re-request deltas", async () => {
  const { evaluateHardGates } = await import(harnessUrl);
  assert.deepEqual(
    evaluateHardGates({
      mobileSamples: [{ threeDimensionalUrls: [] }],
      coldContentSamples: [{ threeDimensionalUrls: ["/assets/three-vendor.js"] }],
      lobbySamples: [{ preEnterForbiddenUrls: [] }],
      routeSamples: [{ persistentCoreReRequestCount: 1 }],
    }),
    {
      unrelated3dRequestsZero: {
        pass: false,
        violations: ["/assets/three-vendor.js"],
      },
      desktopLobbyPreEnterForbiddenZero: { pass: true, violations: [] },
      routeReturnCoreReRequestsZero: { pass: false, observed: 1 },
    },
  );
});

test("STUDIO shares only its desk and renderer, never gallery physics, old renderers or the other platform", async () => {
  const { evaluateHardGates, classifyRequestUrl } = await import(harnessUrl);
  const run = (desktop, mobile = [], route = "/works/arch_treehabitat") => evaluateHardGates({
    mobileSamples: [{ threeDimensionalUrls: mobile }],
    coldContentSamples: [{ route, threeDimensionalUrls: desktop }],
    lobbySamples: [], routeSamples: [],
  }).unrelated3dRequestsZero;
  for (const base of ["http://localhost", "https://example.com/lizzardkevin-space"]) {
    const desktop = base + "/studio/index.html";
    const touch = base + "/studio/touch.html";
    const core = base + "/assets/three-core-vendor-A5.js";
    const models = ["desk.glb.gz?v=42", "desk.bin", "desk.glb.bin#v"].map(name => base + "/studio/" + name);
    const handheld = base + "/studio/touch.bin?v=2";
    for (const url of [desktop, touch, handheld, ...models]) {
      assert.deepEqual(classifyRequestUrl(url), {
        threeDimensional: true, preEnterForbidden: true, persistentCore: false,
      }, url);
    }
    const legal = [core, ...models];
    assert.deepEqual(run([handheld], [models[1]]).violations, [models[1],handheld]);
    for (const path of ["/#studio", "/works", "/works/arch_treehabitat", "/profile", "/devstories"]) {
      assert.equal(run([desktop, ...legal], [touch, core, handheld], path).pass, true, path);
    }
    const wrong = ["/particles/profile/scene.bin", "/particles/arch_sky_village.particles.bin",
      "/assets/ParticlePointsRenderer-abc.js", "/assets/WorkParticleHost-ab.js",
      "/assets/ArchiveHub-abc.js", "/assets/WorkDetailPage-abc.js", "/assets/WorksIndex-ab.js",
      "/assets/ParticleCalibratorPage-a.js", "/local-machine.html", "/models/space_main.glb",
      "/assets/rapier-vendor-abc.js", "/assets/SpaceHost-abc.js", "/draco/draco_decoder.wasm",
      "/volumes/arch_treehabitat.bin"].map(path => base + path);
    for (const url of wrong) {
      assert.equal(classifyRequestUrl(url).threeDimensional, true, url);
      assert.equal(classifyRequestUrl(url).preEnterForbidden, true, url);
    }
    assert.deepEqual(run(wrong, wrong).violations, wrong);
    assert.deepEqual(run([touch], [desktop]).violations, [desktop, touch]);
    assert.deepEqual(run([base + "/assets/touch-x.js"], [base + "/assets/studio-x.js"]).violations,
      [base + "/assets/studio-x.js", base + "/assets/touch-x.js"]);
    assert.equal(classifyRequestUrl(core).preEnterForbidden, false);
    assert.equal(classifyRequestUrl(base + "/audio/space-gallery.mp3?v=1").preEnterForbidden, true);
    assert.equal(classifyRequestUrl(base + "/?next=/studio/index.html").preEnterForbidden, false);
  }
});

test("a remounted canvas, failed UI return or retired asset in the gallery journey fails the gates", async () => {
  const { evaluateHardGates } = await import(harnessUrl);
  const run = sample => evaluateHardGates({
    mobileSamples: [], coldContentSamples: [], lobbySamples: [], routeSamples: [sample],
  });
  assert.equal(run({ canvasPreserved: false }).routeReturnCoreReRequestsZero.pass, false);
  assert.equal(run({ repeatedWorkReturnViaUi: false }).routeReturnCoreReRequestsZero.pass, false);
  const urls = ["/assets/ArchiveHub-bad.js", "/studio/touch.html"];
  const finalNetwork = { threeDimensionalUrls: ["/studio/index.html", "/models/space_main.glb", ...urls] };
  assert.deepEqual(run({ finalNetwork }).unrelated3dRequestsZero.violations, urls);
});

test("scenario metric summaries retain nested measurements and ignore unavailable values", async () => {
  const { summarizeMetric } = await import(harnessUrl);
  const samples = [
    { network: { encodedBytes: 100 } },
    { network: { encodedBytes: 300 } },
    { network: { encodedBytes: null } },
    { network: { encodedBytes: 200 } },
  ];
  assert.deepEqual(summarizeMetric(samples, "network.encodedBytes"), {
    count: 3,
    min: 100,
    max: 300,
    median: 200,
    p95: 300,
  });
  assert.equal(summarizeMetric(samples, "gpu.bytes"), null);
});

test("shipping asset comparison ignores build chunks but rejects byte or hash drift", async () => {
  const { compareShippingAssets } = await import(harnessUrl);
  const baseline = { assets: [
    { path: "apps/web/public/a.glb", shipping: true, bytes: 10, sha256: "aaa" },
    { path: "BlenderFile/a.blend", shipping: false, bytes: 20, sha256: "bbb" },
  ] };
  assert.deepEqual(compareShippingAssets(baseline, baseline), { pass: true, violations: [] });
  assert.deepEqual(
    compareShippingAssets(baseline, { assets: [
      { path: "apps/web/public/a.glb", shipping: true, bytes: 11, sha256: "ccc" },
    ] }),
    { pass: false, violations: ["apps/web/public/a.glb"] },
  );
});

test("selected-work transfer classification includes the current volume, images and historical cache paths", async () => {
  const { isSelectedWorkRequest, classifyRequestUrl } = await import(harnessUrl);
  for (const base of ["http://localhost", "https://example.com/lizzardkevin-space"]) {
    for (const path of ["/volumes/arch_treehabitat.bin?v=1", "/particles/arch_treehabitat.particles.bin?v=1", "/exhibits/arch_treehabitat/content.json", "/exhibits/arch_treehabitat/img/1.webp", "/exhibits/arch_treehabitat/focus_tree.glb"]) {
      assert.equal(isSelectedWorkRequest(`${base}${path}`), true, path);
    }
    assert.equal(isSelectedWorkRequest(`${base}/particles/arch_uabb.particles.bin`), false);
    assert.equal(isSelectedWorkRequest(`${base}/particles/arch_treehabitat.particles.bin.other`), false);
    assert.deepEqual(classifyRequestUrl(`${base}/particles/arch_treehabitat.particles.bin`), {
      threeDimensional: true, preEnterForbidden: true, persistentCore: false,
    });
  }
});

test("both journeys wait for the live player and use public route and return controls", () => {
  const source = readFileSync(harness, "utf8");
  for (const selector of ['.mobile-studio[data-page="work"]', '.studio-stage[data-phase="live"]',
    '.media-drawer[data-mode="open"] [data-project="arch_treehabitat"]', '.projection-frame img',
    '.mobile-studio[data-page="journal"]', '.start-lobby__enter[data-room="space"]',
    '.machine-room[data-stage="active"]', '#works-menu[open]', '.studio-enlarge[data-project="arch_treehabitat"]',
    '#space-canvas canvas', 'studio/index.html', 'studio/touch.html']) {
    assert.ok(source.includes(selector), "Missing current runtime selector or entry " + selector);
  }
  assert.doesNotMatch(source, /data-work-particle-state|\.ark-hub|#work-hero|#work-gallery|\.ark-top|focus-overlay|\.nth\(/);
  assert.equal(source.match(/await project\(\)/g)?.length, 2);
  assert.equal(source.match(/await returnToGallery\(\)/g)?.length, 3);
  assert.match(source, /name: \/\^STUDIO\$/);
  assert.match(source, /name: \/\^SPACE\$/);
  assert.match(source, /studio: "\/#studio"/);
  assert.match(source, /directory: "\/works"/);
  assert.match(source, /await openContent\(audit.page, baseUrl, path\)/);
});

test("split Three core vendor chunks count as desktop 3D traffic", async () => {
  const { classifyRequestUrl } = await import(harnessUrl);
  assert.equal(classifyRequestUrl("https://example.com/lizzardkevin-space/assets/three-core-vendor-abc123.js").threeDimensional, true);
});

test("projection readiness waits for the selected work in an active room or an explicit failure", async () => {
  const { readWorkParticleState, waitForWorkParticleState } = await import(harnessUrl);
  const previousDocument = globalThis.document;
  let active = false, ready = false, failed = false;
  globalThis.document = { querySelector: selector => {
    if (selector.includes('"failed"')) return failed;
    if (selector.includes('"active"')) return active;
    return selector.includes('[data-project="arch_treehabitat"]') && ready;
  } };
  try {
    assert.equal(readWorkParticleState(), null);
    active = true;
    assert.equal(readWorkParticleState(), null);
    let resolveSignal;
    const signal = new Promise((resolve) => { resolveSignal = resolve; });
    let completed = false;
    const waiting = waitForWorkParticleState({
      async waitForFunction(predicate, argument, options) {
        assert.equal(argument, null);
        assert.equal(options.timeout, 90_000);
        assert.equal(predicate(), null);
        await signal;
        return { jsonValue: async () => predicate() };
      },
    }).then((state) => { completed = true; return state; });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(completed, false, "an active room alone does not imply projection readiness");
    ready = true;
    resolveSignal();
    assert.equal(await waiting, "ready");
    ready = false;
    failed = true;
    assert.equal(readWorkParticleState(), "failed");
  } finally {
    globalThis.document = previousDocument;
  }
});
