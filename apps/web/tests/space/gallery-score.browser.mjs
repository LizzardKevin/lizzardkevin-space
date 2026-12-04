import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { AUDIO_PATHS, DEFAULT_VOLUMES } from "../../src/audio/audioConfig.ts";

// Use the same external Playwright installation as the SPACE performance probe.
const url = new URL(process.argv[2]);
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname), "pass a local preview URL");
const { chromium } = createRequire(import.meta.url)(resolve(process.env.SPACE_PLAYWRIGHT_MODULE));
const browser = await chromium.launch({ args: ["--mute-audio"] });
const score = AUDIO_PATHS.zoneBgmUrls.architecture.split("/").at(-1);
const target = DEFAULT_VOLUMES.master * DEFAULT_VOLUMES.bgm;
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 760 }, reducedMotion: "reduce" });
  const requests = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.endsWith("/" + score)) requests.push(request.url());
  });
  await page.addInitScript((filename) => {
    const nodes = new Set();
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...args) {
      if (this.src.endsWith("/" + filename)) nodes.add(this);
      return play.apply(this, args);
    };
    window.readScore = () => [...nodes].map((el) => ({
      playing: !el.paused, volume: el.volume, muted: el.muted, time: el.currentTime,
    }));
  }, score);
  await page.goto(url.href);
  const enter = page.getByRole("button", { name: "Enter", exact: true });
  await enter.waitFor();
  assert.deepEqual(requests, [], "the lobby must not request the score");
  await enter.click();

  const waitForLevel = () => page.waitForFunction((gain) => {
    const [music] = window.readScore();
    return music?.playing && !music.muted && music.time > 0 && Math.abs(music.volume - gain) < 0.001;
  }, target, { timeout: 60_000 });
  const waitForPause = () => page.waitForFunction(() => window.readScore().every((el) => !el.playing));
  const navigate = (route) => page.evaluate((path) => {
    history.pushState(null, "", path);
    dispatchEvent(new PopStateEvent("popstate"));
  }, new URL(route, url).pathname);
  // Headless tabs do not reliably transition visibility when another is raised.
  const setHidden = (value) => page.evaluate((hidden) => {
    Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
    document.dispatchEvent(new Event("visibilitychange"));
  }, value);

  await waitForLevel();
  const initial = await page.evaluate(() => window.readScore());
  assert.equal(initial.length, 1);
  await page.keyboard.down("Alt");
  await page.waitForFunction(() => !document.pointerLockElement);
  const settings = page.locator(".topbar__settingsButton");
  const note = page.getByRole("button", { name: "Gallery music", exact: true });
  await settings.click();
  const panel = page.getByRole("dialog");
  await panel.waitFor();
  assert.equal(await panel.locator(".topbar__music").count(), 0, "place the music note outside the settings panel");
  const gearBounds = await settings.boundingBox();
  const noteBounds = await note.boundingBox();
  assert.ok(gearBounds && noteBounds && noteBounds.x >= gearBounds.x + gearBounds.width,
    "keep the music button visible to the right of settings");
  assert.ok(await panel.evaluate(element => {
    const bottom = element.getBoundingClientRect().bottom;
    return [...element.children].every(row => row.getBoundingClientRect().bottom <= bottom);
  }), "size the settings panel to include every row");
  await note.click();
  await page.waitForFunction(() => window.readScore()[0]?.volume === 0);
  assert.equal(await note.getAttribute("aria-pressed"), "false");
  await note.press("Space");
  await waitForLevel();
  assert.equal(await note.getAttribute("aria-pressed"), "true",
    "let Space activate the focused music button while the pointer is unlocked");
  await settings.click();
  await page.keyboard.up("Alt");
  await setHidden(true);
  await waitForPause();
  await navigate("works");
  await setHidden(false);
  await waitForPause();
  await navigate("./");
  await waitForLevel();
  const resumed = await page.evaluate(() => window.readScore());
  assert.equal(resumed.length, 1, "return to the existing loop");
  assert.ok(resumed[0].time >= initial[0].time, "resume from the paused position");
  console.log(JSON.stringify({ score, initial, resumed, visibility: "simulated", route: "works" }));
} finally {
  await browser.close();
}
