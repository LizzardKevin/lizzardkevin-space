import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import test from "node:test";
import { importSourceModule, projectPath, publicPath } from "../helpers/projectPaths.mjs";

import { renderGallerySounds } from "../../src/audio/proceduralAudio.ts";
import { siteLevel } from "../../src/audio/galleryAcoustics.ts";
import { beatSeconds, nextPulse, roomTuning, scoreDuration } from "../../src/audio/galleryScore.ts";

test("footstep distance interval is at least doubled", async () => {
  const audioConfig = await importSourceModule("audio/audioConfig.ts");

  assert.ok(audioConfig.FOOTSTEP_INTERVAL_WALK >= 1.5);
  assert.ok(audioConfig.FOOTSTEP_INTERVAL_SPRINT >= 1.5);
});

test("footstep gain is louder than boosted jump start and land gain", async () => {
  const audioConfig = await importSourceModule("audio/audioConfig.ts");

  assert.ok(audioConfig.DEFAULT_VOLUMES.sfx > 0.24);
  assert.ok(audioConfig.JUMP_SFX_GAIN > 1.25);
  assert.ok(audioConfig.FOOTSTEP_SFX_GAIN > audioConfig.JUMP_SFX_GAIN);
});

test("SPACE plays Glass Underwater B through the existing delayed music channel", async () => {
  const audioConfig = await importSourceModule("audio/audioConfig.ts");

  const bgmUrl = audioConfig.AUDIO_PATHS.zoneBgmUrls.architecture;
  assert.equal(bgmUrl, "/audio/space-gallery.mp3");
  assert.deepEqual(audioConfig.AUDIO_PATHS.zoneAmbientUrls, {});
  assert.equal(audioConfig.SPACE_BGM_FADE_IN_DELAY_MS, 10_000);
  assert.equal(audioConfig.SPACE_BGM_FADE_IN_MS, 4_000);
  assert.ok(audioConfig.DEFAULT_VOLUMES.bgm >= 0.05);
  assert.ok(audioConfig.DEFAULT_VOLUMES.bgm <= 0.18);

  const audioDir = publicPath("audio");
  const bgmPath = path.join(audioDir, path.basename(bgmUrl));
  assert.equal(fs.existsSync(path.join(audioDir, "space_background_looped.mp3")), false);
  assert.equal(fs.existsSync(path.join(audioDir, "space_background_loop.mp3")), false);
  const file = fs.readFileSync(bgmPath);
  assert.ok(file.length > 1_000_000 && file.length < 2_300_000, "keep the complete gallery edit under 2.3 MB");
  assert.ok(
    file.toString("ascii", 0, 3) === "ID3" || file[0] === 0xff,
    "background remix should be an MP3 file",
  );
});

test("the gallery edit has a crossed join and its own source while STUDIO retains the old recording", () => {
  const script = fs.readFileSync(projectPath("scripts/audio/space-gallery.ffgraph"), "utf8");
  assert.match(script, /acrossfade/);
  assert.doesNotMatch(script, /afade=t=out/);
  const original = fs.readFileSync(publicPath("audio", "clerestory-walk.mp3"));
  assert.equal(createHash("sha256").update(original).digest("hex"),
    "f44f17c77780a31b66ff4dbe8ab7fe8b71a937473392e6b99cf85fc9ae31490e",
    "Keep the STUDIO copy of Clerestory Walk separate from the main gallery mix.");
});

test("a source fades smoothly, falls off faster across floors and goes silent at its boundary", () => {
  const site = { position: { x: -7, y: 27, z: 10 }, reach: 10 };
  const at = (x, y = 0) => siteLevel(site, { x: -7 + x, y: 27 + y, z: 10 });
  assert.equal(at(0), 1);
  assert.equal(at(1), 1);
  assert.ok(at(5) > at(0, 5));
  assert.ok(at(9.99) < 0.00001);
  assert.equal(at(10), 0);
  assert.equal(at(11), 0);
  for (let step = 1; step <= 100; step++) {
    assert.ok(at(step / 10) <= at((step - 1) / 10));
    assert.ok(Math.abs(at(step / 10) - at(-step / 10)) < 1e-12);
  }
});

test("the room stays on the low F and follows the measured attacks across the quiet loop boundary", () => {
  const recording = fs.readFileSync(publicPath("audio", "space-gallery.mp3"));
  assert.equal(createHash("sha256").update(recording).digest("hex"),
    "d1e1a98cc74d5d3d227196e19496d904484a263568ce327149e1abaeeed3586e",
    "If the score changes, recheck the tuning, downbeat and decoded duration in galleryScore.ts.");
  assert.equal(nextPulse(null), 0);
  assert.ok(Math.abs(roomTuning * 110 / 2 - 43.65) < .01);
  assert.ok(Math.abs(scoreDuration - 135.224) < .0001);
  assert.ok(Math.abs(beatSeconds * 160 - scoreDuration) < .0001);
  for (const hit of [1.216, 28.268, 55.310, 82.354, 109.396, 134.746]) {
    const seek = hit - .11;
    assert.ok(Math.abs(seek + nextPulse(seek) - hit) < .011, "check the snare at " + hit);
  }
  assert.ok(Math.abs(nextPulse(scoreDuration - .1) - .472) < .001);
  assert.equal(nextPulse(.384), 0, "a frame late should not wait another beat");
  for (let time = 0; time < scoreDuration; time += .01) {
    const delay = nextPulse(time);
    assert.ok(delay >= 0 && delay < beatSeconds);
    assert.ok(Math.abs(nextPulse(time + scoreDuration) - delay) < .0001);
  }
});

test("the gallery bank has stereo reflections and every source begins and ends at silence", () => {
  const rate = 48_000;
  const { voices, response } = renderGallerySounds(rate);
  assert.equal(response.length, 2);
  assert.equal(response[0].length, response[1].length);
  const arrivals = response.map(channel => channel.findIndex(v => v !== 0));
  assert.ok(arrivals[0] > rate * 0.01 && arrivals[0] < arrivals[1]);
  for (const [name, data] of Object.entries(voices)) {
    assert.ok(data[0] === 0 && data.at(-1) === 0, name + " must not click on start or loop");
    const peak = data.reduce((p, sample) => Math.max(p, Math.abs(sample)), 0);
    assert.ok(peak > 0 && peak <= 1, name + " must be audible and unclipped");
  }
});
