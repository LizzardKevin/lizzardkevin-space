import { readFileSync } from "node:fs";
import { BufferAttribute, BufferGeometry, Triangle, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { MeshBVH } from "three-mesh-bvh";

// Compare aligned exhibit GLBs in SPACE metres. This samples the high-detail
// source surface; distances are to actual triangles on each candidate.
async function readWorldMeshes(path) {
  const bytes = readFileSync(path);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const { scene } = await new GLTFLoader().parseAsync(buffer, "");
  scene.updateMatrixWorld(true);
  const meshes = [];
  scene.traverse(object => {
    if (!object.isMesh) return;
    const geometry = new BufferGeometry();
    const positions = object.geometry.getAttribute("position").clone();
    geometry.setAttribute("position", positions);
    geometry.setIndex(object.geometry.index ?? new BufferAttribute(Uint32Array.from(
      { length: positions.count }, (_, index) => index,
    ), 1));
    geometry.applyMatrix4(object.matrixWorld);
    meshes.push({ name: object.name, material: object.material.name, geometry });
  });
  return meshes;
}

function surfaceSamples(geometry, count) {
  const coords = geometry.getAttribute("position");
  const indices = geometry.index.array;
  const triangle = new Triangle();
  function readTriangle(index) {
    triangle.a.fromBufferAttribute(coords, indices[index * 3]);
    triangle.b.fromBufferAttribute(coords, indices[index * 3 + 1]);
    triangle.c.fromBufferAttribute(coords, indices[index * 3 + 2]);
  }

  const areas = new Float64Array(indices.length / 3);
  let totalArea = 0;
  for (let i = 0; i < areas.length; i++) {
    readTriangle(i);
    totalArea += triangle.getArea();
    areas[i] = totalArea;
  }
  let seed = 2632;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  }

  const samples = [];
  let face = 0;
  for (let i = 0; i < count; i++) {
    const area = (i + random()) / count * totalArea;
    while (face + 1 < areas.length && areas[face] <= area) face++;
    readTriangle(face);
    const u = Math.sqrt(random()), v = random();
    samples.push(new Vector3().addScaledVector(triangle.a, 1 - u)
      .addScaledVector(triangle.b, u * (1 - v)).addScaledVector(triangle.c, u * v));
  }
  return samples;
}

function errorsInMillimetres(samples, bvh) {
  const distances = samples.map(p => bvh.closestPointToPoint(p).distance * 1000).sort((a, b) => a - b);
  return {
    median: +distances[Math.floor(distances.length * 0.5)].toFixed(4),
    p95: +distances[Math.floor(distances.length * 0.95)].toFixed(4),
    rms: +Math.sqrt(distances.reduce((sum, d) => sum + d * d, 0) / distances.length).toFixed(4),
  };
}

const [sourcePath, acceptedPath, finalPath] = process.argv.slice(2);
if (!finalPath) throw new Error("Usage: node scripts/compare-exhibit-surfaces.mjs source.glb accepted.glb final.glb");
const targets = await Promise.all([acceptedPath, finalPath].map(async path => {
  const meshes = await readWorldMeshes(path);
  return new MeshBVH(mergeGeometries(meshes.map(mesh => mesh.geometry)));
}));
const results = [];
for (const { name, material, geometry } of await readWorldMeshes(sourcePath)) {
  const samples = surfaceSamples(geometry, 4096);
  results.push({ node: name, material, samples: samples.length,
    accepted: errorsInMillimetres(samples, targets[0]), candidate: errorsInMillimetres(samples, targets[1]) });
}
console.log(JSON.stringify({ units: "mm in the SPACE scene", results }, null, 2));
