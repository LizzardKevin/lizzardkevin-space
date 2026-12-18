// Export the Y-up, ground-centred selector model from extract-antarctic-station-rhino.py.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { MeshoptSimplifier } from "meshoptimizer";
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { mergeVertices, toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";

const [input, output, reportPath] = process.argv.slice(2);
if (!input || !output || !reportPath) {
  throw new Error("Usage: node scripts/build-antarctic-station.mjs <mesh-dir> <scene.glb> <report.json>");
}

const finishes = {
  terrain: { color: "#d1dfe9", roughness: .95 },
  silver_buildings: { color: "#e0eaef", roughness: .72 },
  blue_roofs: { color: "#a6c7f4", roughness: .66 },
  blush_facade: { color: "#f1c1c8", roughness: .69 },
  foundations: { color: "#adbfc8", roughness: .84 },
  supports: { color: "#8199b2", roughness: .66 },
  steel_details: { color: "#c0cdd7", roughness: .58 },
  station_details: { color: "#e7edf1", roughness: .79 },
  windows: { color: "#c8e0ff", roughness: .22, opacity: .28 },
  glazed_panels: { color: "#c5d8e7", roughness: .38, opacity: .29 },
};
const batches = Object.fromEntries(Object.keys(finishes).map(finish => [finish, {
  positions: [], indices: [], objects: 0, sourceTriangles: 0, maxErrorMetres: 0,
}]));
const noAttributes = new Float32Array();
const source = JSON.parse(readFileSync(join(input, "source.json"), "utf8"));
const positionFile = readFileSync(join(input, "positions.bin"));
const triangleFile = readFileSync(join(input, "triangles.bin"));
const sourcePositions = new Float32Array(positionFile.buffer, positionFile.byteOffset, positionFile.length / 4);
const sourceIndices = new Uint32Array(triangleFile.buffer, triangleFile.byteOffset, triangleFile.length / 4);

function triangleTarget(finish, span) {
  if (finish === "terrain") return Infinity;
  if (finish === "windows" || finish === "glazed_panels") return 32;
  if (finish === "blue_roofs") return span >= 30 ? 550 : 150;
  // Keep architectural shells and long connectors finer than fixtures and posts.
  if (span >= 30) return 650;
  if (span >= 7) return 70;
  return 24;
}

function lockSilhouette(vertices) {
  const locks = new Uint8Array(vertices.length / 3);
  for (let axis = 0; axis < 3; axis++) {
    let min = axis;
    let max = axis;
    for (let offset = axis; offset < vertices.length; offset += 3) {
      if (vertices[offset] < vertices[min]) min = offset;
      if (vertices[offset] > vertices[max]) max = offset;
    }
    locks[Math.floor(min / 3)] = 1;
    locks[Math.floor(max / 3)] = 1;
  }
  return locks;
}

await MeshoptSimplifier.ready;
const sourceBounds = new THREE.Box3();
const point = new THREE.Vector3();
const a = new THREE.Vector3();
const b = new THREE.Vector3();
const c = new THREE.Vector3();
for (const object of source.objects) {
  const pos = sourcePositions.subarray(object.vertexStart * 3, (object.vertexStart + object.vertices) * 3);
  const faces = sourceIndices.subarray(object.triangleStart * 3, (object.triangleStart + object.triangles) * 3);
  const span = MeshoptSimplifier.getScale(pos, 3);
  const target = triangleTarget(object.finish, span);
  const batch = batches[object.finish];
  let kept = faces;
  let error = 0;
  if (faces.length > target * 3) {
    // The 0.4-m source-space cap is under 3 mm once the station is on the plinth.
    [kept, error] = MeshoptSimplifier.simplifyWithAttributes(faces, pos, 3, noAttributes, 0, [],
      lockSilhouette(pos), target * 3, .4 / span, ["Permissive"]);
  }

  for (let offset = 0; offset < pos.length; offset += 3) {
    sourceBounds.expandByPoint(point.set(pos[offset], pos[offset + 2], -pos[offset + 1]));
  }
  const used = new Map();
  const before = batch.indices.length;
  for (let offset = 0; offset < kept.length; offset += 3) {
    a.fromArray(pos, kept[offset] * 3);
    b.fromArray(pos, kept[offset + 1] * 3);
    c.fromArray(pos, kept[offset + 2] * 3);
    if (b.sub(a).cross(c.sub(a)).lengthSq() < 1e-20) continue;
    for (let corner = 0; corner < 3; corner++) {
      const index = kept[offset + corner];
      if (!used.has(index)) {
        const start = index * 3;
        used.set(index, batch.positions.length / 3);
        batch.positions.push(pos[start], pos[start + 2], -pos[start + 1]);
      }
      batch.indices.push(used.get(index));
    }
  }
  if (batch.indices.length === before) throw new Error(`Lost source object ${object.id}`);
  batch.objects++;
  batch.sourceTriangles += object.triangles;
  batch.maxErrorMetres = Math.max(batch.maxErrorMetres, error * span);
}

const rawBounds = new THREE.Box3();
for (const batch of Object.values(batches)) {
  for (let offset = 0; offset < batch.positions.length; offset += 3) {
    rawBounds.expandByPoint(point.fromArray(batch.positions, offset));
  }
}
if (sourceBounds.min.distanceTo(rawBounds.min) + sourceBounds.max.distanceTo(rawBounds.max) > .01) {
  throw new Error("The simplifier changed the overall campus bounds");
}
const origin = rawBounds.getCenter(new THREE.Vector3());
origin.y = rawBounds.min.y;
const scene = new THREE.Scene();
scene.name = "Antarctic_Station";
const slots = {};
let triangles = 0;
for (const [key, finish] of Object.entries(finishes)) {
  const batch = batches[key];
  if (!batch.objects) throw new Error(`Missing material group ${key}`);
  const raw = new THREE.BufferGeometry();
  raw.setAttribute("position", new THREE.Float32BufferAttribute(batch.positions, 3));
  raw.setIndex(batch.indices);
  raw.translate(-origin.x, -origin.y, -origin.z);
  const geometry = mergeVertices(toCreasedNormals(raw, Math.PI / 5), 1e-5);
  const { color, roughness, opacity = 1 } = finish;
  const transparent = opacity < 1;
  const material = new THREE.MeshStandardMaterial({
    name: `Antarctic_${key}`, color, roughness, opacity, transparent,
    metalness: 0, side: THREE.DoubleSide, depthWrite: !transparent,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `Antarctic_Station_${key}`;
  scene.add(mesh);
  const count = geometry.index.count / 3;
  triangles += count;
  slots[key] = {
    objects: batch.objects, sourceTriangles: batch.sourceTriangles, triangles: count,
    vertices: geometry.getAttribute("position").count, maxErrorMetres: batch.maxErrorMetres,
  };
}
if (triangles > 50_000) throw new Error(`Exceeded 50,000 triangles: ${triangles}`);

// The exporter uses the browser FileReader API for texture-free GLB output.
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) { this.result = await blob.arrayBuffer(); this.onloadend(); }
};
const glb = Buffer.from(await new GLTFExporter().parseAsync(scene, { binary: true }));
const bounds = new THREE.Box3().setFromObject(scene, true);
const report = {
  sourceFile: source.file, sourceSha256: source.sha256, rhino3dm: source.rhino3dm,
  gltfBoundsMetres: [bounds.min.toArray(), bounds.max.toArray()],
  gltfSizeMetres: bounds.getSize(new THREE.Vector3()).toArray(),
  triangles, slots, bytes: glb.length, sha256: createHash("sha256").update(glb).digest("hex"),
};
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, glb);
mkdirSync(dirname(reportPath), { recursive: true });
writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
