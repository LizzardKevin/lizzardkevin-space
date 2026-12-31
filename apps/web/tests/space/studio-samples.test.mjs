import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { publicPath } from "../helpers/projectPaths.mjs";
import { music, soundPath } from "../../studio/Web/audio.mjs";
import { soundscape } from "../../studio/Web/atmosphere.mjs";
import { shuffledDeck } from "../../studio/Web/shuffle.mjs";

test("the player shuffles all 70 original selections and keeps its place after a reload", () => {
  assert.equal(music.length, 70, "Restore the full preview catalogue, not the two ambient loops");
  let deck = shuffledDeck(music.length);
  const played = new Set();
  let last;
  for (let i = 0; i < music.length; i++) {
    last = deck.pick();
    const progress = deck.played(last);
    assert.ok(!played.has(last));
    played.add(last);
    if (i === 17) {
      deck = shuffledDeck(music.length);
      deck.restore(progress);
    }
  }
  assert.notEqual(deck.pick(), last);
});

test("each player track and souvenir serves only a one-minute preview", () => {
  const files = music.map(([id, name, level]) => {
    assert.ok(name && !name.includes("\\") && level > 0 && level <= 1);
    return soundPath(id);
  });
  files.push(soundPath("cabin"), soundPath("knightMusic"));
  const dir = "studio/samples";
  assert.deepEqual(files.sort(), readdirSync(publicPath(dir)).map(name => dir + "/" + name).sort());
  for (const file of files) {
    // The stereo MPEG-1 exports carry an Info header with the exact trim.
    const bytes = readFileSync(publicPath(file));
    assert.equal(bytes.readUInt16BE(0), 0xfffb, file);
    assert.equal(bytes[2] & 12, 0, "Export at 44.1 kHz");
    assert.equal(bytes.toString("ascii", 36, 40), "Info", file);
    const frames = bytes.readUInt32BE(44);
    assert.equal(bytes.readUInt32BE(48), bytes.length, file);
    const delayAndPadding = bytes.readUIntBE(177, 3);
    const samples = frames * 1152 - (delayAndPadding >> 12) - (delayAndPadding & 4095);
    assert.equal(samples, 44100 * 60, file + " must be exactly 60 seconds after trimming");
  }
});

test("the Knight and Muelsyse play their own recordings only on demand", async t => {
  t.mock.method(performance, "now", () => 200);
  const prev = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { configurable: true, value: { hidden: false } });
  t.after(() => { if (prev) Object.defineProperty(globalThis, "document", prev); else delete globalThis.document; });
  const requests = [];
  const read = async id => requests.push(soundPath(id));
  const ctx = { state: "running", decodeAudioData: () => new Promise(() => {}) };
  for (const [name, hash] of [
    ["knight", "2e3d9c691ee5a16b591188eafcf42ef760b104b9e908e05b2ea1d9c6482961c1"],
    ["standee", "58a1398bc1729351c2aa5071b3753b1a8a33f9fd8da688cb1f2c97d5d68d6d6d"]
  ]) {
    const scene = soundscape(read, () => ctx);
    scene.tick(true, false, false);
    assert.deepEqual(requests, []);
    scene.focus(name, false, true);
    scene.tick(true, false, false);
    assert.deepEqual(requests, ["studio/samples/" + name + ".mp3"]);
    const bytes = readFileSync(publicPath(requests.pop()));
    assert.equal(createHash("sha256").update(bytes).digest("hex"), hash, "Check the recording against the approved souvenir before replacing it");
  }
});
