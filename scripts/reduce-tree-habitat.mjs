// A single meshoptimizer WASM session for the independent Rhino object budgets.
// Input records contain u32(vertexCount, indexCount, triangleBudget, isPlanarCap), normalized
// float32 XYZ, then uint32 indices. Output holds u32 count then uint32 indices.
import fs from "node:fs";
import { ShapeUtils, Vector2 } from "three";
import { MeshoptSimplifier } from "meshoptimizer";

await MeshoptSimplifier.ready;
const input = fs.readFileSync(0);
const output = [];
let cursor = 0;
while (cursor < input.length) {
  const vertexCount = input.readUInt32LE(cursor);
  const indexCount = input.readUInt32LE(cursor + 4);
  const budget = input.readUInt32LE(cursor + 8);
  const isCap = input.readUInt32LE(cursor + 12) === 1;
  cursor += 16;
  const positions = new Float32Array(
    input.buffer,
    input.byteOffset + cursor,
    3 * vertexCount,
  );
  cursor += positions.byteLength;
  let indices = new Uint32Array(
    input.buffer,
    input.byteOffset + cursor,
    indexCount,
  );
  cursor += indices.byteLength;
  const outline = isCap && reduceCap(indices, positions, budget);
  if (outline) {
    indices = outline;
  } else if (indexCount > 3 * budget) {
    // Pin six representative extrema in every independent architectural part.
    const locks = new Uint8Array(vertexCount);
    for (let axis = 0; axis < 3; axis++) {
      let lo = 0;
      let hi = 0;
      for (let v = 1; v < vertexCount; v++) {
        if (positions[3 * v + axis] < positions[3 * lo + axis]) lo = v;
        if (positions[3 * v + axis] > positions[3 * hi + axis]) hi = v;
      }
      locks[lo] = locks[hi] = 1;
    }
    [indices] = MeshoptSimplifier.simplifyWithAttributes(
      indices,
      positions,
      3,
      new Float32Array(),
      0,
      [],
      locks,
      3 * budget,
      1,
      ["Permissive"],
    );
  }
  const size = Buffer.alloc(4);
  size.writeUInt32LE(indices.length);
  output.push(
    size,
    Buffer.from(indices.buffer, indices.byteOffset, indices.byteLength),
  );
}
fs.writeFileSync(1, Buffer.concat(output));

// Reduce a concrete plate's plan as architectural outlines. An isotropic
// triangle budget alone can spend vertices inside the cap while clipping a
// curved outer edge. The returned triangles reference original cap positions.
function reduceCap(indices, positions, targetTriangles) {
  const vertices = positions.length / 3;
  const boundary = new Map();
  for (let i = 0; i < indices.length; i += 3) {
    for (let corner = 0; corner < 3; corner++) {
      const a = indices[i + corner],
        b = indices[i + ((corner + 1) % 3)];
      const key = Math.min(a, b) * vertices + Math.max(a, b);
      if (boundary.has(key)) boundary.delete(key);
      else boundary.set(key, [a, b]);
    }
  }
  const next = new Map(boundary.values());
  if (next.size !== boundary.size) return null;
  const rings = [];
  const points = Array.from(
    { length: vertices },
    (_, i) => new Vector2(positions[3 * i], positions[3 * i + 1]),
  );
  while (next.size) {
    const first = next.keys().next().value;
    const ring = [];
    let i = first;
    do {
      ring.push(i);
      const following = next.get(i);
      if (following === undefined) return null;
      next.delete(i);
      i = following;
    } while (i !== first);
    if (ring.length < 3) return null;
    rings.push(ring);
  }
  const extremal = new Set();
  for (const ring of rings) {
    for (const axis of ["x", "y"]) {
      extremal.add(
        ring.reduce((a, b) => (points[a][axis] < points[b][axis] ? a : b)),
      );
      extremal.add(
        ring.reduce((a, b) => (points[a][axis] > points[b][axis] ? a : b)),
      );
    }
  }
  // A plan with H holes and O outer rings has N+2H-2O cap triangles.
  const outer = rings.filter(
    (r) => !ShapeUtils.isClockWise(r.map((i) => points[i])),
  );
  const holes = rings.filter((r) => !outer.includes(r));
  if (!outer.length) return null;
  let count = rings.reduce((sum, r) => sum + r.length, 0);
  const desired = targetTriangles - 2 * holes.length + 2 * outer.length;
  while (count > desired) {
    let best = Infinity,
      choice;
    for (const ring of rings) {
      if (ring.length <= 3) continue;
      for (let j = 0; j < ring.length; j++) {
        if (extremal.has(ring[j])) continue;
        const a = points[ring[(j + ring.length - 1) % ring.length]],
          b = points[ring[j]],
          c = points[ring[(j + 1) % ring.length]];
        const cost = Math.abs(
          (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x),
        );
        if (cost < best) {
          best = cost;
          choice = [ring, j];
        }
      }
    }
    if (!choice) break;
    choice[0].splice(choice[1], 1);
    count--;
  }
  const contains = (ring, point) => {
    let inside = false;
    for (let j = 0, k = ring.length - 1; j < ring.length; k = j++) {
      const a = points[ring[j]],
        b = points[ring[k]];
      if (
        a.y > point.y !== b.y > point.y &&
        point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
      )
        inside = !inside;
    }
    return inside;
  };
  const output = [];
  for (const perimeter of outer) {
    const openings = holes.filter((r) => contains(perimeter, points[r[0]]));
    const mapping = perimeter.concat(...openings);
    const triangles = ShapeUtils.triangulateShape(
      perimeter.map((i) => points[i]),
      openings.map((r) => r.map((i) => points[i])),
    );
    for (const tri of triangles) output.push(...tri.map((i) => mapping[i]));
  }
  if (!output.length) return null;
  return Uint32Array.from(output);
}
