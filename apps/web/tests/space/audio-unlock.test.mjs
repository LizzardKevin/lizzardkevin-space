import assert from "node:assert/strict";
import test from "node:test";
import { primeSpaceAudioOnGesture } from "../../src/audio/audioUnlock.ts";

test("one gesture resumes the gallery context and decodes each short clip once, without playing it", async t => {
  const events = [];
  const decoded = { duration: 0.16 };
  const context = {
    state: "suspended",
    async resume() { events.push("resume"); },
    async decodeAudioData(bytes) {
      events.push("decode");
      assert.ok(bytes instanceof ArrayBuffer);
      return decoded;
    },
  };
  t.mock.method(globalThis, "fetch", async url => {
    events.push(url);
    return new Response(new Uint8Array([0]));
  });
  const clips = primeSpaceAudioOnGesture(context, ["/step", "/step", "/jump"]);
  assert.deepEqual(events, ["resume", "/step", "/jump"]);
  assert.equal(clips.size, 0);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(events, ["resume", "/step", "/jump", "decode", "decode"]);
  assert.equal(clips.get("/step"), decoded);
  assert.equal(clips.get("/jump"), decoded);
});

test("a missing clip leaves the floor synth available, without retrying the gesture", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw new Error("offline"); });
  const clips = primeSpaceAudioOnGesture({ state: "running" }, ["/step"]);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(clips.size, 0);
});
