import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createHash } from "node:crypto";
import title from "../../src/lobby/spaceInkTitle.generated.json" with { type: "json" };
import { Euler, Matrix4, Mesh, PerspectiveCamera, Quaternion, Vector3, Vector4 } from "three";
import { LobbyTypeHover } from "../../src/lobby/startLobbyTypeHover.ts";
import { LOBBY_CLICK, LOBBY_HOVER, LOBBY_OUTLINES, LOBBY_GLASS, LOBBY_FINISHES, initialGlassSettings } from "../../src/lobby/lobbyGlassProfiles.ts";
import { createLobbyGlass, mapLobbyGlass } from "../../src/lobby/lobbyGlass.ts";
import { SPACE_SMOKE } from "../../src/styles/spaceOptics.ts";
import { createLobbyLetterLayout } from "../../src/lobby/startLobbyLetterLayout.ts";
import { buildCorridorShell, corridorCuts, FOCUS_RANGE } from "../../src/lobby/corridorShards.ts";
import { createCorridorView } from "../../src/lobby/corridorView.ts";
import {
  CORRIDOR_DEPTH_COMPRESSION, CORRIDOR_LOCK, CORRIDOR_MOVEMENT, planCorridorFlight, sampleCorridorFlight,
} from "../../src/lobby/galleryPassageMotion.ts";
import {
  LobbyShatterClock,
  LOBBY_DIVE_MS,
  START_LOBBY_INTRO_ASSEMBLED_CLOCK_S,
  START_LOBBY_INTRO_TOTAL_MS,
  START_LOBBY_INTRO_WIPE_MS,
  lobbyDiveDistance,
  sampleLobbyDive,
  planLobbyShardFlight,
  resolveLobbyIntroWipe,
  sampleLobbyIntroDefocus,
  sampleLobbyDefocus,
  sampleLobbyShardFlight,
  setLobbyShardLocalPosition,
} from "../../src/lobby/startLobbyIntroShatter.ts";
import {
  inkShapes,
  createCenteredLobbyTextGeometry,
  splitLobbyGlyphGeometry,
} from "../../src/lobby/startLobbyGlyphCuts.ts";

test("the sculpted title uses the approved SPACE Ink file, kerning and contextual double z", () => {
  const root = new URL("../../public/fonts/space-ink/", import.meta.url);
  const file = readFileSync(new URL("SPACE-Ink.woff2", root));
  assert.equal(createHash("sha256").update(file).digest("hex"), title.sha256,
    "Regenerate the physical title from the matching font with scripts/generate-space-ink-title.py");
  assert.match(title.source, /SPACE Ink Version 1\.321/);
  assert.match(readFileSync(new URL("OFL.txt", root), "utf8"), /SIL OPEN FONT LICENSE/i);
  assert.equal(Object.keys(title.rows).join(" "), "LizzardKevin SPACE");
  const shaped = title.rows.LizzardKevin;
  assert.equal(shaped.map(g => g.key[0]).join(""), "LizzardKevin");
  assert.deepEqual(shaped.slice(2,4).map(g => g.key), ["z","z.alt"]);
  assert.notDeepEqual(title.outlines.z, title.outlines["z.alt"]);
  assert.deepEqual(shaped.map(g => g.x), [0,614,918,1493,2080,2682,3221,3851,4598,5200,5764,6052]);
  for (const [key, bodies] of [["L", 2], ["i", 2], ["E", 3]]) assert.equal(inkShapes(key, 1).length, bodies);
  for (const key of ["P", "A", "a", "d", "e"]) assert.equal(inkShapes(key, 1)[0].holes.length, 1);
});

test("both exits reverse the opening focus pull through the same depth aperture", () => {
  const lobby = readFileSync(new URL("../../src/lobby/StartLobby.tsx", import.meta.url), "utf8");
  assert.match(lobby, /<LobbyAperture clock=\{props.shatterClock\}/);
  assert.match(lobby, /depart\("gallery"\)/);
  assert.match(lobby, /depart\("studio"\)/);
  for (let i = 0; i <= 20; i++) {
    const progress = i / 20;
    const opening = sampleLobbyDefocus(1250 - 1110 * progress, null);
    const leaving = sampleLobbyDefocus(START_LOBBY_INTRO_TOTAL_MS, 0.13 + 0.65 * progress);
    assert.ok(Math.abs(opening - leaving) < 1e-6);
  }
  assert.equal(sampleLobbyDefocus(START_LOBBY_INTRO_TOTAL_MS, 0), 0);
  assert.equal(sampleLobbyDefocus(START_LOBBY_INTRO_TOTAL_MS, 0.8), 1);
});

test("OPT2 B resin stays smooth at rest and on hover, with no inactive display pattern", () => {
  assert.equal(LOBBY_GLASS.smoke, SPACE_SMOKE);
  assert.deepEqual(SPACE_SMOKE, {
    absorb: 0x85919c, ior: 1.75, wall: 11, transmission: 1, roughness: .10,
    dispersion: 12, coat: .89, aberration: 1, pattern: 0, haze: .2,
  });
  const material = createLobbyGlass(new LobbyTypeHover());
  assert.deepEqual(material.uniforms.smokeSkin.value.toArray(), [12, .89, 0, 1]);
  assert.equal(material.uniforms.pulse.value.z, -1);
  const shader = material.fragmentShader;
  assert.match(shader, /if \(pulse\.z >= 0\. && cap > \.01\) \{[^}]*clickLight\(/,
    "Keep the transient click light below the front face. Never sample the grid at rest or on hover.");
  assert.match(shader, /float grain = matte \*/);
  assert.doesNotMatch(shader, /(?:shell|panel) \+= [^;]*grain/);
  material.dispose();
});

test("the dive starts intact, separates both rows and carries the camera beyond every cut", () => {
  assert.equal(lobbyDiveDistance(0), 0);
  for (const [text, size] of [["SPACE", 1.24], ["LizzardKevin", 0.38]]) {
    const row = createLobbyLetterLayout(text, size);
    row.forEach(({ key, geometry, x }, letter) => {
      const positions = new Set();
      const fragments = splitLobbyGlyphGeometry(geometry, key, size);
      fragments.forEach(({ pivot, geometry: cut }, index) => {
        const flight = planLobbyShardFlight(letter, index, pivot, text.length, size);
        const at = t => sampleLobbyDive(flight, pivot, x, t);
        assert.ok(Object.values(at(0)).every(value => value === 0));
        positions.add(at(0.45).z);
        assert.ok(11.5 - lobbyDiveDistance(1) < pivot.z + at(1).z);
        cut.dispose();
      });
      assert.equal(positions.size, fragments.length);
      geometry.dispose();
    });
  }
});

test("corridor cuts cover the complete frame and foreshorten towards the far doorway", () => {
  for (const aspect of [1, 4 / 3, 16 / 10, 16 / 9, 21 / 9]) {
    const near = [], middle = [], far = [];
    let area = 0;
    const directions = new Set();
    for (const [i, { front }] of corridorCuts(aspect).entries()) {
      const center = front.reduce((sum, point) => sum.add(point), new Vector3()).divideScalar(front.length);
      const projected = Math.abs(front.reduce((sum, a, j) => {
        const b = front[(j + 1) % front.length];
        return sum + (a.x * b.y - a.y * b.x) / (a.z * b.z);
      }, 0)) / 2;
      area += projected;
      (center.z < .55 ? near : center.z < .8 ? middle : far).push(projected);
      const plan = planCorridorFlight(center.x / center.z, center.y / center.z, center.z, i, aspect);
      const from = sampleCorridorFlight(plan, 0);
      assert.equal(from.visibility, 0);
      const x = (center.x / center.z + from.x) / aspect;
      const y = center.y / center.z + from.y;
      assert.ok(Math.max(Math.abs(x), Math.abs(y)) > 1);
      directions.add(Math.abs(x) > Math.abs(y) ? Math.sign(x) : 2 * Math.sign(y));
      const landed = sampleCorridorFlight(plan, CORRIDOR_LOCK);
      assert.equal(landed.focus, 0);
      assert.equal(landed.visibility, 1);
      assert.equal(Math.hypot(landed.x, landed.y, landed.yaw, landed.pitch, landed.roll, landed.depth - 1), 0);
    }
    assert.equal(directions.size, 4);
    assert.ok(Math.abs(area - 4 * aspect) < 1e-6);
    const median = sizes => sizes.sort((a, b) => a - b)[Math.floor(sizes.length / 2)];
    assert.ok(median(near) > 1.8 * median(middle) && median(middle) > 1.8 * median(far),
      "Cut on the wall planes so adjacent depth bands differ visibly in projected area.");
  }
});

test("seated corridor vertices map onto the exact source pixels at handoff", () => {
  const { geometry, update } = buildCorridorShell(16 / 9);
  update(1);
  const { position, sourceCoord, finish } = geometry.attributes;
  let checked = 0;
  for (let i = 0; i < position.count; i++) {
    if (finish.getY(i) !== 0 || finish.getW(i) === 0) continue; // Only the projected hall, excluding backing and cut edges.
    const x = (position.getX(i) / position.getZ(i) + 1) / 2;
    const y = (1 - position.getY(i) / position.getZ(i)) / 2;
    assert.ok(Math.abs(x - sourceCoord.getX(i) / sourceCoord.getZ(i)) < 1e-6);
    assert.ok(Math.abs(y - sourceCoord.getY(i) / sourceCoord.getZ(i)) < 1e-6);
    assert.equal(finish.getZ(i), 0);
    checked++;
  }
  assert.ok(checked > 0);
  const resting = position.array.slice();
  for (const t of [CORRIDOR_LOCK, .88, .91, .94, .97]) {
    update(t);
    assert.ok(position.array.every((value, i) => Math.abs(value - resting[i]) < 1e-6),
      "A seated wall must stay still. Put impact in the light and sound, never in a camera or shell scale pulse.");
  }
  geometry.dispose();
});

test("the active view follows the player while fragments are still landing", () => {
  assert.ok(CORRIDOR_MOVEMENT < CORRIDOR_LOCK);
  for (const aspect of [4 / 3, 16 / 9, 21 / 9]) {
    const camera = new PerspectiveCamera(70, aspect, .01, 200);
    camera.position.set(-.51, 37.597, -36.868);
    camera.rotation.y = Math.PI;
    const update = createCorridorView(camera);
    const view = new Matrix4();
    update(view);
    const identity = new Matrix4();
    // The shader projects by z. The fourth row retains inverse depth in metres.
    assert.ok(view.elements.every((v, i) => i % 4 === 3 || Math.abs(v - identity.elements[i]) < 1e-9));
    const initial = camera.matrixWorld.clone();
    const [fx, fy] = [camera.projectionMatrix.elements[0], camera.projectionMatrix.elements[5]];
    camera.position.add(new Vector3(.31, .08, .78));
    camera.rotation.set(.13, Math.PI - .24, 0, "YXZ");
    const revealed = update(view);
    for (const { front } of corridorCuts(aspect)) {
      for (const p of front) {
        const projected = new Vector4(p.x / aspect, p.y, p.z, 1).applyMatrix4(view);
        const depth = 15.084 / (1 + (1 / p.z - 1) / CORRIDOR_DEPTH_COMPRESSION);
        const actual = new Vector3(p.x / aspect / p.z / fx, p.y / p.z / fy, -1)
          .multiplyScalar(depth).applyMatrix4(initial).project(camera);
        assert.ok(Math.abs(projected.x / projected.z - actual.x) < 1e-6);
        assert.ok(Math.abs(projected.y / projected.z - actual.y) < 1e-6);
      }
    }
    camera.position.set(-.51, 37.597, -36.868);
    camera.rotation.set(0, Math.PI, 0);
    assert.equal(update(view), revealed, "Returning the view must not reopen the paper field.");
  }
});

test("turning cannot expose a luminous outline around the original viewport", () => {
  const { geometry, update } = buildCorridorShell(16 / 9);
  update(.795, 1);
  const { sourceCoord, finish } = geometry.attributes;
  const indices = geometry.index.array;
  let borders = 0;
  for (let i = 3; i < indices.length; i += 3) {
    const triangle = Array.from(indices.slice(i, i + 3));
    const onBorder = [0, 1].some(axis => [0, 1].some(side =>
      triangle.filter(j => Math.abs(sourceCoord.getComponent(j, axis) / sourceCoord.getZ(j) - side) < 1e-6).length >= 2));
    if (!onBorder) continue;
    borders++;
    for (const j of triangle) {
      assert.equal(finish.getY(j), 0, "Use the live image on the viewport cut.");
      assert.ok(finish.getZ(j) <= FOCUS_RANGE + 1e-6, "Only interior fractures can emit light.");
    }
  }
  assert.ok(borders > 0);
  geometry.dispose();
});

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

function assertSolidGlyphFragments(text, size, outline) {
  for (const { key: letter } of title.rows[text]) {
    const original = createCenteredLobbyTextGeometry(letter, size, 0.32, undefined, outline);
    const originalVolume = signedVolume(original);
    const pieces = splitLobbyGlyphGeometry(original, letter, size);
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
      geometry.dispose();
    }
    assert.ok(Math.max(...volumes) / Math.min(...volumes) > 1.65, letter + " has visibly varied sizes");
    assert.ok(cutDirections.size >= 4, letter + " cut faces follow multiple directions");
    const volume = volumes.reduce((sum, pieceVolume) => sum + pieceVolume, 0);
    assert.ok(Math.abs(volume - originalVolume) < 2e-6, letter + " preserves the font geometry's volume");
    original.dispose();
  }
}

test("each real SPACE glyph fractures into seven connected volumes with substantial cut faces", () => {
  for (const outline of LOBBY_OUTLINES) assertSolidGlyphFragments("SPACE", 1.24, outline);
});

test("each real LizzardKevin glyph fractures into seven connected volumes at signature size", () => {
  for (const outline of LOBBY_OUTLINES) assertSolidGlyphFragments("LizzardKevin", 0.38, outline);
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
  const shards = createLobbyLetterLayout("SPACE", 1.24).map(({ key, geometry, x, y }) => ({
    x, y, pieces: splitLobbyGlyphGeometry(geometry, key, 1.24),
  }));
  const camera = new PerspectiveCamera(34, 1, 0.1, 40);
  camera.position.set(0, 0.1, 11.5);
  camera.updateMatrixWorld();
  for (const aspect of [9 / 19, 1, 16 / 9, 32 / 9]) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    const scale = Math.min(1, aspect / 1.18);
    for (const tilt of [0, -Math.PI / 30, Math.PI / 30]) {
      const scene = new Matrix4().compose(new Vector3(), new Quaternion().setFromEuler(new Euler(tilt, -tilt, 0)), new Vector3().setScalar(scale));
      for (const [letter, { x, y, pieces }] of shards.entries()) {
        const letterToWorld = scene.clone().multiply(new Matrix4().makeTranslation(x, y - .72, 0));
        const worldToLetter = letterToWorld.clone().invert();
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

test("the shaped lines keep the native baseline and allow room for every glass lip", () => {
  for (const [text, size, tracking] of [["LizzardKevin", .38, 41], ["SPACE", 1.24, 18]]) {
    const letters = createLobbyLetterLayout(text, size);
    const centers = [];
    let left = Infinity, right = -Infinity;
    for (const [i, {key, x, y, geometry}] of letters.entries()) {
      const source = title.rows[text][i];
      const pivot = new Vector3();
      const original = createCenteredLobbyTextGeometry(source.key, size, .32, pivot);
      assert.equal(key, source.key);
      assert.deepEqual(geometry.attributes.position.array, original.attributes.position.array);
      centers.push([x - pivot.x - (source.x + i * tracking) * size / title.cap, y - pivot.y]);
      assert.ok(Math.abs(centers[i][0] - centers[0][0]) < 1e-6);
      assert.ok(Math.abs(centers[i][1] - centers[0][1]) < 1e-6);
      const bounds = geometry.boundingBox;
      assert.ok(x + bounds.min.x > right + .009, "Keep a clear physical gap before " + key);
      left = Math.min(left, x + bounds.min.x);
      right = x + bounds.max.x;
      geometry.dispose();
      original.dispose();
    }
    assert.ok(Math.abs(right + left) < 1e-6);
    assert.ok(Math.abs(right - left - (text === "SPACE" ? 5.99 : 3.68)) < .08);
  }
});

test("both words fly during the same interval and all pieces reach their own home when skipped", () => {
  const windows = ["SPACE", "LizzardKevin"].map(word => {
    const size = word === "SPACE" ? 1.24 : 0.38;
    const flights = [...word].flatMap((_, i) => Array.from({ length: 7 }, (_, shard) =>
      planLobbyShardFlight(i, shard, { x: 0.12, y: -0.04 }, word.length, size)));
    const home = { x: 0.21, y: -0.07 };
    for (const flight of flights) {
      const initial = sampleLobbyShardFlight(flight, home, 0);
      assert.equal(initial.alpha, 0);
      assert.ok(Math.max(Math.abs(initial.x), Math.abs(initial.y)) > 1);
      const peakMs = flight.startMs + (flight.endMs - flight.startMs) * 0.9;
      const peak = sampleLobbyShardFlight(flight, home, peakMs);
      assert.ok(Math.hypot(peak.x - home.x, peak.y - home.y) <= 0.012 * size / 1.24 + 1e-8);
      assert.deepEqual(sampleLobbyShardFlight(flight, home, START_LOBBY_INTRO_TOTAL_MS),
        { ...home, depth: 0, pitch: 0, yaw: 0, roll: 0, alpha: 1, settled: true });
    }
    return [Math.min(...flights.map(f => f.startMs)), Math.max(...flights.map(f => f.endMs))];
  });
  assert.deepEqual(windows[0], windows[1], "word length cannot delay either the start or final landing");
});

test("both rows sharpen continuously before their first landing", () => {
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

test("skipping and revisiting use the same exact intact end pose", () => {
  assert.equal(START_LOBBY_INTRO_ASSEMBLED_CLOCK_S, START_LOBBY_INTRO_TOTAL_MS / 1000);
  const home = { x: 0.34, y: -0.16 };
  const terminal = { ...home, depth: 0, pitch: 0, yaw: 0, roll: 0, alpha: 1, settled: true };
  for (let letter = 0; letter < 5; letter += 1) {
    for (let shard = 0; shard < 7; shard += 1) {
      const flight = planLobbyShardFlight(letter, shard, home);
      assert.deepEqual(sampleLobbyShardFlight(flight, home, START_LOBBY_INTRO_TOTAL_MS), terminal);
    }
  }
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

test("the gateway starts on the selected shell, ripple and echo parameters", () => {
  const state = new LobbyTypeHover();
  assert.equal(LOBBY_FINISHES[state.finish.value].id, "03");
  const { hover, click } = initialGlassSettings();
  assert.deepEqual(hover, { id: "H2", name: "同心波纹", radius: 104, warp: 1.5, split: .9, period: 1560 });
  assert.deepEqual(click, { id: "C1", name: "同心回声", duration: 1220, pitch: 4.5, width: 36, brightness: 38 });
  state.update(.02, 0);
  assert.deepEqual(state.lens.toArray(), [2, 104 / 1080, 1.5 / 1080, .9 / 1080]);
  assert.deepEqual(state.matrix.toArray(), [1, 4.5 / 159, 36 / 159, .38]);
});

test("a click and hover in the empty P counter originate at the cursor even under tilt", () => {
  const center = new Vector3();
  const geometry = createCenteredLobbyTextGeometry("P", 1.24, 0.32, center);
  const surface = new Mesh(geometry);
  surface.rotation.y = 0.08;
  surface.position.set(-0.5, 0.4, 0);
  surface.visible = false; // The cut pieces are currently on screen.
  surface.updateMatrixWorld();
  const hover = new LobbyTypeHover();
  const remove = hover.register(surface);
  const camera = new PerspectiveCamera(34, 1.6, 0.1, 40);
  camera.position.z = 8;
  camera.updateMatrixWorld();
  const moveTo = (x, y) => {
    const ndc = surface.localToWorld(new Vector3(x, y, 0.345)).project(camera);
    hover.move((1 + ndc.x) * 800, (1 - ndc.y) * 500);
    hover.pick(camera, 1600, 1000);
  };
  moveTo(-0.35, -0.32);
  assert.equal(hover.surface, surface);
  assert.ok(Math.abs(hover.contact.x + 0.35) < 0.005);
  const hole = inkShapes("P", 1.24)[0].holes[0].getPoints();
  const mid = axis => (Math.min(...hole.map(p => p[axis])) + Math.max(...hole.map(p => p[axis]))) / 2;
  moveTo(mid("x") - center.x, mid("y") - center.y);
  assert.equal(hover.surface, null);
  hover.update(.04, 0);
  assert.ok(hover.field.z > .5, "The illuminated edge is within range even in a hole");
  assert.equal(hover.press(surface, camera, 1600, 1000, 0), true);
  assert.ok(Math.abs(hover.pulse.x - mid("x") + center.x) < .005);
  assert.ok(Math.abs(hover.pulse.y - mid("y") + center.y) < .005);
  remove();
  moveTo(-0.35, -0.32);
  assert.equal(hover.surface, null);
  geometry.dispose();
  surface.material.dispose();
});

test("the two rows share the same screen-space proximity boundary at three display sizes", () => {
  for (const height of [540, 1080, 1440]) for (const [key, size] of [["E", 1.24], ["i", .38]]) {
    const width = height * 16 / 9;
    const camera = new PerspectiveCamera(34, width / height, .1, 40);
    camera.position.z = 11.5;
    camera.updateMatrixWorld();
    const surface = new Mesh(createCenteredLobbyTextGeometry(key, size, .32));
    const state = new LobbyTypeHover();
    state.register(surface);
    const { position, normal } = surface.geometry.attributes;
    const edge = new Vector3(-Infinity, 0, 0);
    for (const group of surface.geometry.groups) if (group.materialIndex === 0) {
      for (let i = group.start; i < group.start + group.count; i++) {
        if (normal.getZ(i) > .9 && position.getX(i) > edge.x) edge.fromBufferAttribute(position, i);
      }
    }
    edge.project(camera);
    for (const [offset, expected] of [[30,true], [103,true], [105,false], [200,false]]) {
      state.reset();
      const x = (1 + edge.x) * width / 2 + offset * height / 1080;
      const y = (1 - edge.y) * height / 2;
      state.move(x, y);
      state.pick(camera, width, height);
      state.update(.04, 100);
      assert.equal(state.surface, null);
      assert.equal(state.field.z > 0, expected);
      assert.equal(state.press(surface, camera, width, height, 100), expected);
      if (expected) {
        const projected = new Vector3(state.pulse.x, state.pulse.y, edge.clone().unproject(camera).z).project(camera);
        assert.ok(Math.abs((1 + projected.x) * width / 2 - x) < .01);
      }
    }
    surface.geometry.dispose();
    surface.material.dispose();
  }
});

test("the two bevels keep smoke recessed inside the white rim, never on sides, backs or fractures", () => {
  assert.deepEqual(LOBBY_OUTLINES.map(item => item.id), ["A", "B"]);
  const corners = [];
  for (const outline of LOBBY_OUTLINES) {
    for (const [letter, size] of [["E", 1.24], ["r", .38]]) {
      const whole = createCenteredLobbyTextGeometry(letter, size, .32, undefined, outline);
      if (letter === "E") corners.push(whole.attributes.position.array.slice());
      const pieces = splitLobbyGlyphGeometry(whole, letter, size);
      for (const geometry of [whole, ...pieces.map(piece => piece.geometry)]) {
        mapLobbyGlass(geometry, .4, -.72);
        const { position, normal, mould } = geometry.attributes;
        let whiteZ = -Infinity, smokeZ = -Infinity;
        for (const { materialIndex, start, count } of geometry.groups) {
          for (let i = start; i < start + count; i++) {
            const front = materialIndex === 0 && normal.getZ(i) > 0;
            assert.equal(mould.getW(i) > 0, front, "only the original front cap can carry smoke and dots");
            assert.ok(Math.abs(mould.getX(i) - position.getX(i) - .4) < 1e-6);
            if (front) smokeZ = Math.max(smokeZ, position.getZ(i));
            if (materialIndex === 1) whiteZ = Math.max(whiteZ, position.getZ(i));
          }
        }
        if (geometry === whole) assert.ok(whiteZ > smokeZ && smokeZ > .32);
        geometry.dispose();
      }
    }
  }
  assert.notDeepEqual(...corners, "A and B must change the physical roll of the rim");
});

test("all sixteen pairings drive separate optics and click uniforms on the intact surface", () => {
  const geometry = createCenteredLobbyTextGeometry("P", 1.24, .32);
  const surface = new Mesh(geometry);
  const camera = new PerspectiveCamera(34, 1.6, .1, 40);
  camera.position.z = 8;
  camera.updateMatrixWorld();
  const state = new LobbyTypeHover();
  state.register(surface);
  const point = new Vector3(-.35, -.32, .335).project(camera);
  const rest = surface.matrix.clone();
  const combinations = new Set();
  for (const hover of LOBBY_HOVER) for (const click of LOBBY_CLICK) {
    state.reset();
    state.configure({ hover, click });
    state.move((1 + point.x) * 800, (1 - point.y) * 500);
    state.pick(camera, 1600, 1000);
    state.update(.02, 20);
    assert.ok(state.field.z > 0 && state.pulse.z < 0);
    assert.equal(state.press(surface, camera, 1600, 1000, 30), true);
    state.move(0, 0);
    state.pick(camera, 1600, 1000);
    state.update(.02, 30 + click.duration / 2);
    assert.ok(Math.abs(state.pulse.x + .35) < .005, "retain the press point after moving");
    assert.equal(state.pulse.z, .5);
    assert.equal(state.lens.y, hover.radius / 1080);
    assert.equal(state.matrix.w, click.brightness / 100);
    combinations.add(state.lens.x + "/" + state.matrix.x);
    state.update(.02, 30 + click.duration);
    assert.equal(state.pulse.z, -1);
    assert.ok(surface.matrix.equals(rest));
    assert.equal(state.press(surface, camera, 1600, 1000, 4000), false);
    assert.equal(state.pulse.z, -1, "a click in empty space has no pulse");
  }
  assert.equal(combinations.size, 16);
  surface.rotation.y = Math.PI;
  surface.updateMatrixWorld();
  const back = surface.localToWorld(new Vector3(-.35, -.32, -.026)).project(camera);
  state.move((1 + back.x) * 800, (1 - back.y) * 500);
  assert.equal(state.press(surface, camera, 1600, 1000, 5000), false);
  assert.equal(state.surface, surface, "the back is solid but contains no display");
  assert.equal(state.pulse.z, -1);
  geometry.dispose();
  surface.material.dispose();
});

test("holographic characters travel independently in depth, then give way to solid wall cells", () => {
  for (const aspect of [9 / 19, 4 / 3, 16 / 9, 21 / 9]) {
    const { geometry, glyphs, update } = buildCorridorShell(aspect);
    const { reveal, position } = geometry.attributes;
    const { glyphOrigin, glyphSample } = glyphs.attributes;
    assert.equal(reveal.count, position.count);
    const seats = reveal.array.filter(t => t > 0);
    assert.ok(seats.length > 0 && seats.length < reveal.count / 3);
    assert.ok(seats.every(t => t < CORRIDOR_LOCK));
    assert.ok(glyphs.isInstancedBufferGeometry && glyphs.instanceCount > 500);
    let moving = 0, ramp = 0, tokens = 0;
    update(.42);
    const before = glyphOrigin.array.slice();
    update(.51);
    for (let i = 0; i < glyphs.instanceCount; i++) {
      if (glyphSample.getZ(i) < 0) ramp++;
      else tokens++;
      if (glyphOrigin.getW(i) > .3 && Math.abs(glyphOrigin.getZ(i) - before[4 * i + 2]) > .01) moving++;
    }
    assert.ok(ramp > 0 && tokens > 0);
    assert.ok(moving > 50, "the code must float in space instead of being printed on a solid panel");
    assert.ok(glyphOrigin.array.every(Number.isFinite));
    for (const t of [0, CORRIDOR_LOCK, 1]) {
      update(t);
      for (let i = 0; i < glyphs.instanceCount; i++) assert.equal(glyphOrigin.getW(i), 0);
    }
    glyphs.dispose();
    geometry.dispose();
  }
});

test("the camera, letters and aperture share one presentation sample per dive frame", t => {
  const clock = new LobbyShatterClock(false);
  let reads = 0;
  let now = 123;
  const previous = globalThis.document;
  globalThis.document = { timeline: { get currentTime() { reads++; return now; } } };
  t.after(() => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  });
  assert.equal(clock.sampleDive(), null);
  assert.equal(reads, 0);
  clock.diveStart = now;
  for (const fraction of [0, .25, .5, .75, 1, 1.1]) {
    now = clock.diveStart + fraction * LOBBY_DIVE_MS;
    const sample = clock.sampleDive();
    assert.equal(sample, Math.min(fraction, 1));
    now++;
    assert.equal(clock.dive, sample);
  }
  assert.equal(reads, 6);
});
