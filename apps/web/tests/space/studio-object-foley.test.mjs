import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { webPath } from "../helpers/projectPaths.mjs";
import { createMediaFoley } from "../../studio/Web/media-foley.mjs";
import assembly from "../../studio/assembly.json" with { type: "json" };

const bytes = readFileSync(webPath("public/studio/Objects.wav"));
const rate = assembly.foley.rate;
const audio = new Int16Array(bytes.buffer, bytes.byteOffset + 44, (bytes.length - 44) / 2);
const sample = { sampleRate: rate };
const param = () => ({ setTargetAtTime() {}, cancelScheduledValues() {} });
const node = () => ({ connect(dest) { this.next = dest; return dest; }, disconnect() {} });

function recorder() {
  const calls = [];
  const ctx = {
    currentTime: 0,
    createBufferSource() {
      return { ...node(), playbackRate: param(), stop(t) { this.until = t; },
        start(at, from, duration) {
          assert.equal(this.buffer, sample, "物件接触应使用 Objects.wav 的独立录音");
          calls.push({ node: this, at, from: Math.round(from * rate), count: Math.round(duration * rate), gain: this.next.gain.value });
        },
      };
    },
    createGain: () => ({ ...node(), gain: param() }),
    createStereoPanner: () => ({ ...node(), pan: param() }),
  };
  const play = createMediaFoley(ctx, {}, {getChannelData: () => null}, assembly.foley, sample);
  return { ctx, calls, play };
}

function level({ from, count, gain }) {
  const frames = Math.round(rate * .035);
  assert.ok(count >= frames && from >= 0 && from + count <= audio.length, "拟音切片必须完整且不能越界");
  const slice = audio.subarray(from, from + count);
  let energy = 0, max = 0;
  for (let i = 0; i < count; i++) {
    energy += slice[i] ** 2 - (i >= frames ? slice[i - frames] ** 2 : 0);
    max = Math.max(max, energy);
  }
  return 20 * Math.log10(gain * Math.sqrt(max / frames) / 32768);
}

test("物件录音与现有播放器使用相同的单声道 PCM 采样格式", () => {
  assert.equal(bytes.toString("ascii", 36, 40), "data");
  assert.equal(bytes.readUInt16LE(20), 1);
  assert.equal(bytes.readUInt16LE(22), 1);
  assert.equal(bytes.readUInt32LE(24), rate);
  assert.equal(bytes.readUInt16LE(34), 16);
  assert.equal(bytes.readUInt32LE(40), audio.byteLength);
});

test("两把贝斯的闷弦和每张 SD、USB 的悬停都比叶响轻，不重复触发", () => {
  const {ctx, calls, play} = recorder();
  const starts = new Set();
  for (const id of ["banyan", "bass", "sugi", ...assembly.cards.map(c => c.slot)]) {
    for (let take = 0; take < 2; take++) {
      ctx.currentTime += 1;
      assert.equal(play(id, "hover"), true);
      assert.equal(play(id, "hover"), false);
      const event = calls.at(-1), db = level(event);
      const [min, max] = id === "banyan" ? [-43,-35] : typeof id === "number" ? [-56,-49] : [-52,-45];
      assert.ok(db >= min && db <= max, id + " 悬停音量超出范围，请校准最响的 35 毫秒");
      if (id === "bass" || id === "sugi") starts.add(event.from);
    }
  }
  assert.equal(starts.size, 2, "两把贝斯应保留各自的触弦声");
});

test("按耳罩、捏插头、拉线和落桌使用不同录音，拖动时不叠加循环", () => {
  const {ctx, calls, play} = recorder();
  const used = new Map();
  for (const [id, action] of [["cans","pick"], ["cans","land"], ["cans","drag"], ["jack","pick"], ["jack","land"], ["cable","pick"]]) {
    for (let n = 0; n < 2; n++) {
      ctx.currentTime += 1;
      assert.equal(play(id, action), true);
      const event = calls.at(-1);
      assert.ok(Number.isFinite(level(event)));
      const key = id + action;
      assert.equal(used.get(event.from) ?? key, key, "不能复用不同物体或不同接触阶段的声音");
      used.set(event.from, key);
    }
  }
  const before = calls.length;
  for (let i = 0; i < 30; i++) {
    ctx.currentTime += 1 / 60;
    play("cable", "drag", {gain:.65});
  }
  assert.equal(calls.length, before + 1);
  const rub = calls.at(-1).node;
  assert.ok(rub.loop && rub.loopEnd > rub.loopStart);
  assert.ok(rub.until > ctx.currentTime && rub.until - ctx.currentTime < .21, "手停住后请及时停止线缆摩擦声");
  ctx.currentTime += .5;
  play("cable", "drag");
  assert.equal(calls.length, before + 2);
});
