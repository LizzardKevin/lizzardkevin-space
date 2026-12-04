import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { FontLoader } from "three/addons/loaders/FontLoader.js";
import { Euler, Matrix4, Mesh, MeshToonMaterial, Object3D, PerspectiveCamera, Quaternion, Scene, Vector3, Vector4 } from "three";
import { createLobbySignatureFocus } from "../../src/lobby/startLobbySignatureFocus.ts";
import {
  START_LOBBY_INTRO_ASSEMBLED_CLOCK_S,
  START_LOBBY_INTRO_TOTAL_MS,
  START_LOBBY_INTRO_WIPE_MS,
  applyLobbySignatureScale,
  planLobbyShardFlight,
  resolveLobbyIntroWipe,
  sampleLobbyIntroDefocus,
  sampleLobbyShardFlight,
  setLobbyShardLocalPosition,
  sampleLobbySignatureIntro,
} from "../../src/lobby/startLobbyIntroShatter.ts";
import {
  SPACE_GLYPH_CUTS,
  createCenteredLobbyTextGeometry,
  splitLobbyGlyphGeometry,
} from "../../src/lobby/startLobbyGlyphCuts.ts";

const font = new FontLoader().parse(JSON.parse(readFileSync(
  new URL("../../../../node_modules/three/examples/fonts/helvetiker_bold.typeface.json", import.meta.url),
  "utf8",
)));

function signedVolume(geometry) {
  const position = geometry.getAttribute("position");
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  let volume = 0;
  for (let index = 0; index < position.count; index += 3) {
    a.fromBufferAttribute(position, index);
    b.fromBufferAttribute(position, index + 1);
    c.fromBufferAttribute(position, index + 2);
    volume += a.dot(b.cross(c)) / 6;
  }
  return volume;
}

function inspectGlyphShell(geometry) {
  const position = geometry.getAttribute("position");
  const points = [];
  const neighbors = new Map();
  const edgeBalances = new Map();
  function addEdge(balances, from, to, count) {
    if (from === to) return;
    const start = Math.min(from, to);
    const end = Math.max(from, to);
    const key = start + ":" + end;
    const balance = (balances.get(key)?.balance ?? 0) + (from === start ? count : -count);
    if (balance === 0) balances.delete(key);
    else balances.set(key, { start, end, balance });
  }
  for (let index = 0; index < position.count; index += 3) {
    const indices = Array.from({ length: 3 }, (_, corner) => {
      const point = new Vector3().fromBufferAttribute(position, index + corner);
      const existing = points.findIndex((candidate) => candidate.distanceToSquared(point) < 4e-12);
      return existing < 0 ? points.push(point) - 1 : existing;
    });
    for (const [corner, from] of indices.entries()) {
      const to = indices[(corner + 1) % 3];
      if (!neighbors.has(from)) neighbors.set(from, new Set());
      neighbors.get(from).add(to);
      addEdge(edgeBalances, from, to, 1);
    }
  }
  const visited = new Set();
  const pending = [0];
  while (pending.length) {
    const index = pending.pop();
    if (visited.has(index)) continue;
    visited.add(index);
    pending.push(...neighbors.get(index));
  }

  // Cap triangulation can join several collinear boundary edges as one long edge.
  const seams = new Map();
  const delta = new Vector3();
  const direction = new Vector3();
  for (const { start, end, balance } of edgeBalances.values()) {
    direction.subVectors(points[end], points[start]);
    const length = direction.length();
    direction.divideScalar(length);
    const chain = [{ index: start, along: 0 }, { index: end, along: length }];
    for (const [index, point] of points.entries()) {
      delta.subVectors(point, points[start]);
      const along = delta.dot(direction);
      if (along <= 2e-6 || along >= length - 2e-6) continue;
      if (delta.addScaledVector(direction, -along).lengthSq() < 4e-12) chain.push({ index, along });
    }
    chain.sort((lhs, rhs) => lhs.along - rhs.along);
    for (let index = 1; index < chain.length; index += 1) {
      addEdge(seams, chain[index - 1].index, chain[index].index, balance);
    }
  }
  return { connected: visited.size, vertices: points.length, openEdges: seams.size };
}

test("each real SPACE glyph fractures into seven connected volumes with substantial cut faces", () => {
  for (const letter of "SPACE") {
    const original = createCenteredLobbyTextGeometry(letter, font, 1.24, 0.32);
    const originalVolume = signedVolume(original);
    const pieces = splitLobbyGlyphGeometry(original, SPACE_GLYPH_CUTS[letter]);
    assert.equal(pieces.length, 7, letter + " fragment count");
    const volumes = [];
    const cutDirections = new Set();
    for (const [index, { geometry, pivot }] of pieces.entries()) {
      const pieceVolume = signedVolume(geometry);
      volumes.push(pieceVolume);
      assert.ok(pieceVolume / originalVolume > 0.06, letter + " pieces have no slivers");
      const { connected, vertices, openEdges } = inspectGlyphShell(geometry);
      assert.equal(connected, vertices, letter + " stays connected");
      assert.equal(openEdges, 0, letter + " piece " + index + " is sealed");
      const cuts = geometry.groups.find((group) => group.materialIndex === 2);
      assert.ok(cuts?.count >= 6, letter + " has a solid cut face");
      const normals = geometry.getAttribute("normal");
      for (let index = cuts.start; index < cuts.start + cuts.count; index += 3) {
        const direction = Math.atan2(normals.getY(index), normals.getX(index));
        cutDirections.add(Math.round(((direction + Math.PI) % Math.PI) * 180 / Math.PI));
      }
      assert.ok(pivot.toArray().every(Number.isFinite));
    }
    assert.ok(Math.max(...volumes) / Math.min(...volumes) > 1.65, letter + " has visibly varied sizes");
    assert.ok(cutDirections.size >= 4, letter + " cut faces follow multiple directions");
    const volume = volumes.reduce((sum, pieceVolume) => sum + pieceVolume, 0);
    assert.ok(Math.abs(volume - originalVolume) < 2e-6, letter + " preserves the font geometry's volume");
  }
});

test("shards enter in a staggered nonlinear flight without a preassembled title", () => {
  const letters = Array.from({ length: 5 }, (_, letter) => Array.from({ length: 7 }, (_, shard) =>
    planLobbyShardFlight(letter, shard, { x: (shard % 3 - 1) / 3, y: (shard % 4 - 1.5) / 3 }),
  ));
  const flights = letters.flat();
  assert.ok(new Set(flights.map((flight) => flight.startMs)).size >= 20);
  assert.ok(new Set(flights.map((flight) => flight.endMs)).size >= 20);
  assert.ok(Math.max(...flights.map((flight) => flight.endMs)) <= START_LOBBY_INTRO_TOTAL_MS);
  const home = { x: 0.23, y: -0.18 };
  const directions = new Set();
  for (const flight of flights) {
    const start = sampleLobbyShardFlight(flight, home, 0);
    const first = sampleLobbyShardFlight(flight, home, flight.startMs + (flight.endMs - flight.startMs) * 0.3);
    const second = sampleLobbyShardFlight(flight, home, flight.startMs + (flight.endMs - flight.startMs) * 0.6);
    const end = sampleLobbyShardFlight(flight, home, flight.endMs);
    assert.ok(Math.max(Math.abs(start.x), Math.abs(start.y)) > 1.25);
    directions.add(Math.abs(start.x) > Math.abs(start.y) ? "x" + Math.sign(start.x) : "y" + Math.sign(start.y));
    assert.equal(start.alpha, 0);
    assert.equal(start.settled, false);
    assert.ok(first.alpha > 0 && first.alpha < second.alpha);
    const chord = (first.x - start.x) * (end.y - start.y) - (first.y - start.y) * (end.x - start.x);
    assert.ok(Math.abs(chord) > 0.01, "the moving piece leaves the straight path");
    let previous = start;
    let previousDistance = Infinity;
    for (let step = 1; step <= 8; step += 1) {
      const pose = sampleLobbyShardFlight(flight, home, flight.startMs + (flight.endMs - flight.startMs) * step / 10);
      const distance = Math.hypot(pose.x - previous.x, pose.y - previous.y);
      assert.ok(distance < previousDistance, "equal time steps cover progressively less distance");
      previous = pose;
      previousDistance = distance;
    }
    assert.deepEqual(end, { ...home, depth: 0, pitch: 0, yaw: 0, roll: 0, alpha: 1, settled: true });
  }
  assert.equal(directions.size, 4);
});

test("each shard makes one small rebound of the same screen height in portrait and ultrawide", () => {
  const home = { x: 0.23, y: -0.18 };
  for (const aspect of [9 / 19, 1, 16 / 9, 32 / 9]) {
    for (let letter = 0; letter < 5; letter += 1) {
      for (let shard = 0; shard < 7; shard += 1) {
        const flight = planLobbyShardFlight(letter, shard, { x: (shard % 3 - 1) / 3, y: (shard % 4 - 1.5) / 3 });
        const towardHomeX = home.x - flight.entryX;
        const towardHomeY = home.y - flight.entryY;
        const duration = flight.endMs - flight.startMs;
        const crossing = flight.startMs + duration * 0.8;
        const deltaTime = duration * 1e-4;
        const justBefore = sampleLobbyShardFlight(flight, home, crossing - deltaTime, aspect);
        const justAfter = sampleLobbyShardFlight(flight, home, crossing + deltaTime, aspect);
        const approachMotion = { x: (home.x - justBefore.x) * aspect, y: home.y - justBefore.y };
        const reboundMotion = { x: (justAfter.x - home.x) * aspect, y: justAfter.y - home.y };
        const approachDistance = Math.hypot(approachMotion.x, approachMotion.y);
        assert.ok(approachDistance > 1e-6, "cross the landing point with nonzero speed");
        assert.ok(
          Math.hypot(approachMotion.x - reboundMotion.x, approachMotion.y - reboundMotion.y) < approachDistance * 0.01,
          "velocity stays continuous through the crossing",
        );
        for (const pose of [justBefore, justAfter]) {
          assert.ok(Math.max(Math.abs(pose.depth), Math.abs(pose.pitch), Math.abs(pose.yaw), Math.abs(pose.roll)) < 1e-5);
        }
        const travel = [];
        for (let step = 0; step <= 40; step += 1) {
          const elapsed = flight.startMs + (flight.endMs - flight.startMs) * step / 40;
          const pose = sampleLobbyShardFlight(flight, home, elapsed, aspect);
          travel.push({
            forward: (pose.x - home.x) * towardHomeX * aspect ** 2 + (pose.y - home.y) * towardHomeY,
            distance: Math.hypot((pose.x - home.x) * aspect, pose.y - home.y),
          });
        }
        assert.ok(travel.slice(0, 32).every((pose) => pose.forward < 0), "never overshoot during the approach");
        assert.ok(travel[32].distance < 1e-10, "reach exact alignment once at the end of the approach");
        assert.ok(travel.slice(33, 40).every((pose) => pose.forward > 0), "rebound always stays beyond the landing point");
        assert.ok(travel.slice(33, 37).every((pose, i) => pose.distance > travel[32 + i].distance));
        assert.ok(travel.slice(37).every((pose, i) => pose.distance < travel[36 + i].distance));
        const screenDistance = Math.hypot(towardHomeX * aspect, towardHomeY);
        assert.ok(travel[36].distance > 0.006, "the overshoot is visible");
        assert.ok(travel[36].distance <= Math.min(0.012, screenDistance * 0.012) + 1e-10, "one gentle overshoot");
        assert.equal(travel[40].distance, 0);
      }
    }
  }
});

test("the approach decelerates in projected screen pixels at narrow and ultrawide aspects", () => {
  for (const aspect of [9 / 19, 1, 16 / 9, 32 / 9]) {
    for (let letter = 0; letter < 5; letter += 1) {
      for (let shard = 0; shard < 7; shard += 1) {
        const flight = planLobbyShardFlight(letter, shard, { x: (shard % 3 - 1) / 3, y: (shard % 4 - 1.5) / 3 });
        const home = { x: (letter - 2) * Math.min(0.32, 0.24 / aspect), y: -0.25 };
        let last = sampleLobbyShardFlight(flight, home, 0, aspect);
        let lastDistance = Infinity;
        for (let step = 1; step <= 80; step += 1) {
          const pose = sampleLobbyShardFlight(flight, home, flight.startMs + (flight.endMs - flight.startMs) * step * 0.01, aspect);
          const distance = Math.hypot((pose.x - last.x) * aspect, pose.y - last.y);
          assert.ok(distance < lastDistance, "flight continually slows in screen pixels at aspect " + aspect);
          last = pose;
          lastDistance = distance;
        }
      }
    }
  }
});

test("every real shard starts wholly beyond the viewport and is translucent during entry", () => {
  const shards = Array.from("SPACE", (letter) => {
    const glyph = createCenteredLobbyTextGeometry(letter, font, 1.24, 0.32);
    return { glyph, pieces: splitLobbyGlyphGeometry(glyph, SPACE_GLYPH_CUTS[letter]) };
  });
  const width = shards.reduce((total, { glyph }) => total + glyph.boundingBox.max.x - glyph.boundingBox.min.x, 0) + 0.25;
  const camera = new PerspectiveCamera(34, 1, 0.1, 40);
  camera.position.set(0, 0.1, 11.5);
  camera.updateMatrixWorld();
  for (const aspect of [9 / 19, 1, 16 / 9, 32 / 9]) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    const scale = Math.min(1, aspect / 1.18);
    for (const tilt of [0, -Math.PI / 30, Math.PI / 30]) {
      const scene = new Matrix4().compose(new Vector3(), new Quaternion().setFromEuler(new Euler(tilt, -tilt, 0)), new Vector3().setScalar(scale));
      let cursor = -width / 2;
      for (const [letter, { glyph, pieces }] of shards.entries()) {
        const glyphWidth = glyph.boundingBox.max.x - glyph.boundingBox.min.x;
        const letterToWorld = scene.clone().multiply(new Matrix4().makeTranslation(cursor + glyphWidth / 2, -0.72, 0));
        const worldToLetter = letterToWorld.clone().invert();
        cursor += glyphWidth + 0.0625;
        for (const [shard, { geometry, pivot }] of pieces.entries()) {
          const from = pivot.clone().applyMatrix4(letterToWorld).applyMatrix4(camera.matrixWorldInverse);
          const restDepth = from.z;
          from.applyMatrix4(camera.projectionMatrix);
          const flight = planLobbyShardFlight(letter, shard, pivot);
          const start = sampleLobbyShardFlight(flight, from, 0, aspect);
          const local = new Vector3();
          const rotation = new Euler(start.pitch, start.yaw, start.roll);
          const position = geometry.getAttribute("position");
          const axis = Math.abs(start.x) > Math.abs(start.y) ? "x" : "y";
          const side = Math.sign(start[axis]);
          const projected = new Vector3();
          setLobbyShardLocalPosition(local, start, restDepth, camera, worldToLetter);
          for (let vertex = 0; vertex < position.count; vertex += 1) {
            projected.fromBufferAttribute(position, vertex).sub(pivot).applyEuler(rotation)
              .add(local).applyMatrix4(letterToWorld).project(camera);
            assert.ok(side * projected[axis] > 1, aspect + " letter " + letter + " shard " + shard);
          }

          let enteredWhileFading = false;
          for (let travel = 0.04; travel < 0.39 && !enteredWhileFading; travel += 0.02) {
            const elapsed = flight.startMs + travel * (flight.endMs - flight.startMs);
            const pose = sampleLobbyShardFlight(flight, from, elapsed, aspect);
            setLobbyShardLocalPosition(local, pose, restDepth, camera, worldToLetter);
            rotation.set(pose.pitch, pose.yaw, pose.roll);
            for (let vertex = 0; vertex < position.count; vertex += 1) {
              projected.fromBufferAttribute(position, vertex).sub(pivot).applyEuler(rotation)
                .add(local).applyMatrix4(letterToWorld).project(camera);
              if (Math.max(Math.abs(projected.x), Math.abs(projected.y)) < 1) {
                enteredWhileFading = pose.alpha > 0 && pose.alpha < 1;
                break;
              }
            }
          }
          assert.ok(enteredWhileFading, aspect + " shows a fading letter " + letter + " shard " + shard);
        }
      }
    }
  }
});

test("the signature visibly grows and sharpens while it fades in during the shard landings", () => {
  assert.equal(sampleLobbySignatureIntro(1450).alpha, 0);
  let previous = sampleLobbySignatureIntro(1510);
  for (let elapsed = 1540; elapsed <= 1990; elapsed += 30) {
    const pose = sampleLobbySignatureIntro(elapsed);
    assert.ok(pose.alpha > previous.alpha && pose.alpha < 1);
    assert.ok(pose.scale > previous.scale && pose.scale < 1);
    assert.ok(pose.defocus < previous.defocus && pose.defocus > 0);
    previous = pose;
  }
  const early = sampleLobbySignatureIntro(1740);
  const later = sampleLobbySignatureIntro(1860);
  assert.ok(early.alpha >= 0.4 && early.scale <= 0.65, "the shorter signature is visible mid-entry");
  assert.ok(later.alpha >= 0.75 && later.scale - early.scale > 0.12, "the visible signature continues growing");
  assert.equal(sampleLobbySignatureIntro(2020).alpha, 1);
  assert.equal(sampleLobbySignatureIntro(2070).defocus, 0);
});

test("the extruded signature grows around its final projected center without banking", () => {
  const geometry = createCenteredLobbyTextGeometry("LIZZARDKEVIN", font, 0.38, 0.32);
  const centerDepth = geometry.boundingBox.getCenter(new Vector3()).z;
  const signatureY = 0.58;
  const camera = new PerspectiveCamera(34, 1, 0.1, 40);
  camera.position.set(0, 0.1, 11.5);
  camera.updateMatrixWorld();
  const word = new Object3D();
  const vertex = new Vector3();
  const position = geometry.getAttribute("position");
  for (const aspect of [9 / 19, 16 / 9, 32 / 9]) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    for (const tilt of [-Math.PI / 30, 0, Math.PI / 30]) {
      const orientation = new Quaternion().setFromEuler(new Euler(tilt, -tilt, 0));
      const parent = new Matrix4().compose(new Vector3(), orientation, new Vector3().setScalar(Math.min(1, aspect / 1.18)));
      const finalAnchor = new Vector3(0, signatureY, centerDepth).applyMatrix4(parent).project(camera);
      let previousWidth = 0;
      for (const elapsed of [1600, 1740, 1860, 2020, START_LOBBY_INTRO_TOTAL_MS]) {
        const { scale } = sampleLobbySignatureIntro(elapsed);
        applyLobbySignatureScale(word, signatureY, centerDepth, scale);
        word.updateMatrix();
        assert.equal(word.quaternion.angleTo(new Quaternion()), 0);
        assert.equal(word.position.y, signatureY);
        const anchor = new Vector3(0, 0, centerDepth).applyMatrix4(word.matrix).applyMatrix4(parent).project(camera);
        assert.ok(anchor.distanceTo(finalAnchor) < 1e-12, "the center does not travel across the screen");
        let left = Infinity;
        let right = -Infinity;
        for (let index = 0; index < position.count; index += 1) {
          vertex.fromBufferAttribute(position, index).applyMatrix4(word.matrix).applyMatrix4(parent).project(camera);
          left = Math.min(left, vertex.x);
          right = Math.max(right, vertex.x);
        }
        assert.ok(right - left > previousWidth);
        previousWidth = right - left;
      }
      assert.deepEqual(word.position.toArray(), [0, signatureY, 0]);
      assert.deepEqual(word.scale.toArray(), [1, 1, 1]);
    }
  }
  geometry.dispose();
});

test("the arriving shards sharpen continuously before the first landing and signature", () => {
  assert.equal(sampleLobbyIntroDefocus(0), 1);
  let previous = 1;
  for (let ms = 160; ms <= 1240; ms += 20) {
    const defocus = sampleLobbyIntroDefocus(ms);
    assert.ok(defocus >= 0 && defocus < previous);
    previous = defocus;
  }
  assert.ok(sampleLobbyIntroDefocus(500) > 0.5);
  assert.equal(sampleLobbyIntroDefocus(1250), 0);
  assert.equal(sampleLobbyIntroDefocus(START_LOBBY_INTRO_TOTAL_MS), 0);
});

test("only the signature receives the local defocus pass and the sharp mesh takes over at rest", () => {
  const focus = createLobbySignatureFocus();
  const scene = new Scene();
  const word = new Mesh(createCenteredLobbyTextGeometry("LIZZARDKEVIN", font, 0.38, 0.32), new MeshToonMaterial());
  const camera = new PerspectiveCamera(34, 16 / 9, 0.1, 40);
  camera.position.z = 11.5;
  scene.add(word, focus.quad);
  const viewport = new Vector4(0, 0, 1920, 1080);
  const scissor = viewport.clone();
  let scissorTest = false;
  let copies = 0;
  const renderer = {
    domElement: { width: 1920, height: 1080 },
    getPixelRatio: () => 1,
    getViewport: out => out.copy(viewport),
    getScissor: out => out.copy(scissor),
    getScissorTest: () => scissorTest,
    setViewport: (...args) => args.length === 1 ? viewport.copy(args[0]) : viewport.set(...args),
    setScissor: (...args) => args.length === 1 ? scissor.copy(args[0]) : scissor.set(...args),
    setScissorTest: enabled => { scissorTest = enabled; },
    render: (_, cropCamera) => {
      assert.ok(word.layers.test(cropCamera.layers));
      assert.ok(!focus.quad.layers.test(cropCamera.layers));
      assert.ok(!word.layers.test(camera.layers));
      assert.ok(scissorTest && scissor.z < 1920 && scissor.w < 1080);
    },
    copyFramebufferToTexture: () => { copies++; },
  };
  focus.render(renderer, scene, camera, word, 1920, 1080, 4, 0.5);
  assert.deepEqual(viewport.toArray(), [0, 0, 1920, 1080]);
  assert.deepEqual(scissor.toArray(), viewport.toArray());
  assert.equal(scissorTest, false);
  assert.equal(word.material.opacity, 0.5);
  assert.ok(focus.quad.visible);
  focus.render(renderer, scene, camera, word, 1920, 1080, 0, 1);
  assert.equal(copies, 1);
  assert.ok(!focus.quad.visible && word.layers.test(camera.layers));
  focus.dispose();
  word.material.dispose();
  word.geometry.dispose();
});

test("skipping, revisiting and reduced motion use the same exact intact end pose", () => {
  assert.equal(START_LOBBY_INTRO_ASSEMBLED_CLOCK_S, START_LOBBY_INTRO_TOTAL_MS / 1000);
  assert.deepEqual(sampleLobbySignatureIntro(0), { alpha: 0, scale: 0.23, defocus: 1 });
  const home = { x: 0.34, y: -0.16 };
  const terminal = { ...home, depth: 0, pitch: 0, yaw: 0, roll: 0, alpha: 1, settled: true };
  for (let letter = 0; letter < 5; letter += 1) {
    for (let shard = 0; shard < 7; shard += 1) {
      const flight = planLobbyShardFlight(letter, shard, home);
      assert.deepEqual(sampleLobbyShardFlight(flight, home, START_LOBBY_INTRO_TOTAL_MS), terminal);
    }
  }
  assert.deepEqual(sampleLobbySignatureIntro(START_LOBBY_INTRO_TOTAL_MS), { alpha: 1, scale: 1, defocus: 0 });
});

test("the opening white field clears before the title assembles", () => {
  assert.deepEqual(resolveLobbyIntroWipe(0), { opacity: 1, active: true });
  let previousOpacity = 1;
  for (let elapsed = 0; elapsed < START_LOBBY_INTRO_WIPE_MS; elapsed += 25) {
    const { opacity } = resolveLobbyIntroWipe(elapsed);
    assert.ok(opacity <= previousOpacity);
    previousOpacity = opacity;
  }
  assert.deepEqual(resolveLobbyIntroWipe(START_LOBBY_INTRO_WIPE_MS), { opacity: 0, active: false });
  const flight = planLobbyShardFlight(0, 0, { x: 0.2, y: 0.2 });
  assert.equal(sampleLobbyShardFlight(flight, { x: 0, y: 0 }, START_LOBBY_INTRO_WIPE_MS).settled, false);
});
