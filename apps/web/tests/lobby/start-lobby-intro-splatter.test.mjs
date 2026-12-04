import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { FontLoader } from "three/addons/loaders/FontLoader.js";
import { Euler, Matrix4, PerspectiveCamera, Quaternion, Vector3 } from "three";
import {
  START_LOBBY_INTRO_ASSEMBLED_CLOCK_S,
  START_LOBBY_INTRO_TOTAL_MS,
  START_LOBBY_INTRO_WIPE_MS,
  planLobbyShardFlight,
  resolveLobbyIntroWipe,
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
    assert.ok(Math.hypot(first.x - start.x, first.y - start.y) < Math.hypot(second.x - first.x, second.y - first.y));
    assert.deepEqual(end, { ...home, depth: 0, pitch: 0, yaw: 0, roll: 0, alpha: 1, settled: true });
  }
  assert.equal(directions.size, 4);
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
          const start = sampleLobbyShardFlight(flight, from, 0);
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
          for (let travel = 0.22; travel < 0.53 && !enteredWhileFading; travel += 0.03) {
            const elapsed = flight.startMs + travel * (flight.endMs - flight.startMs);
            const pose = sampleLobbyShardFlight(flight, from, elapsed);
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

test("the signature fades in as the shards land, after they cross its line", () => {
  assert.equal(sampleLobbySignatureIntro(1450).alpha, 0);
  const { alpha } = sampleLobbySignatureIntro(1740);
  assert.ok(alpha > 0 && alpha < 1);
  assert.equal(sampleLobbySignatureIntro(2000).alpha, 1);
});

test("skipping, revisiting and reduced motion use the same exact intact end pose", () => {
  assert.equal(START_LOBBY_INTRO_ASSEMBLED_CLOCK_S, START_LOBBY_INTRO_TOTAL_MS / 1000);
  assert.deepEqual(sampleLobbySignatureIntro(0), { alpha: 0, open: 1, lift: 1 });
  const home = { x: 0.34, y: -0.16 };
  const terminal = { ...home, depth: 0, pitch: 0, yaw: 0, roll: 0, alpha: 1, settled: true };
  for (let letter = 0; letter < 5; letter += 1) {
    for (let shard = 0; shard < 7; shard += 1) {
      const flight = planLobbyShardFlight(letter, shard, home);
      assert.deepEqual(sampleLobbyShardFlight(flight, home, START_LOBBY_INTRO_TOTAL_MS), terminal);
    }
  }
  assert.deepEqual(sampleLobbySignatureIntro(START_LOBBY_INTRO_TOTAL_MS), { alpha: 1, open: 0, lift: 0 });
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
