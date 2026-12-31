import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";

const handoffUrl = new URL("../../src/lobby/startLobbyHandoff.ts", import.meta.url);

async function loadHandoff() {
  assert.equal(existsSync(handoffUrl), true, "the StartLobby handoff reducer must exist");
  return import(handoffUrl.href);
}

test("the handoff waits for lobby disposal before booting", async () => {
  const { INITIAL_START_LOBBY_HANDOFF_STATE, reduceStartLobbyHandoff } = await loadHandoff();
  const disposing = reduceStartLobbyHandoff(INITIAL_START_LOBBY_HANDOFF_STATE, {
    type: "trusted-enter",
  });

  assert.equal(disposing.phase, "disposing");
  assert.equal(
    reduceStartLobbyHandoff(INITIAL_START_LOBBY_HANDOFF_STATE, { type: "lobby-disposed" }).phase,
    "lobby",
  );
  assert.equal(reduceStartLobbyHandoff(disposing, { type: "lobby-disposed" }).phase, "booting");
});

test("the handoff reveals only after boot is running", async () => {
  const { INITIAL_START_LOBBY_HANDOFF_STATE, reduceStartLobbyHandoff } = await loadHandoff();
  const disposing = reduceStartLobbyHandoff(INITIAL_START_LOBBY_HANDOFF_STATE, {
    type: "trusted-enter",
  });
  const booting = reduceStartLobbyHandoff(disposing, { type: "lobby-disposed" });

  assert.equal(reduceStartLobbyHandoff(disposing, { type: "boot-running" }).phase, "disposing");
  const preparing = reduceStartLobbyHandoff(booting, { type: "boot-running" });
  assert.equal(preparing.phase, "preparing");
  assert.equal(reduceStartLobbyHandoff(preparing, { type: "reveal-finished" }).phase, "preparing",
    "A ready scene is still covered until the first assembly frame has actually drawn.");
  const revealing = reduceStartLobbyHandoff(preparing, { type: "arrival-drawn" });
  assert.equal(revealing.phase, "revealing");
  assert.equal(reduceStartLobbyHandoff(preparing, { type: "movement-ready" }), preparing);
  assert.equal(reduceStartLobbyHandoff(revealing, { type: "reveal-finished" }), revealing);
  const interactive = reduceStartLobbyHandoff(revealing, { type: "movement-ready" });
  assert.equal(interactive.phase, "interactive");
  const entered = reduceStartLobbyHandoff(interactive, { type: "reveal-finished" });
  assert.equal(entered.phase, "entered");
  assert.equal(reduceStartLobbyHandoff(entered, { type: "arrival-drawn" }), entered);
});

test("a failed boot stays covered and can retry", async () => {
  const { INITIAL_START_LOBBY_HANDOFF_STATE, reduceStartLobbyHandoff } = await loadHandoff();
  const disposing = reduceStartLobbyHandoff(INITIAL_START_LOBBY_HANDOFF_STATE, {
    type: "trusted-enter",
  });
  const booting = reduceStartLobbyHandoff(disposing, { type: "lobby-disposed" });
  const failed = reduceStartLobbyHandoff(booting, { type: "boot-failed" });

  assert.equal(failed.phase, "failed");
  assert.equal(reduceStartLobbyHandoff(failed, { type: "retry" }).phase, "booting");
  assert.equal(reduceStartLobbyHandoff(booting, { type: "retry" }).phase, "booting");
});

test("a device loss during reveal restores the failure cover", async () => {
  const { INITIAL_START_LOBBY_HANDOFF_STATE, reduceStartLobbyHandoff } = await loadHandoff();
  const disposing = reduceStartLobbyHandoff(INITIAL_START_LOBBY_HANDOFF_STATE, {
    type: "trusted-enter",
  });
  const booting = reduceStartLobbyHandoff(disposing, { type: "lobby-disposed" });
  const preparing = reduceStartLobbyHandoff(booting, { type: "boot-running" });
  const revealing = reduceStartLobbyHandoff(preparing, { type: "arrival-drawn" });
  const interactive = reduceStartLobbyHandoff(revealing, { type: "movement-ready" });
  for (const phase of [preparing, revealing, interactive]) {
    const restarting = reduceStartLobbyHandoff(phase, { type: "renderer-restarting" });
    assert.equal(restarting.phase, "booting", "Keep the new renderer behind paper until it has drawn its first frame.");
    assert.equal(reduceStartLobbyHandoff(restarting, { type: "reveal-finished" }), restarting);
    assert.equal(reduceStartLobbyHandoff(restarting, { type: "boot-running" }).phase, "preparing");
    const failed = reduceStartLobbyHandoff(phase, { type: "boot-failed" });
    assert.equal(failed.phase, "failed");
    assert.equal(reduceStartLobbyHandoff(failed, { type: "reveal-finished" }), failed);
    assert.equal(reduceStartLobbyHandoff(failed, { type: "retry" }).phase, "booting");
  }
});

test("trusted Enter is idempotent after disposal starts", async () => {
  const { INITIAL_START_LOBBY_HANDOFF_STATE, reduceStartLobbyHandoff } = await loadHandoff();
  const disposing = reduceStartLobbyHandoff(INITIAL_START_LOBBY_HANDOFF_STATE, {
    type: "trusted-enter",
  });

  assert.strictEqual(
    reduceStartLobbyHandoff(disposing, { type: "trusted-enter" }),
    disposing,
  );
});

test("pointer tilt is clamped to six degrees", async () => {
  const { resolveStartLobbyTilt } = await loadHandoff();
  const maxRadians = (6 * Math.PI) / 180;

  assert.deepEqual(resolveStartLobbyTilt(50, 50, 100, 100), { x: 0, y: 0 });
  const edge = resolveStartLobbyTilt(1000, -1000, 100, 100);
  assert.equal(edge.x, maxRadians);
  assert.equal(edge.y, maxRadians);
});

function titlePose(art) {
  return [art.rotation.x, art.rotation.y, art.position.x, art.position.y];
}

test("leaving an idle edge eases both title rows back to their exact resting pose", async () => {
  const { Group } = await import("three");
  const { LobbyTiltMotion, LOBBY_REST_ROTATION } = await import("../../src/lobby/startLobbyTilt.ts");
  const home = [-0.025, 0.035, 0, 0];
  for (const hz of [30, 60, 120]) {
    const art = new Group();
    art.rotation.set(...LOBBY_REST_ROTATION);
    art.scale.setScalar(0.75);
    const tilt = new LobbyTiltMotion();
    tilt.move(art, 0, 0, 1200, 900);
    const edge = titlePose(art);
    tilt.leave(art);
    assert.deepEqual(titlePose(art), edge);
    tilt.advance(art, 12); // Time since the last on-demand render, not time since leave.
    let previous = 0;
    for (let frame = 0; frame < hz; frame++) {
      const progress = titlePose(art).map((v, i) => (v - edge[i]) / (home[i] - edge[i]));
      assert.ok(progress.every(p => Math.abs(p - progress[0]) < 1e-9), "position and angle must stay in sync");
      assert.ok(progress[0] > previous && progress[0] - previous < 0.13, "no jump or rebound");
      previous = progress[0];
      if (!tilt.moving) break;
      if (frame === Math.round(hz / 4)) tilt.leave(art); // blur after pointerleave
      tilt.advance(art, 1 / hz);
    }
    assert.equal(tilt.moving, false);
    assert.deepEqual(titlePose(art), home);
  }
});

test("re-entry picks up the current tilt and hands back direct pointer control", async () => {
  const { Group } = await import("three");
  const { LobbyTiltMotion } = await import("../../src/lobby/startLobbyTilt.ts");
  const art = new Group();
  const tilt = new LobbyTiltMotion();
  tilt.move(art, 0, 0, 100, 100);
  const edge = titlePose(art);
  tilt.leave(art);
  for (let i = 0; i < 12; i++) tilt.advance(art, 1 / 60);
  const midway = titlePose(art);
  tilt.move(art, 100, 100, 100, 100);
  assert.deepEqual(titlePose(art), midway);
  tilt.advance(art, 1 / 60);
  assert.ok(art.rotation.x < midway[0] && art.rotation.x > 0);
  for (let i = 0; i < 16; i++) {
    tilt.move(art, 100, 100, 100, 100);
    tilt.advance(art, 1 / 60);
  }
  assert.equal(tilt.moving, false, "ongoing movement must not keep restarting the transition");
  assert.deepEqual(titlePose(art), edge.map(value => -value));
  tilt.move(art, 0, 0, 100, 100);
  assert.deepEqual(titlePose(art), edge);
});

test("resizing throughout the interactive half of arrival still hands control to the gallery", async t => {
  const { createCorridorArrival } = await import("../../src/lobby/corridorArrival.ts");
  const { PerspectiveCamera, Texture } = await import("three");
  const { reduceStartLobbyHandoff } = await loadHandoff();
  let now = 0;
  t.mock.method(performance, "now", () => now);
  globalThis.document = { hidden: false, createElement: () => ({
    getContext: () => ({ fillRect() {}, fillText() {} }),
  }) };
  globalThis.getComputedStyle = () => ({ getPropertyValue: () => "sans-serif" });
  t.after(() => {
    delete globalThis.document;
    delete globalThis.getComputedStyle;
  });

  const renderer = { backend: {}, getRenderTarget: () => null, setRenderTarget() {}, render() {} };
  const pipeline = { render() {} };
  const plate = new Texture();
  let state = { phase: "preparing" };
  const events = [];
  const dispatch = type => () => {
    events.push(type);
    state = reduceStartLobbyHandoff(state, { type });
  };
  const arrival = createCorridorArrival(renderer, new PerspectiveCamera(), {
    onFirstFrame: dispatch("arrival-drawn"),
    onMovementReady: dispatch("movement-ready"),
    onLiveFrame: dispatch("reveal-finished"),
    onError: assert.fail,
  });
  t.after(() => arrival.dispose());
  for (let i = 0; i < 40 && state.phase !== "entered"; i++) {
    now += 80;
    arrival.render(pipeline, plate, { x: i < 14 ? 1200 : 1200 + i, y: 800 });
  }
  assert.deepEqual(events, ["arrival-drawn", "movement-ready", "reveal-finished"]);
  assert.equal(state.phase, "entered");
});
