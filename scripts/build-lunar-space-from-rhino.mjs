// Build only the placeable Lunar Station from fresh Rhino render-mesh buffers.
// First run extract-lunar-rhino-mesh.py with --space-buffers (see the asset report).
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import palette from "../apps/web/src/scenes/exhibits/homeAliveFinishes.json" with { type: "json" };
import { MeshoptSimplifier } from "meshoptimizer";
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { mergeVertices, toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";

const [inputDir, output, reportPath] = process.argv.slice(2);
if (!inputDir || !output || !reportPath) {
  throw new Error("Usage: node scripts/build-lunar-space-from-rhino.mjs <mesh-dir> <scene.glb> <report.json>");
}
if (extname(output).toLowerCase() !== ".glb" || extname(reportPath).toLowerCase() !== ".json") {
  throw new Error("Provide a GLB output and a separate JSON asset report");
}
const source = JSON.parse(readFileSync(join(inputDir, "source-report.json"), "utf8"));
const sourceSha256 = "92c4337b16c6735cd1a0d1257e343f43cf5959503b6d408082f05be8d9fab15b";
if (source.sourceSha256 !== sourceSha256 || source.units !== "metres") throw new Error("Unexpected Rhino source");

// Existing baked plinth frame, prior to the runtime selector A motion.
const scene = new THREE.Scene();
const root = new THREE.Group();
root.name = "LunarStation_Placed_On_Plinth";
root.position.set(-19.895439618801042, 22.22704906503306, -8.410005575443343);
root.quaternion.set(0, 0.29330396068922343, 0, 0.9560192396829754);
root.scale.setScalar(0.013076631237277188);
scene.add(root);

const materials = {
  shell: "Lunar_Shell",
  glass: "Lunar_Glazing",
  interior: "Lunar_Decks",
  cabins: "Lunar_Cabins",
  other: "Lunar_Core",
  layer01: "Lunar_Connector",
  ecology: "Lunar_Ecology",
  residence: "Lunar_Residence",
  manufacture: "Lunar_Manufacture",
  science: "Lunar_Science",
};
const batches = Object.fromEntries(Object.keys(materials).map(key => [key, {
  positions: [], faces: [], objects: 0, sourceTriangles: 0, maxErrorMetres: 0,
}]));
const detail = { cabinBodies: 0, cabinWindows: 0, mergedCabinBands: 0, omittedCabinEndStraps: 0, sectorDecks: 0, unsimplifiedThinMembers: 0 };
const empty = new Float32Array();
const berths = { bodies: [], bands: [], windows: [] };

function loadArray(name, type, expectedLength) {
  const bytes = readFileSync(join(inputDir, name));
  if (bytes.byteLength !== expectedLength * type.BYTES_PER_ELEMENT) throw new Error("Invalid " + name);
  return new type(bytes.buffer, bytes.byteOffset, expectedLength);
}

function budget(group, span) {
  const extent = span.max.map((n, i) => n - span.min[i]);
  const longest = Math.max(...extent);
  const c = span.max.map((n, i) => (n + span.min[i]) * .5);
  // The source has 300 four-piece berths (southeast accommodation arc, five heights).
  // Collect each authored housing, wraparound band and separate glazed window.
  const berth = c[0] > 0 && c[1] < 0 && Math.abs(Math.hypot(c[0], c[1]) - 70.7) < 2 &&
    c[2] > 6 && c[2] < 11 && longest < 3;
  if (berth && group === "interior") {
    if (span.count >= 1800) return ["bodies", 0];
    if (extent[2] < .4) return ["bands", 0];
    detail.omittedCabinEndStraps++;
    return [null, 0];
  }
  if (berth && group === "glass") {
    return ["windows", 0];
  }
  if (["ecology", "residence", "manufacture", "science"].includes(group)) {
    if (longest > 40) {
      detail.sectorDecks++;
      return [group, 420]; // quarter-ring floor plates at all four heights
    }
    return [group, Math.min(span.count, 32)];
  }
  if (span.count <= 80) {
    if (longest > 4 && Math.min(...extent) < .6) detail.unsimplifiedThinMembers++;
    return [group, span.count]; // authored low-poly posts, railings, partitions
  }
  return [group, 24];
}

// Thresholds in the original station's metres. Entire architectural components
// stop on geometric error, independent of their CAD tessellation density.
const errorMetres = { shell: .009, other: .055, glass: .048, interior: .052, layer01: .04 };

function collectBerthPart(key, span, verts, inds) {
  const center = new THREE.Vector3(...span.min).lerp(new THREE.Vector3(...span.max), .5);
  const points = Array.from(new Set(inds), i => new THREE.Vector3().fromArray(verts, i * 3));
  berths[key].push({ center, points, triangles: span.count });
}

function nearestPart(parts, target) {
  let best = 0;
  for (let i = 1; i < parts.length; i++) {
    if (parts[i].center.distanceToSquared(target) < parts[best].center.distanceToSquared(target)) best = i;
  }
  if (!parts.length || parts[best].center.distanceTo(target) > 1) throw new Error("Unmatched cabin part");
  return parts.splice(best, 1)[0];
}

function buildCabins() {
  for (const { center, points, triangles } of berths.bodies) {
    const u = new THREE.Vector3(center.x, center.y, 0).normalize();
    const v = new THREE.Vector3(-u.y, u.x, 0);
    const band = nearestPart(berths.bands, center);
    const bodyBounds = new THREE.Box3().setFromPoints(points);
    const roof = bodyBounds.max.z;
    const window = nearestPart(berths.windows, new THREE.Vector3(center.x, center.y, roof));
    const pane = new THREE.Box3().setFromPoints(window.points);
    const belt = new THREE.Box3().setFromPoints(band.points);
    function corners(slice, height, batch) {
      const extents = new THREE.Box2();
      for (const p of slice) extents.expandByPoint(new THREE.Vector2(p.dot(u), p.dot(v)));
      const { min, max } = extents;
      const start = batch.positions.length / 3;
      for (const [a, b] of [[min.x, min.y], [max.x, min.y], [max.x, max.y], [min.x, max.y]]) {
        batch.positions.push(a * u.x + b * v.x, height + 10, -(a * u.y + b * v.y));
      }
      return start;
    }
    const batch = batches.cabins;
    const floor = bodyBounds.min.z;
    // Closed six-section hull fitted in the original berth's radial frame. The
    // belt supplies its own width and heights. The offset roof opening uses the
    // paired CAD window; its rebate ends below the single transparent pane.
    const first = corners(points.filter(p => p.z < floor + .002), floor, batch);
    corners(band.points, belt.min.z, batch);
    corners(band.points, belt.max.z, batch);
    corners(points.filter(p => p.z > roof - .002), roof, batch);
    corners(window.points, roof, batch);
    corners(window.points, pane.min.z - .01, batch);
    for (let ring = first; ring < first + 20; ring += 4) {
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        batch.faces.push(ring + i, ring + j, ring + j + 4, ring + i, ring + j + 4, ring + i + 4);
      }
    }
    batch.faces.push(first, first + 2, first + 1, first, first + 3, first + 2);
    const top = first + 20;
    batch.faces.push(top, top + 1, top + 2, top, top + 2, top + 3);
    batch.objects += 2;
    batch.sourceTriangles += triangles + band.triangles;
    const glass = batches.glass;
    const w = corners(window.points, pane.max.z, glass);
    glass.faces.push(w, w + 1, w + 2, w, w + 2, w + 3);
    glass.objects++;
    glass.sourceTriangles += window.triangles;
    detail.cabinBodies++;
    detail.mergedCabinBands++;
    detail.cabinWindows++;
  }
}
const yawCos = 1 - 2 * root.quaternion.y ** 2;
const yawSin = 2 * root.quaternion.y * root.quaternion.w;
function silhouetteLocks(positions) {
  const count = positions.length / 3;
  const locks = new Uint8Array(count);
  const lows = Array(5).fill(Infinity), highs = Array(5).fill(-Infinity);
  const lo = [], hi = [];
  for (let i = 0; i < count; i++) {
    const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2];
    // Include the two plinth-aligned directions to protect the connector tip.
    const projections = [x, y, z, yawCos * x - yawSin * y, -yawSin * x - yawCos * y];
    projections.forEach((value, axis) => {
      if (value < lows[axis]) { lows[axis] = value; lo[axis] = i; }
      if (value > highs[axis]) { highs[axis] = value; hi[axis] = i; }
    });
  }
  for (const i of [...lo, ...hi]) locks[i] = 1;
  return locks;
}

function appendObject(key, positions, srcIndices, target) {
  const batch = batches[key];
  let first = Infinity, last = -1;
  for (const i of srcIndices) { first = Math.min(first, i); last = Math.max(last, i); }
  const verts = positions.subarray(first * 3, (last + 1) * 3);
  const weld = MeshoptSimplifier.generatePositionRemap(verts, 3);
  const triangles = srcIndices.map(i => weld[i - first]);
  let kept = triangles;
  if (target * 3 < kept.length) {
    // Simplify each object independently. Positions and locked extrema remain on
    // the source surface; a large adjoining shell cannot swallow a thin object.
    const locks = silhouetteLocks(verts);
    for (let i = 0; i < locks.length; i++) if (locks[i]) locks[weld[i]] = 1;
    if (key === "layer01" && MeshoptSimplifier.getScale(verts, 3) > 100) {
      // Lock adjoining faces too: an isolated support point can survive an
      // edge collapse without retaining a triangle at the plinth extremum.
      const extrema = locks.slice();
      for (let i = 0; i < triangles.length; i += 3) {
        const a = triangles[i], b = triangles[i + 1], c = triangles[i + 2];
        if (extrema[a] || extrema[b] || extrema[c]) locks[a] = locks[b] = locks[c] = 1;
      }
    }
    let error;
    const scale = MeshoptSimplifier.getScale(verts, 3);
    const limit = errorMetres[key];
    const useMetricLimit = limit && (key === "shell" || key === "other" || scale > 3);
    const errorLimit = useMetricLimit ? limit / scale : 1;
    if (useMetricLimit) target = 16;
    [kept, error] = MeshoptSimplifier.simplifyWithAttributes(triangles, verts, 3,
      empty, 0, [], locks, target * 3, errorLimit, ["Permissive"]);
    batch.maxErrorMetres = Math.max(batch.maxErrorMetres, error * scale);
  }
  const used = new Map();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const before = batch.faces.length;
  for (let i = 0; i < kept.length; i += 3) {
    a.fromArray(verts, kept[i] * 3);
    b.fromArray(verts, kept[i + 1] * 3);
    c.fromArray(verts, kept[i + 2] * 3);
    if (b.sub(a).cross(c.sub(a)).lengthSq() < 1e-20) continue;
    for (let j = i; j < i + 3; j++) {
      const id = kept[j];
      if (!used.has(id)) {
        used.set(id, batch.positions.length / 3);
        batch.positions.push(verts[id * 3], verts[id * 3 + 2] + 10, -verts[id * 3 + 1]);
      }
      batch.faces.push(used.get(id));
    }
  }
  if (batch.faces.length === before) throw new Error("Lost a complete source object");
  batch.objects++;
  batch.sourceTriangles += srcIndices.length / 3;
}

await MeshoptSimplifier.ready;
root.updateMatrixWorld();
const sourceBounds = new THREE.Box3();
const point = new THREE.Vector3();
for (const [group, counts] of Object.entries(source.groups)) {
  const verts = loadArray(group + ".positions", Float32Array, counts.vertices * 3);
  for (let i = 0; i < verts.length; i += 3) {
    point.set(verts[i], verts[i + 2] + 10, -verts[i + 1]).applyMatrix4(root.matrixWorld);
    sourceBounds.expandByPoint(point);
  }
  const inds = loadArray(group + ".indices", Uint32Array, counts.triangles * 3);
  for (const span of JSON.parse(readFileSync(join(inputDir, group + "-objects.json"), "utf8"))) {
    const [key, target] = budget(group, span);
    const indices = inds.subarray(span.start * 3, (span.start + span.count) * 3);
    // Faces 0–22 are the continuous exterior of the Rhino quarter shell.
    // Its inner offset sits only 0.13 mm behind it at exhibit scale. The
    // two independently triangulated skins cross even before simplification.
    if (span.id === "b035d064-cfdd-4de3-9960-daf65d762482") {
      if (span.count !== 4504 || key !== "other") throw new Error("Review the Rhino quarter-shell faces");
      const outer = indices.subarray(0, 1703 * 3);
      // The ECO enclosure was authored on the default layer. Keep the
      // programme plates and ribs solid behind the continuous glass skin.
      appendObject("glass", verts, outer, 1703);
      detail.quarterShellFaces = 23;
    } else if (Object.hasOwn(berths, key)) collectBerthPart(key, span, verts, indices);
    else if (key) appendObject(key, verts, indices, target);
  }
}
buildCabins();
if (detail.cabinBodies !== 300 || detail.cabinWindows !== 300 || detail.sectorDecks !== 16) {
  throw new Error("Unexpected source layout " + JSON.stringify(detail));
}
const slots = {};
let triangleCount = 0;
for (const [key, name] of Object.entries(materials)) {
  const { color: swatch, roughness, opacity = 1 } = palette.finishes[palette.bakedSlots[name]];
  const batch = batches[key];
  const raw = new THREE.BufferGeometry();
  raw.setAttribute("position", new THREE.Float32BufferAttribute(batch.positions, 3));
  // Some Rhino sheets have exactly coincident triangles with opposite winding.
  // All these surfaces are two-sided. Keep one face for stable nearest-hit IDs
  // and a single glass blend at that depth.
  const remap = MeshoptSimplifier.generatePositionRemap(raw.attributes.position.array, 3);
  const seen = new Set(), faces = [];
  for (let i = 0; i < batch.faces.length; i += 3) {
    const face = batch.faces.slice(i, i + 3);
    const signature = face.map(id => remap[id]).sort((a, b) => a - b).join(",");
    if (seen.has(signature)) continue;
    seen.add(signature);
    faces.push(...face);
  }
  raw.setIndex(faces);
  const geo = mergeVertices(toCreasedNormals(raw, Math.PI / 5), 1e-6);
  const normals = geo.getAttribute("normal");
  geo.setAttribute("normal", new THREE.Int16BufferAttribute(
    Int16Array.from(normals.array, n => Math.round(n * 32767)), 3, true,
  ));
  const glass = key === "glass";
  const material = new THREE.MeshStandardMaterial({
    name, color: swatch, roughness, metalness: 0, side: THREE.DoubleSide,
    transparent: glass, opacity, depthWrite: !glass,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = "LunarStation_" + key;
  root.add(mesh);
  const triangles = geo.index.count / 3;
  triangleCount += triangles;
  slots[name] = { node: mesh.name, sourceLayer: source.groups[key === "cabins" ? "interior" : key].layer,
    sRGB: swatch, alpha: material.opacity, roughness,
    sourceObjectsRetained: batch.objects, trianglesInRetainedObjects: batch.sourceTriangles,
    removedCoincidentTriangles: (batch.faces.length - faces.length) / 3,
    triangles, vertices: geo.attributes.position.count,
    worstObjectQemErrorMetres: key === "cabins" ? null : +batch.maxErrorMetres.toFixed(4) };
}
if (triangleCount > 100_000) throw new Error("Exceeded Lunar Station’s 100k triangle budget: " + triangleCount);

// Three's GLB writer uses the browser FileReader API even for a texture-free binary.
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) { this.result = await blob.arrayBuffer(); this.onloadend(); }
};
const glb = Buffer.from(await new GLTFExporter().parseAsync(scene, { binary: true, trs: true }));
const outputBounds = new THREE.Box3().setFromObject(root, true);
if (sourceBounds.min.distanceTo(outputBounds.min) + sourceBounds.max.distanceTo(outputBounds.max) > .0001) {
  throw new Error("Decimation changed the source's plinth-aligned bounding box");
}
const report = {
  sourceFile: basename(source.source), sourceSha256, sourceBytes: source.sourceBytes,
  rhino3dm: source.rhino3dm, documentObjects: source.documentObjects, documentLayers: source.layers,
  units: source.units, axes: "Rhino XYZ -> glTF (X, Z + 10, -Y), before the authored plinth transform",
  sourceTriangles: Object.values(source.groups).reduce((n, g) => n + g.triangles, 0),
  sourceGroups: source.groups, detail,
  detailPolicy: "Each of 300 four-part berths has a closed housing fitted to its original radial footprint, band and heights, a recessed offset hatch and a separate window. Two end straps per berth are omitted. Members on shell, glass, interior, default and layer 01 with at most 80 source triangles keep their tessellation.",
  decimator: "meshoptimizer 1.1.1. Each Rhino object has locked axis and plinth-aligned support extrema. Normals use a 36-degree crease and normalized signed 16-bit storage.",
  largeObjectErrorLimitsMetres: errorMetres,
  plinthAlignedBoundsMetresBeforeSelector: {
    source: [sourceBounds.min.toArray(), sourceBounds.max.toArray()],
    final: [outputBounds.min.toArray(), outputBounds.max.toArray()],
  },
  slots, triangleCount, bytes: glb.length,
  sha256: createHash("sha256").update(glb).digest("hex"),
};
writeFileSync(output, glb);
writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
console.log(`Wrote ${triangleCount} triangles, ${Object.keys(slots).length} slots, ${glb.length} bytes (${report.sha256})`);
