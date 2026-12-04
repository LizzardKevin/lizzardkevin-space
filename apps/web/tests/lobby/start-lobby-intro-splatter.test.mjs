import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { FontLoader } from "three/addons/loaders/FontLoader.js";
import { Vector3 } from "three";
import {
  START_LOBBY_INTRO_ASSEMBLED_CLOCK_S,
  START_LOBBY_INTRO_TOTAL_MS,
  START_LOBBY_INTRO_WIPE_MS,
  planLobbyShardFlight,
  resolveLobbyIntroWipe,
  sampleLobbyLetterIntro,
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

test("the complete word is readable before it breaks outward and then reassembles", () => {
  const impact = 620;
  let previousOpening = 1;
  for (let index = 0; index < 5; index += 1) {
    assert.deepEqual(sampleLobbyLetterIntro(index, START_LOBBY_INTRO_WIPE_MS), { alpha: 1, open: 0 });
    const letter = sampleLobbyLetterIntro(index, impact);
    assert.ok(letter.open <= previousOpening, "the fracture crosses the word from left to right");
    const widest = sampleLobbyLetterIntro(index, 1040).open;
    assert.ok(widest > 0.98 && widest > letter.open);
    const returning = sampleLobbyLetterIntro(index, 1530).open;
    assert.ok(returning > 0 && returning < widest);
    previousOpening = letter.open;
  }
  assert.ok(sampleLobbySignatureIntro(1040).lift > 0.45);
});

test("the pieces fan into different directions and depths from the visible letter", () => {
  const pivots = [{x: -0.51, y: 0.55}, {x: 0.48, y: 0.50}, {x: -0.42, y: -0.52}, {x: 0.55, y: -0.47}];
  for (let letter = 0; letter < 5; letter++) {
    const flights = pivots.map((pivot, i) => planLobbyShardFlight(letter, i, pivot));
    for (const [i, flight] of flights.entries()) {
      assert.equal(Math.sign(flight.x), Math.sign(pivots[i].x));
      assert.equal(Math.sign(flight.y), Math.sign(pivots[i].y));
    }
    assert.ok(Math.max(...flights.map(f => f.z)) - Math.min(...flights.map(f => f.z)) > 0.5);
  }
});

test("skipping, revisiting and reduced motion use the same exact intact end pose", () => {
  assert.equal(START_LOBBY_INTRO_ASSEMBLED_CLOCK_S, START_LOBBY_INTRO_TOTAL_MS / 1000);
  assert.deepEqual(sampleLobbySignatureIntro(0), { alpha: 0, open: 1, lift: 1 });
  for (let index = 0; index < 5; index += 1) {
    assert.deepEqual(sampleLobbyLetterIntro(index, 0), { alpha: 0, open: 0 });
    assert.deepEqual(sampleLobbyLetterIntro(index, START_LOBBY_INTRO_TOTAL_MS), { alpha: 1, open: 0 });
  }
  assert.deepEqual(sampleLobbySignatureIntro(START_LOBBY_INTRO_TOTAL_MS), { alpha: 1, open: 0, lift: 0 });
});

test("the opening white field clears before the first fracture", () => {
  assert.deepEqual(resolveLobbyIntroWipe(0), { opacity: 1, active: true });
  let previousOpacity = 1;
  for (let elapsed = 0; elapsed < START_LOBBY_INTRO_WIPE_MS; elapsed += 25) {
    const { opacity } = resolveLobbyIntroWipe(elapsed);
    assert.ok(opacity <= previousOpacity);
    previousOpacity = opacity;
  }
  assert.deepEqual(resolveLobbyIntroWipe(START_LOBBY_INTRO_WIPE_MS), { opacity: 0, active: false });
  assert.equal(sampleLobbyLetterIntro(0, START_LOBBY_INTRO_WIPE_MS).open, 0);
});
