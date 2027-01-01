import { localPointerLock } from "../apps/web/tests/helpers/localPointerLock.mjs";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { cpus, freemem, platform, release, totalmem } from "node:os";

// Match paths, never query strings. The lobby renders its own Three title.
const RETIRED = /\/(?:local-machine\.html$|particles\/|assets\/(?:ArchiveHub|WorksIndex|WorkDetailPage|WorkParticleHost|ParticlePointsRenderer|ParticleCalibratorPage|ScrollPageShell|ProfileParticles|PocketCloud|lenis|gsap)(?:[-.]))/i;
const STUDIO_ENTRY = /\/studio\/(?:index|touch)\.html$/i;
const STUDIO_MODEL = /\/studio\/(?:desk\.(?:glb\.gz|glb\.bin|bin)|touch\.bin)$/i;
const STUDIO_CHUNK = /\/assets\/(?:studio|touch)-[\w-]+\.js$/i;
const THREE_CORE = /\/assets\/three-core-vendor-[\w-]+\.js$/i;
const GALLERY = /(?:rapier|SpaceHost|draco|\.wasm$|\.glb(?:\.gz)?$|\/volumes\/|\/models\/|\/clouds\/)/i;
const PERSISTENT_CORE_REQUEST = /(?:rapier-vendor|\/space_[^/]*\.glb(?:\.gz)?$|draco|\.wasm$)/i;
const SELECTED_WORK_REQUEST = /\/(?:exhibits\/arch_treehabitat\/(?:focus_|img\/|content\.json$)|particles\/arch_treehabitat\.particles\.bin$|volumes\/arch_treehabitat\.bin$|covers\/arch_treehabitat\.)/i;
const pathOf = url => new URL(url, "http://localhost").pathname;
const DEFAULT_OUTPUT = "docs/performance/space-browser-baseline.json";
const PERF_INIT = () => {
  const state = {
    cls: 0,
    lcp: null,
    longTaskBlockingMs: 0,
    longTaskCount: 0,
  };
  window.addEventListener("studio-select", event => { state.selection = event.detail; });
  Object.defineProperty(window, "__spacePerf", { value: state, configurable: false });
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        state.lcp = {
          duration: entry.duration,
          element: entry.element?.tagName ?? null,
          renderTime: entry.renderTime,
          size: entry.size,
          startTime: entry.startTime,
          url: entry.url ?? null,
        };
      }
    }).observe({ type: "largest-contentful-paint", buffered: true });
  } catch {}
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (!entry.hadRecentInput) state.cls += entry.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
  } catch {}
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        state.longTaskCount += 1;
        state.longTaskBlockingMs += Math.max(0, entry.duration - 50);
      }
    }).observe({ type: "longtask", buffered: true });
  } catch {}
};

export function summarizeNumbers(values) {
  const sorted = values.filter(Number.isFinite).toSorted((left, right) => left - right);
  if (sorted.length === 0) return null;
  const middle = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
  const p95Index = Math.max(0, Math.ceil(sorted.length * 0.95) - 1);
  return {
    count: sorted.length,
    min: sorted[0],
    max: sorted.at(-1),
    median,
    p95: sorted[p95Index],
  };
}

export function summarizeMetric(samples, path) {
  const keys = path.split(".");
  const values = samples.map((sample) => keys.reduce(
    (value, key) => value == null ? undefined : value[key],
    sample,
  ));
  return summarizeNumbers(values);
}

// Preserve the exported probe and report fields for existing baseline consumers.
// Wait for the selected work's projection and the room to be ready together.
export function readWorkParticleState() {
  if (document.querySelector('.machine-room[data-stage="failed"]')) return "failed";
  if (document.querySelector('.machine-room[data-stage="active"]') &&
      document.querySelector('.studio-enlarge[data-project="arch_treehabitat"]')) return "ready";
  return null;
}

export async function waitForWorkParticleState(page) {
  const state = await page.waitForFunction(readWorkParticleState, null, { timeout: 90_000 });
  return state.jsonValue();
}

export function isSelectedWorkRequest(url) {
  return SELECTED_WORK_REQUEST.test(pathOf(url));
}

export function classifyRequestUrl(url) {
  const path = pathOf(url);
  const heavy = RETIRED.test(path) || STUDIO_ENTRY.test(path) || STUDIO_MODEL.test(path)
    || STUDIO_CHUNK.test(path) || GALLERY.test(path);
  return {
    threeDimensional: heavy || /(?:three(?:-core)?-vendor|SpacePage)/i.test(path),
    preEnterForbidden: heavy || /\/audio\/.*\.(?:wav|mp3|ogg|m4a)$/i.test(path),
    persistentCore: PERSISTENT_CORE_REQUEST.test(path),
  };
}

function unrelatedStudioRequests(sample, touch) {
  const urls = sample.threeDimensionalUrls ?? [];
  const entry = touch ? "/studio/touch.html" : "/studio/index.html";
  const bundle = touch ? "/assets/touch-" : "/assets/studio-";
  return urls.filter(url => {
    const path = pathOf(url);
    if (STUDIO_MODEL.test(path)) return path.endsWith("/studio/touch.bin") !== touch;
    if (path.endsWith(entry) || THREE_CORE.test(path)) return false;
    return !(STUDIO_CHUNK.test(path) && path.includes(bundle));
  });
}

export function evaluateHardGates({
  mobileSamples,
  coldContentSamples,
  lobbySamples,
  routeSamples,
}) {
  const threeDimensionalViolations = [
    ...mobileSamples.flatMap(sample => unrelatedStudioRequests(sample, true)),
    ...coldContentSamples.flatMap(sample => unrelatedStudioRequests(sample, false)),
    ...routeSamples.flatMap(sample => (sample.finalNetwork?.threeDimensionalUrls ?? [])
      .filter(url => RETIRED.test(pathOf(url)) || /\/(?:studio\/touch\.html$|assets\/touch-[\w-]+\.js$)/i.test(pathOf(url)))),
  ];
  const preEnterViolations = lobbySamples.flatMap(
    (sample) => sample.preEnterForbiddenUrls ?? [],
  );
  const routeReRequests = routeSamples.reduce(
    (total, sample) => total + (sample.persistentCoreReRequestCount ?? 0),
    0,
  );
  return {
    unrelated3dRequestsZero: {
      pass: threeDimensionalViolations.length === 0,
      violations: [...new Set(threeDimensionalViolations)],
    },
    desktopLobbyPreEnterForbiddenZero: {
      pass: preEnterViolations.length === 0,
      violations: [...new Set(preEnterViolations)],
    },
    routeReturnCoreReRequestsZero: {
      pass: routeReRequests === 0 && routeSamples.every(sample =>
        sample.canvasPreserved !== false && sample.repeatedWorkReturnViaUi !== false),
      observed: routeReRequests,
    },
  };
}

export function compareShippingAssets(baseline, candidate) {
  const select = (inventory) => new Map(
    inventory.assets
      .filter((asset) => asset.shipping)
      .map((asset) => [asset.path, `${asset.bytes}:${asset.sha256}`]),
  );
  const left = select(baseline);
  const right = select(candidate);
  const paths = [...new Set([...left.keys(), ...right.keys()])].toSorted();
  const violations = paths.filter((path) => left.get(path) !== right.get(path));
  return { pass: violations.length === 0, violations };
}

function parseArgs(args) {
  const options = {
    baseUrl: "http://127.0.0.1:4173",
    output: DEFAULT_OUTPUT,
    playwrightModule: process.env.SPACE_PLAYWRIGHT_MODULE ?? "",
    samples: 3,
    sourceGitHead: null,
  };
  for (let index = 0; index < args.length; index += 1) {
    const flag = args[index];
    const value = args[index + 1];
    if (flag === "--base-url" && value) options.baseUrl = value.replace(/\/$/, "");
    else if (flag === "--output" && value) options.output = value;
    else if (flag === "--playwright-module" && value) options.playwrightModule = value;
    else if (flag === "--samples" && value) options.samples = Number.parseInt(value, 10);
    else if (flag === "--source-git-head" && value) options.sourceGitHead = value;
    else throw new Error(`Unknown or incomplete argument: ${flag}`);
    index += 1;
  }
  if (!Number.isInteger(options.samples) || options.samples < 3) {
    throw new Error("--samples must be an integer >= 3");
  }
  if (!options.playwrightModule) {
    throw new Error("Pass --playwright-module or set SPACE_PLAYWRIGHT_MODULE to the installed Playwright package directory.");
  }
  options.sourceGitHead ??= git(["rev-parse", "HEAD"]);
  return options;
}

function loadPlaywright(modulePath) {
  const require = createRequire(import.meta.url);
  const playwright = require(resolve(modulePath));
  const packageJson = JSON.parse(readFileSync(resolve(modulePath, "package.json"), "utf8"));
  return { ...playwright, playwrightVersion: packageJson.version };
}

function round(value, digits = 3) {
  return Number.isFinite(value) ? Number(value.toFixed(digits)) : value;
}

function unique(values) {
  return [...new Set(values)];
}

async function createAudit(context, cacheDisabled) {
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  const requests = new Map();
  // The isolated player may have its own CDP target. Playwright's page
  // request stream covers child frames without counting a request twice.
  const requestedUrls = [];
  page.on("request", request => {
    const url = request.url();
    if (/^https?:/i.test(url)) requestedUrls.push(url);
  });
  const consoleMessages = [];
  const rendererMessages = [];
  const pageErrors = [];
  let sequence = 0;
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled });
  await cdp.send("Performance.enable");

  cdp.on("Network.requestWillBeSent", (event) => {
    const url = event.request.url;
    if (!/^https?:/i.test(url)) return;
    requests.set(event.requestId, {
      cache: false,
      cacheControl: null,
      contentEncoding: null,
      encodedBytes: 0,
      etag: null,
      mimeType: null,
      sequence: sequence++,
      status: null,
      type: event.type ?? null,
      url,
    });
  });
  cdp.on("Network.requestServedFromCache", ({ requestId }) => {
    const request = requests.get(requestId);
    if (request) request.cache = true;
  });
  cdp.on("Network.responseReceived", ({ requestId, response, type }) => {
    const request = requests.get(requestId);
    if (!request) return;
    const headers = Object.fromEntries(
      Object.entries(response.headers ?? {}).map(([key, value]) => [key.toLowerCase(), String(value)]),
    );
    request.cache ||= Boolean(response.fromDiskCache || response.fromServiceWorker || response.fromPrefetchCache);
    request.cacheControl = headers["cache-control"] ?? null;
    request.contentEncoding = headers["content-encoding"] ?? null;
    request.etag = headers.etag ?? null;
    request.mimeType = response.mimeType ?? null;
    request.status = response.status;
    request.type = type ?? request.type;
  });
  cdp.on("Network.loadingFinished", ({ requestId, encodedDataLength }) => {
    const request = requests.get(requestId);
    if (request) request.encodedBytes = encodedDataLength;
  });
  page.on("console", (message) => {
    const text = message.text();
    if (text.includes("[Renderer]")) rendererMessages.push(text);
    if (["warning", "error"].includes(message.type())) {
      consoleMessages.push(`${message.type()}: ${text}`);
    }
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));

  return {
    cdp,
    page,
    consoleMessages,
    pageErrors,
    rendererMessages,
    snapshot: async () => {
      await page.waitForTimeout(50);
      const resource = await page.evaluate(() => {
        const resources = performance.getEntriesByType("resource");
        return {
          decodedBodyBytes: resources.reduce((total, entry) => total + (entry.decodedBodySize ?? 0), 0),
          encodedBodyBytes: resources.reduce((total, entry) => total + (entry.encodedBodySize ?? 0), 0),
          transferBytes: resources.reduce((total, entry) => total + (entry.transferSize ?? 0), 0),
        };
      });
      const entries = [...requests.values()].toSorted((left, right) => left.sequence - right.sequence);
      const urls = requestedUrls.slice();
      return {
        cacheHitCount: entries.filter((request) => request.cache).length,
        decodedBodyBytes: resource.decodedBodyBytes,
        encodedBodyBytes: resource.encodedBodyBytes,
        encodedBytes: round(entries.reduce((total, request) => total + request.encodedBytes, 0)),
        requestCount: urls.length,
        transferBytes: resource.transferBytes,
        threeDimensionalUrls: unique(urls.filter((url) => classifyRequestUrl(url).threeDimensional)),
        preEnterForbiddenUrls: unique(urls.filter((url) => classifyRequestUrl(url).preEnterForbidden)),
        persistentCoreUrls: urls.filter((url) => classifyRequestUrl(url).persistentCore),
        selectedWorkUrls: urls.filter(isSelectedWorkRequest),
      };
    },
  };
}

async function waitForNetworkIdle(page, timeout = 10_000) {
  try {
    await page.waitForLoadState("networkidle", { timeout });
  } catch {}
}

async function readPageMetrics(audit) {
  const browserMetrics = await audit.page.evaluate(() => {
    const navigation = performance.getEntriesByType("navigation")[0];
    const paints = Object.fromEntries(
      performance.getEntriesByType("paint").map((entry) => [entry.name, entry.startTime]),
    );
    const state = window.__spacePerf ?? {};
    const memory = performance.memory;
    return {
      cls: state.cls ?? null,
      domContentLoadedMs: navigation?.domContentLoadedEventEnd ?? null,
      fcpMs: paints["first-contentful-paint"] ?? null,
      firstPaintMs: paints["first-paint"] ?? null,
      jsHeap: memory ? {
        jsHeapSizeLimit: memory.jsHeapSizeLimit,
        totalJSHeapBytes: memory.totalJSHeapSize,
        usedJSHeapBytes: memory.usedJSHeapSize,
      } : null,
      lcpMs: state.lcp?.startTime ?? null,
      lcp: state.lcp ?? null,
      loadEventMs: navigation?.loadEventEnd ?? null,
      longTaskBlockingMs: state.longTaskBlockingMs ?? null,
      longTaskCount: state.longTaskCount ?? null,
    };
  });
  const cdpMetrics = Object.fromEntries(
    (await audit.cdp.send("Performance.getMetrics")).metrics.map(({ name, value }) => [name, value]),
  );
  return {
    ...browserMetrics,
    cdp: {
      documents: cdpMetrics.Documents ?? null,
      jsEventListeners: cdpMetrics.JSEventListeners ?? null,
      jsHeapTotalBytes: cdpMetrics.JSHeapTotalSize ?? null,
      jsHeapUsedBytes: cdpMetrics.JSHeapUsedSize ?? null,
      layoutCount: cdpMetrics.LayoutCount ?? null,
      nodes: cdpMetrics.Nodes ?? null,
      recalcStyleCount: cdpMetrics.RecalcStyleCount ?? null,
    },
  };
}

async function sampleRaf(page, frameCount) {
  const deltas = await page.evaluate((count) => new Promise((resolve) => {
    const samples = [];
    let previous = null;
    const step = (now) => {
      if (previous !== null) samples.push(now - previous);
      previous = now;
      if (samples.length >= count) resolve(samples);
      else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }), frameCount);
  return {
    ...summarizeNumbers(deltas.map((value) => round(value))),
    over20ms: deltas.filter((value) => value > 20).length,
    over33ms: deltas.filter((value) => value > 33.334).length,
  };
}

async function inspectWebGl(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector("#space-canvas canvas");
    if (!(canvas instanceof HTMLCanvasElement)) return null;
    const gl = canvas.getContext("webgl2");
    if (!gl) return { context: "unavailable" };
    const debug = gl.getExtension("WEBGL_debug_renderer_info");
    return {
      context: "webgl2",
      renderer: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : null,
      vendor: debug ? gl.getParameter(debug.UNMASKED_VENDOR_WEBGL) : null,
      version: gl.getParameter(gl.VERSION),
    };
  });
}

const STUDIO_ACTIVE = '.machine-room[data-stage="active"]';
const MOBILE_LIVE = '.studio-stage[data-phase="live"]';
const WORK_PATH = "/works/arch_treehabitat";
const STUDIO_TIMEOUT = { timeout: 90_000 };

async function openMobile(page, baseUrl) {
  await page.goto(baseUrl + "/", { waitUntil: "domcontentloaded" });
  await page.locator('.mobile-studio[data-page="studio"] ' + MOBILE_LIVE).waitFor(STUDIO_TIMEOUT);
  await page.locator('.md-trigger').waitFor();
}

async function openIndex(page) {
  await page.locator('.md-trigger').click();
  await page.locator('.media-drawer[data-mode="open"] [data-project="arch_treehabitat"]').waitFor();
}

async function primeMobile(context, baseUrl) {
  const page = await context.newPage();
  await openMobile(page, baseUrl);
  await openIndex(page);
  await waitForNetworkIdle(page);
  await page.close();
}

async function waitForStudio(page, path) {
  await page.locator(STUDIO_ACTIVE + ' iframe[src*="/studio/index.html"]').waitFor(STUDIO_TIMEOUT);
  if (path === WORK_PATH) {
    if (await waitForWorkParticleState(page) !== "ready") throw new Error("STUDIO failed to project " + path);
  } else if (path === "/works") {
    await page.locator("#works-menu[open] .work-list__row").first().waitFor();
  } else if (path === "/profile" || path === "/devstories") {
    const frame = page.frames().find(item => pathOf(item.url()).endsWith("/studio/index.html"));
    await frame.waitForFunction(id => window.__spacePerf.selection === id,
      path === "/profile" ? "profile" : "journal", STUDIO_TIMEOUT);
  }
}

async function openContent(page, baseUrl, path) {
  await page.goto(baseUrl + path, { waitUntil: "domcontentloaded" });
  await waitForStudio(page, path);
}

async function primeContent(context, baseUrl, path) {
  const page = await context.newPage();
  await openContent(page, baseUrl, path);
  await waitForNetworkIdle(page);
  await page.close();
}

async function primeDesktop(context, baseUrl) {
  const page = await context.newPage();
  await page.goto(`${baseUrl}/`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".start-lobby", { timeout: 15_000 });
  await page.locator('.start-lobby__enter[data-room="space"]').click();
  await page.waitForSelector(".topbar", { timeout: 90_000 });
  await waitForNetworkIdle(page, 30_000);
  await page.close();
  await new Promise((resolveDelay) => setTimeout(resolveDelay, 750));
}

async function measureMobile(context, baseUrl, cacheDisabled) {
  const audit = await createAudit(context, cacheDisabled);
  const start = Date.now();
  await openMobile(audit.page, baseUrl);
  await waitForNetworkIdle(audit.page);
  const studioReadyMs = Date.now() - start;
  const preEnterNetwork = await audit.snapshot();
  const enterAt = Date.now();
  await openIndex(audit.page);
  await waitForNetworkIdle(audit.page);
  const indexReadyMs = Date.now() - enterAt;
  const network = await audit.snapshot();
  const steadyRaf = await sampleRaf(audit.page, 60);
  const web = await readPageMetrics(audit);

  const { page } = audit;
  await page.locator('.media-drawer[data-mode="open"] [data-project="arch_treehabitat"]').click();
  await page.locator('.md-key[aria-pressed="true"][data-project="arch_treehabitat"]').click();
  await page.locator('.mobile-studio[data-page="work"] ' + MOBILE_LIVE).waitFor(STUDIO_TIMEOUT);
  await page.locator(".projection-frame img").first().waitFor();
  await page.locator(".studio-about").click();
  await page.locator('.mobile-studio[data-page="profile"] .projection-sections button:last-child').click();
  await page.locator('.mobile-studio[data-page="journal"] ' + MOBILE_LIVE).waitFor(STUDIO_TIMEOUT);
  await waitForNetworkIdle(page);
  const afterRoutesNetwork = await audit.snapshot();
  const threeDimensionalUrls = unique(afterRoutesNetwork.threeDimensionalUrls);
  await audit.page.close();
  return {
    afterRoutesNetwork,
    cacheDisabled,
    consoleMessages: audit.consoleMessages,
    milestones: { studioReadyMs, indexReadyMs },
    network,
    pageErrors: audit.pageErrors,
    preEnterNetwork,
    rendererMessages: audit.rendererMessages,
    steadyRaf,
    threeDimensionalUrls,
    web,
  };
}

async function measureColdContent(context, baseUrl, path, cacheDisabled) {
  const audit = await createAudit(context, cacheDisabled);
  const start = Date.now();
  await openContent(audit.page, baseUrl, path);
  await waitForNetworkIdle(audit.page);
  const readyMs = Date.now() - start;
  const network = await audit.snapshot();
  const web = await readPageMetrics(audit);
  await audit.page.close();
  return {
    cacheDisabled,
    consoleMessages: audit.consoleMessages,
    milestones: { readyMs },
    network,
    pageErrors: audit.pageErrors,
    route: path,
    threeDimensionalUrls: network.threeDimensionalUrls,
    web,
  };
}

async function measureDesktop(context, baseUrl, cacheDisabled) {
  const audit = await createAudit(context, cacheDisabled);
  const start = Date.now();
  await audit.page.goto(`${baseUrl}/`, { waitUntil: "domcontentloaded" });
  await audit.page.waitForSelector(".start-lobby", { timeout: 15_000 });
  await waitForNetworkIdle(audit.page);
  const lobbyReadyMs = Date.now() - start;
  const lobbyNetwork = await audit.snapshot();
  const enterAt = Date.now();
  await audit.page.locator('.start-lobby__enter[data-room="space"]').click();
  await audit.page.waitForSelector("#space-canvas canvas", { timeout: 30_000 });
  const mainCanvasMs = Date.now() - enterAt;
  await audit.page.waitForSelector(".topbar", { timeout: 90_000 });
  await waitForNetworkIdle(audit.page, 30_000);
  const enteredMs = Date.now() - enterAt;
  const bootNetwork = await audit.snapshot();
  const steadyRaf = await sampleRaf(audit.page, 120);
  const webAfterBoot = await readPageMetrics(audit);
  const webGl = await inspectWebGl(audit.page);
  const canvasIdentity = await audit.page.evaluate(() => {
    const canvas = document.querySelector("#space-canvas canvas");
    if (!canvas) return null;
    canvas.setAttribute("data-performance-identity", "persistent-main");
    return canvas.getAttribute("data-performance-identity");
  });

  const { page } = audit;
  const enterStudio = async () => {
    await page.keyboard.down("Alt");
    try {
      await page.waitForFunction(() => !document.pointerLockElement);
      await page.locator(".topbar__cluster").getByRole("button", { name: /^STUDIO$/i }).click();
    } finally {
      await page.keyboard.up("Alt");
    }
    await waitForStudio(page, "/#studio");
  };
  const returnToGallery = async () => {
    await page.locator(".topbar__cluster").getByRole("button", { name: /^SPACE$/i }).click();
    await page.waitForURL(baseUrl + "/", STUDIO_TIMEOUT);
    await page.locator('.topbar__cluster button[aria-current="page"]').filter({ hasText: /SPACE/i }).waitFor(STUDIO_TIMEOUT);
  };
  const project = async () => {
    await enterStudio();
    await page.locator('.work-directory button[aria-controls="works-menu"]').click();
    await page.locator("#works-menu[open] .work-list__row").filter({ hasText: /Tree Habitat/i }).click();
    const state = await waitForWorkParticleState(page);
    if (state !== "ready") throw new Error("STUDIO projection failed");
    await waitForNetworkIdle(page, 30_000);
    return state;
  };

  const routeStartNetwork = await audit.snapshot();
  const studioStart = Date.now();
  await enterStudio();
  const studioReadyMs = Date.now() - studioStart;
  await returnToGallery();
  await waitForNetworkIdle(page);
  const routeEndNetwork = await audit.snapshot();
  const firstWorkStart = Date.now();
  const selectedWorkParticleState = await project();
  const selectedWorkReadyMs = Date.now() - firstWorkStart;
  const firstWorkNetwork = await audit.snapshot();
  const heapAfterFirstWork = await readPageMetrics(audit);
  await returnToGallery();

  const secondWorkStart = Date.now();
  const repeatedWorkParticleState = await project();
  const repeatedWorkReadyMs = Date.now() - secondWorkStart;
  const secondWorkNetwork = await audit.snapshot();
  const repeatedWorkReRequestCount = Math.max(
    0, secondWorkNetwork.selectedWorkUrls.length - firstWorkNetwork.selectedWorkUrls.length,
  );
  const heapAfterRepeatedWork = await readPageMetrics(audit);
  await returnToGallery();
  const repeatedWorkReturnViaUi = page.url() === baseUrl + "/" &&
    await page.locator(".machine-room iframe").count() === 0;
  await waitForNetworkIdle(page);
  const finalNetwork = await audit.snapshot();
  const persistentCoreReRequestCount = Math.max(
    0, finalNetwork.persistentCoreUrls.length - routeStartNetwork.persistentCoreUrls.length,
  );
  const canvasPreserved = await page.evaluate(() =>
    document.querySelector("#space-canvas canvas")?.getAttribute("data-performance-identity") === "persistent-main",
  );
  const heapAfterReturn = await readPageMetrics(audit);
  await audit.page.close();

  return {
    cacheDisabled,
    canvasIdentity,
    canvasPreserved,
    consoleMessages: audit.consoleMessages,
    finalNetwork,
    selectedWorkParticleState,
    repeatedWorkParticleState,
    heapAfterFirstWork: heapAfterFirstWork.jsHeap,
    heapAfterRepeatedWork: heapAfterRepeatedWork.jsHeap,
    heapAfterReturn: heapAfterReturn.jsHeap,
    lobbyNetwork,
    milestones: {
      enteredMs,
      studioReadyMs,
      lobbyReadyMs,
      mainCanvasMs,
      repeatedWorkReadyMs,
      selectedWorkReadyMs,
    },
    network: bootNetwork,
    pageErrors: audit.pageErrors,
    persistentCoreReRequestCount,
    preEnterForbiddenUrls: lobbyNetwork.preEnterForbiddenUrls,
    rendererMessages: audit.rendererMessages,
    repeatedWorkReRequestCount,
    repeatedWorkReturnViaUi,
    routeNetworkDelta: {
      encodedBytes: routeEndNetwork.encodedBytes - routeStartNetwork.encodedBytes,
      requestCount: routeEndNetwork.requestCount - routeStartNetwork.requestCount,
    },
    selectedWorkNetworkDelta: {
      encodedBytes: firstWorkNetwork.encodedBytes - routeEndNetwork.encodedBytes,
      requestCount: firstWorkNetwork.requestCount - routeEndNetwork.requestCount,
    },
    steadyRaf,
    web: webAfterBoot,
    webGl,
  };
}

async function createContext(browser, type) {
  const context = await browser.newContext(type === "mobile" ? {
    deviceScaleFactor: 1,
    hasTouch: true,
    isMobile: true,
    reducedMotion: "no-preference",
    viewport: { width: 390, height: 844 },
  } : {
    deviceScaleFactor: 1,
    reducedMotion: "no-preference",
    viewport: { width: 1440, height: 900 },
  });
  await context.addInitScript(localPointerLock);
  await context.addInitScript(PERF_INIT);
  return context;
}

async function collectSamples({ browser, count, type, baseUrl, prime, measure }) {
  const result = { cold: [], warm: [] };
  for (const cacheState of ["cold", "warm"]) {
    for (let sample = 0; sample < count; sample += 1) {
      const context = await createContext(browser, type);
      try {
        if (cacheState === "warm") await prime(context, baseUrl);
        result[cacheState].push(await measure(context, baseUrl, cacheState === "cold"));
      } finally {
        await context.close();
      }
      process.stdout.write(type + " " + cacheState + " " + (sample + 1) + "/" + count + "\n");
    }
  }
  return result;
}

function summarizeSamples(samples) {
  const metricPaths = [
    "network.requestCount",
    "network.encodedBytes",
    "network.transferBytes",
    "network.decodedBodyBytes",
    "web.domContentLoadedMs",
    "web.fcpMs",
    "web.lcpMs",
    "web.cls",
    "web.longTaskBlockingMs",
    "web.jsHeap.usedJSHeapBytes",
    "steadyRaf.median",
    "steadyRaf.p95",
    "milestones.readyMs",
    "milestones.studioReadyMs",
    "milestones.indexReadyMs",
    "milestones.lobbyReadyMs",
    "milestones.mainCanvasMs",
    "milestones.enteredMs",
    "milestones.selectedWorkReadyMs",
    "milestones.repeatedWorkReadyMs",
    "routeNetworkDelta.encodedBytes",
    "selectedWorkNetworkDelta.encodedBytes",
    "heapAfterFirstWork.usedJSHeapBytes",
    "heapAfterRepeatedWork.usedJSHeapBytes",
    "heapAfterReturn.usedJSHeapBytes",
  ];
  return Object.fromEntries(
    metricPaths.map((path) => [path, summarizeMetric(samples, path)]).filter(([, value]) => value),
  );
}

function git(command) {
  return execFileSync("git", command, { encoding: "utf8" }).trim();
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const { chromium, playwrightVersion } = loadPlaywright(options.playwrightModule);
  const browser = await chromium.launch({
    executablePath: process.env.SPACE_CHROMIUM_EXECUTABLE,
    args: [
      "--enable-precise-memory-info",
      "--enable-webgl",
      "--ignore-gpu-blocklist",
      "--use-angle=swiftshader",
    ],
    headless: true,
  });
  const startedAt = new Date().toISOString();
  try {
    const mobile = await collectSamples({
      baseUrl: options.baseUrl,
      browser,
      count: options.samples,
      measure: measureMobile,
      prime: primeMobile,
      type: "mobile",
    });
    const coldContent = {};
    for (const [name, path] of Object.entries({
      studio: "/#studio",
      directory: "/works",
      profile: "/profile",
      devstories: "/devstories",
      work: WORK_PATH,
    })) {
      coldContent[name] = await collectSamples({
        baseUrl: options.baseUrl,
        browser,
        count: options.samples,
        measure: (context, baseUrl, cacheDisabled) => measureColdContent(context, baseUrl, path, cacheDisabled),
        prime: (context, baseUrl) => primeContent(context, baseUrl, path),
        type: `content-${name}`,
      });
    }
    const desktop = await collectSamples({
      baseUrl: options.baseUrl,
      browser,
      count: options.samples,
      measure: measureDesktop,
      prime: primeDesktop,
      type: "desktop-simplified",
    });

    const allColdContent = Object.values(coldContent).flatMap((group) => [...group.cold, ...group.warm]);
    const allMobile = [...mobile.cold, ...mobile.warm];
    const allDesktop = [...desktop.cold, ...desktop.warm];
    const hardGates = evaluateHardGates({
      coldContentSamples: allColdContent,
      lobbySamples: allDesktop,
      mobileSamples: allMobile,
      routeSamples: allDesktop,
    });
    const baselineInventory = JSON.parse(git(["show", "HEAD:docs/performance/space-asset-inventory.json"]));
    const currentInventory = JSON.parse(readFileSync("docs/performance/space-asset-inventory.json", "utf8"));
    hardGates.protectedShippingAssetHashesBytesUnchanged = compareShippingAssets(
      baselineInventory,
      currentInventory,
    );
    const report = {
      schemaVersion: 1,
      status: Object.values(hardGates).every((gate) => gate.pass)
        ? "measured_simplified_and_proposed_full"
        : "measured_with_failed_hard_gates",
      environment: {
        baseUrl: options.baseUrl,
        browser: `Chromium ${browser.version()}`,
        cacheProtocol: {
          cold: "new isolated browser context, empty storage, CDP Network.setCacheDisabled(true)",
          warm: "new isolated browser context, one unmeasured same-context prime navigation, HTTP cache enabled, then a fresh measured page",
        },
        captureEndedAt: new Date().toISOString(),
        captureStartedAt: startedAt,
        cpu: cpus()[0]?.model ?? "unknown",
        deviceScaleFactor: 1,
        gitHead: options.sourceGitHead,
        gpu: "headless ANGLE SwiftShader; actual adapter memory unavailable",
        memory: { freeBytesAtReport: freemem(), totalBytes: totalmem() },
        network: "unthrottled local loopback production preview; CDP encodedDataLength and Resource Timing recorded",
        node: process.version,
        os: `${platform()} ${release()}`,
        playwright: playwrightVersion,
        sampleCountPerCacheState: options.samples,
        viewport: { desktop: "1440x900", mobile: "390x844" },
      },
      measurementLimits: {
        fullProfile: "not measured: native WebGPU unavailable in the authorized headless SwiftShader protocol",
        gpuMemory: "unavailable: browser exposes neither reliable per-page texture/buffer residency nor adapter allocation",
        inp: "not reported: scripted interactions are not a representative field INP sample",
        transferQualification: "URL counts include player subframes; byte metrics use the page CDP target and top document Resource Timing, which can omit isolated-frame traffic. Cache hits can have zero transferSize.",
      },
      definitions: {
        p95: "nearest-rank p95; with three samples this equals the maximum",
        range: "minimum and maximum of finite samples",
        median: "middle value, or arithmetic mean of the two middle values",
      },
      hardGates,
      samples: { coldContent, desktopSimplified: desktop, mobile },
      summaries: {
        coldContent: Object.fromEntries(Object.entries(coldContent).map(([name, group]) => [name, {
          cold: summarizeSamples(group.cold),
          warm: summarizeSamples(group.warm),
        }])),
        desktopSimplified: {
          cold: summarizeSamples(desktop.cold),
          warm: summarizeSamples(desktop.warm),
        },
        mobile: {
          cold: summarizeSamples(mobile.cold),
          warm: summarizeSamples(mobile.warm),
        },
      },
    };
    const output = resolve(options.output);
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`, "utf8");
    process.stdout.write(`Wrote ${output}\n`);
    process.stdout.write(`${JSON.stringify({ hardGates, summaries: report.summaries }, null, 2)}\n`);
    if (Object.values(hardGates).some(gate => !gate.pass)) process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

if (import.meta.main) {
  await main();
}
