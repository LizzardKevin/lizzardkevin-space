import { localPointerLock } from "../helpers/localPointerLock.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { AUDIO_PATHS, DEFAULT_VOLUMES } from "../../src/audio/audioConfig.ts";
import { PAGE_BGM_RATIO } from "../../src/audio/audioPlaybackPolicy.ts";

// Use the same external Playwright installation as the SPACE performance probe.
const url = new URL(process.argv[2]);
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname), "pass a local preview URL");
const { chromium } = createRequire(import.meta.url)(resolve(process.env.SPACE_PLAYWRIGHT_MODULE));
const browser = await chromium.launch({
  executablePath: process.env.SPACE_CHROMIUM_EXECUTABLE,
  args: ["--mute-audio", "--enable-gpu", "--ignore-gpu-blocklist"],
});
const score = AUDIO_PATHS.zoneBgmUrls.architecture.split("/").at(-1);
const target = DEFAULT_VOLUMES.master * DEFAULT_VOLUMES.bgm;
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 760 }, reducedMotion: "reduce" });
  await page.addInitScript(localPointerLock);
  const requests = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.endsWith("/" + score)) requests.push(request.url());
  });
  await page.addInitScript((filename) => {
    const nodes = new Map();
    // Tap the actual stereo gallery output before Chromium silences the device.
    // The score itself is an HTML media element and cannot satisfy this check.
    let analyser;
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (output, ...args) {
      if (output === this.context.destination) {
        analyser ??= this.context.createAnalyser();
        connect.call(this, analyser);
      }
      return connect.call(this, output, ...args);
    };
    const samples = new Float32Array(2048);
    window.readGallery = () => {
      if (!analyser) return null;
      analyser.getFloatTimeDomainData(samples);
      const rms = Math.sqrt(samples.reduce((total, sample) => total + sample * sample, 0) / samples.length);
      return { state: analyser.context.state, rms };
    };
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...args) {
      if (this.src.endsWith("/" + filename) && !nodes.has(this)) {
        nodes.set(this, 0);
        this.addEventListener("pause", () => nodes.set(this, nodes.get(this) + 1));
      }
      return play.apply(this, args);
    };
    window.readScore = () => [...nodes].map(([el, pauses]) => ({
      playing: !el.paused, volume: el.volume, muted: el.muted, time: el.currentTime, pauses,
    }));
  }, score);
  await page.goto(url.href);
  const enter = page.getByRole("button", { name: "Enter", exact: true });
  await enter.waitFor();
  assert.deepEqual(requests, [], "the lobby must not request the score");
  assert.equal(await page.evaluate(() => window.readGallery()), null, "unlock the audio graph on Enter");
  const scoreRequested = page.waitForRequest(request => request.url().endsWith("/" + score));
  await enter.click();

  const waitForLevel = (gain = target) => page.waitForFunction((gain) => {
    const [music] = window.readScore();
    return music?.playing && !music.muted && music.time > 0 && Math.abs(music.volume - gain) < 0.001;
  }, gain, { timeout: 60_000 });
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

  // Navigate during the initial delay: the first play callback must use the current mix.
  await scoreRequested;
  await navigate("profile");
  const pageGain = target * PAGE_BGM_RATIO;
  await waitForLevel(pageGain);
  await navigate("./");
  await waitForLevel();
  const waitForRoom = (expected) => page.waitForFunction(
    running => running ? window.readGallery()?.rms > 0.00001 && window.readGallery()?.state === "running"
      : window.readGallery()?.state === "suspended", expected,
  );
  await waitForRoom(true);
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
  await navigate("works/arch_treehabitat");
  await waitForLevel(0);
  await navigate("./");
  await note.waitFor();
  await note.press("Space");
  await waitForLevel();
  assert.equal(await note.getAttribute("aria-pressed"), "true",
    "let Space activate the focused music button while the pointer is unlocked");
  if (await panel.isVisible()) await settings.click();
  await page.getByRole("button", { name: /^(Profile|个人档案)$/i }).click();
  await page.waitForURL("**/profile");
  await page.keyboard.up("Alt");
  const pages = [];
  for (const path of ["profile", "devstories", "works/arch_treehabitat"]) {
    if (path !== "profile") await navigate(path);
    if (path.startsWith("works/")) await page.locator("#work-hero").waitFor();
    else await page.locator(`.ark-hub[data-archive-visible="${path}"]`).waitFor();
    await waitForLevel(pageGain);
    await waitForRoom(false);
    const [music] = await page.evaluate(() => window.readScore());
    assert.equal(music.pauses, initial[0].pauses, path + " must not interrupt the song");
    assert.ok(music.time > initial[0].time);
    pages.push({ path, music });
  }
  for (const id of ["music_peekaboo_live","game_shenzhen_waters","game_detective_study","photo_nyc_storybook","arch_3d_printing_architecture"]) {
    await navigate("works/"+id);
    const film=page.locator("video[src*='"+id+"'][controls]").first();
    await film.waitFor({state:"attached"});
    await film.scrollIntoViewIfNeeded();
    await waitForLevel(pageGain);
    await film.evaluate(async video=>{
      video.muted=true;
      await video.play();
    });
    await waitForLevel(pageGain);
    const playing=await film.evaluate(video=>{
      video.muted=false;
      return video.captureStream().getAudioTracks().length;
    });
    assert.equal(playing,1,id+" needs its own audible soundtrack");
    await waitForLevel(0);
    await film.evaluate(video=>{video.volume=0;});
    await waitForLevel(pageGain);
    await film.evaluate(video=>{video.volume=.6;});
    await waitForLevel(0);
    await film.evaluate(video=>video.pause());
    await waitForLevel(pageGain);
    const song=await page.evaluate(()=>window.readScore());
    assert.equal(song.length,1);
    assert.equal(song[0].pauses,initial[0].pauses,id+" reuses the song on pause");
    console.log("Film audio and score verified",id);
  }
  await setHidden(true);
  await waitForPause();
  await waitForRoom(false);
  await navigate("devstories");
  await setHidden(false);
  await waitForLevel(pageGain);
  await navigate("./");
  await waitForLevel();
  await waitForRoom(true);
  const resumed = await page.evaluate(() => window.readScore());
  assert.equal(resumed.length, 1, "return to the existing loop");
  assert.ok(resumed[0].time >= initial[0].time, "resume from the paused position");
  await page.keyboard.down("Alt");
  await page.waitForFunction(() => !document.pointerLockElement);
  await page.locator(".topbar").getByRole("button", { name: /^space$/i }).click();
  await page.keyboard.up("Alt");
  await enter.waitFor();
  await waitForLevel(pageGain);
  await enter.click();
  await waitForLevel();
  await waitForRoom(true);
  const reentered = await page.evaluate(() => window.readScore());
  assert.equal(reentered.length, 1);
  assert.equal(reentered[0].pauses, resumed[0].pauses, "returning to the entrance must preserve the same playing score");
  assert.ok(reentered[0].time > resumed[0].time);
  console.log(JSON.stringify({ score, initial, pages, resumed, reentered, visibility: "simulated" }));
} finally {
  await browser.close();
}
