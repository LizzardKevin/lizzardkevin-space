import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { FontLoader } from "three/addons/loaders/FontLoader.js";
import { Vector3 } from "three";
import {
  START_LOBBY_INTRO_ASSEMBLED_CLOCK_S,
  START_LOBBY_INTRO_TOTAL_MS,
  START_LOBBY_INTRO_WIPE_MS,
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

function connectedVertexCount(geometry) {
  const position = geometry.getAttribute("position");
  const neighbors = new Map();
  for (let index = 0; index < position.count; index += 3) {
    const keys = Array.from({ length: 3 }, (_, corner) => {
      const vertex = index + corner;
      return [position.getX(vertex), position.getY(vertex), position.getZ(vertex)]
        .map((coordinate) => Math.round(coordinate * 1e6)).join(",");
    });
    for (const key of keys) {
      if (!neighbors.has(key)) neighbors.set(key, new Set());
      keys.forEach((neighbor) => neighbors.get(key).add(neighbor));
    }
  }
  const visited = new Set();
  const pending = [neighbors.keys().next().value];
  while (pending.length) {
    const key = pending.pop();
    if (visited.has(key)) continue;
    visited.add(key);
    pending.push(...neighbors.get(key));
  }
  return [visited.size, neighbors.size];
}

test("each real SPACE glyph becomes two substantial and connected volumes with solid cut faces", () => {
  for (const letter of "SPACE") {
    const original = createCenteredLobbyTextGeometry(letter, font, 1.24, 0.32);
    const originalVolume = signedVolume(original);
    const pieces = splitLobbyGlyphGeometry(original, SPACE_GLYPH_CUTS[letter]);
    assert.equal(pieces.length, 2);
    let volume = 0;
    for (const { geometry, pivot } of pieces) {
      const pieceVolume = signedVolume(geometry);
      assert.ok(pieceVolume / originalVolume > 0.23, letter + " has a visibly substantial piece");
      volume += pieceVolume;
      const [connected, total] = connectedVertexCount(geometry);
      assert.equal(connected, total, letter + " stays connected");
      assert.ok(geometry.groups.find((group) => group.materialIndex === 2)?.count >= 6, letter + " has a solid cut face");
      assert.ok(pivot.toArray().every(Number.isFinite));
    }
    assert.ok(Math.abs(volume - originalVolume) < 2e-6, letter + " preserves the font geometry's volume");
  }
});

test("the title stays within the design spread and reads from left to right during assembly", () => {
  const elapsed = START_LOBBY_INTRO_WIPE_MS;
  const signature = sampleLobbySignatureIntro(elapsed);
  assert.ok(signature.alpha > 0.9, "the signature leads the reveal");
  assert.ok(signature.lift > 0.6, "the signature stays above the upper cuts at full reveal");
  let previousAlpha = 1;
  for (let index = 0; index < 5; index += 1) {
    const letter = sampleLobbyLetterIntro(index, elapsed);
    assert.ok(letter.alpha > 0.78 && letter.alpha <= previousAlpha, "the cascade remains readable across the word");
    assert.ok(letter.open > 0.35 && letter.open < 0.85, "the clear field reveals visibly separated pieces");
    previousAlpha = letter.alpha;
  }
});

test("skipping, revisiting and reduced motion use the same exact intact end pose", () => {
  assert.equal(START_LOBBY_INTRO_ASSEMBLED_CLOCK_S, START_LOBBY_INTRO_TOTAL_MS / 1000);
  assert.deepEqual(sampleLobbySignatureIntro(0), { alpha: 0, open: 1, lift: 1 });
  for (let index = 0; index < 5; index += 1) {
    assert.deepEqual(sampleLobbyLetterIntro(index, 0), { alpha: 0, open: 1 });
    assert.deepEqual(sampleLobbyLetterIntro(index, START_LOBBY_INTRO_TOTAL_MS), { alpha: 1, open: 0 });
  }
  assert.deepEqual(sampleLobbySignatureIntro(START_LOBBY_INTRO_TOTAL_MS), { alpha: 1, open: 0, lift: 0 });
});

test("the opening white field fades monotonically and gives way while the glyphs are still open", () => {
  assert.deepEqual(resolveLobbyIntroWipe(0), { opacity: 1, active: true });
  let previousOpacity = 1;
  for (let elapsed = 0; elapsed < START_LOBBY_INTRO_WIPE_MS; elapsed += 25) {
    const { opacity } = resolveLobbyIntroWipe(elapsed);
    assert.ok(opacity <= previousOpacity);
    previousOpacity = opacity;
  }
  assert.deepEqual(resolveLobbyIntroWipe(START_LOBBY_INTRO_WIPE_MS), { opacity: 0, active: false });
  assert.ok(sampleLobbyLetterIntro(4, START_LOBBY_INTRO_WIPE_MS).open > 0);
});
