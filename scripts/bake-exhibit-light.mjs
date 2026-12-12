// Offline diffuse sky visibility for the eight miniature exhibits. Rebuild
// from the original (unpacked) exhibition meshes after changing a model.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Ray, Vector3 } from "three";
import { MeshBVH, SAH } from "three-mesh-bvh";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "../apps/web");
const output = join(web, "src/scenes/exhibits/exhibitLight.bin");
const rays = 80;

function readModel(bytes) {
  const end = 20 + bytes.readUInt32LE(12);
  const g = JSON.parse(bytes.toString("utf8", 20, end));
  function read(index) {
    const a = g.accessors[index],
      b = g.bufferViews[a.bufferView];
    const Type = { 5123: Uint16Array, 5122: Int16Array, 5125: Uint32Array, 5126: Float32Array }[
      a.componentType
    ];
    const width = a.type === "SCALAR" ? 1 : 3;
    const stride = b.byteStride ? b.byteStride / Type.BYTES_PER_ELEMENT : width;
    const src = new Type(
      bytes.buffer,
      bytes.byteOffset + end + 8 + (b.byteOffset || 0) + (a.byteOffset || 0),
      (a.count - 1) * stride + width,
    );
    const array = new Float32Array(a.count * width);
    for (let i = 0; i < a.count; i++)
      for (let j = 0; j < width; j++) array[i * width + j] = src[i * stride + j] / (a.normalized ? 32767 : 1);
    return array;
  }
  const pos = [],
    nor = [],
    idx = [],
    counts = [];
  // The one shared parent transform on Lunar Station scales uniformly.
  // Descendant mesh transforms would need a world-space bake.
  function visit(nodeIndex) {
    const node = g.nodes[nodeIndex];
    if (node.mesh !== undefined) {
      if (node.matrix || node.scale || node.rotation || node.translation)
        throw new Error(node.name + ": bake in common coordinates first");
      for (const part of g.meshes[node.mesh].primitives) {
        if (g.materials[part.material].alphaMode === "BLEND") continue;
        if (part.attributes.COLOR_0 !== undefined)
          throw new Error(node.name + ": preserve the authored vertex colours");
        const offset = pos.length / 3;
        const vertices = read(part.attributes.POSITION),
          normals = read(part.attributes.NORMAL);
        if (vertices.length !== normals.length)
          throw new Error(node.name + ": normals must match the surface");
        counts.push(vertices.length / 3);
        for (let i = 0; i < vertices.length; i++) {
          pos.push(vertices[i]);
          nor.push(normals[i]);
        }
        for (const index of read(part.indices)) idx.push(index + offset);
      }
    }
    for (const child of node.children ?? []) visit(child);
  }
  for (const root of g.scenes[g.scene ?? 0].nodes) visit(root);
  return { pos, nor, idx, counts };
}

function visibility({ pos, nor, idx }) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geometry.setIndex(idx);
  geometry.computeBoundingBox();
  const tree = new MeshBVH(geometry, { strategy: SAH, maxLeafTris: 6 });
  const extent = geometry.boundingBox.getSize(new Vector3());
  const size = Math.max(extent.x, extent.y, extent.z),
    range = size * 0.095,
    epsilon = size * 0.00009;
  const ray = new Ray(),
    u = new Vector3(),
    v = new Vector3(),
    axis = new Vector3(),
    normal = new Vector3();
  // Cosine-weighted Fibonacci hemisphere. The output is deterministic.
  const samples = Array.from({ length: rays }, (_, j) => {
    const angle = j * Math.PI * (3 - Math.sqrt(5)),
      r = Math.sqrt((j + 0.5) / rays);
    return [r * Math.cos(angle), r * Math.sin(angle), Math.sqrt(1 - r * r)];
  });
  const result = new Float32Array(pos.length / 3);
  for (let i = 0; i < pos.length; i += 3) {
    normal.fromArray(nor, i).normalize();
    if (!normal.lengthSq()) {
      result[i / 3] = 1;
      continue;
    }
    if (Math.abs(normal.z) < 0.9) axis.set(0, 0, 1);
    else axis.set(0, 1, 0);
    u.crossVectors(normal, axis).normalize();
    v.crossVectors(normal, u);
    ray.origin.fromArray(pos, i).addScaledVector(normal, epsilon);
    let shadow = 0;
    for (const [x, y, z] of samples) {
      ray.direction.copy(u).multiplyScalar(x).addScaledVector(v, y).addScaledVector(normal, z);
      const hit = tree.raycastFirst(ray, DoubleSide, epsilon * 0.3, range);
      if (hit) shadow += Math.sqrt(Math.max(1 - hit.distance / range, 0));
    }
    result[i / 3] = 1 - (0.89 * shadow) / rays;
  }
  return result;
}

function tone(data, id) {
  const { idx, nor } = data;
  let live = visibility(data);
  // Smooth adjacent corners within the same authored face. Disconnected
  // vertices at architectural creases never mix across the edge.
  const weight = new Float32Array(live.length),
    sum = new Float32Array(live.length);
  for (let step = 0; step < 2; step++) {
    const out = live.slice();
    sum.fill(0);
    weight.fill(0);
    for (let j = 0; j < idx.length; j += 3) {
      const a = idx[j],
        b = idx[j + 1],
        c = idx[j + 2];
      const avg = (live[a] + live[b] + live[c]) / 3;
      for (const v of [a, b, c]) {
        sum[v] += avg;
        weight[v]++;
      }
    }
    for (let i = 0; i < live.length; i++)
      if (weight[i]) out[i] = 0.46 * live[i] + (0.54 * sum[i]) / weight[i];
    live = out;
  }
  // Keep a little extra fill between the closely spaced urban facades.
  const strength = id === "arch_mongolia_new_city" ? 0.69 : 0.78;
  const packed = Buffer.alloc(Math.ceil(live.length / 2));
  for (let i = 0; i < live.length; i++) {
    const j = i * 3,
      x = nor[j],
      y = nor[j + 1],
      z = nor[j + 2];
    const skylight =
      0.64 +
      0.33 * Math.max(0, 0.36 * x + 0.86 * y - 0.31 * z) +
      0.15 * Math.max(0, -0.42 * x + 0.15 * y + 0.7 * z);
    const value = skylight * (1 - (1 - live[i]) * strength);
    const level = Math.max(0, Math.min(15, Math.round((value - 0.1) / 0.06)));
    packed[i >> 1] |= level << ((i % 2) * 4);
  }
  return packed;
}

function bake({ exhibitId, scene }) {
  const bytes = readFileSync(join(web, "public", scene.modelUrl));
  const data = readModel(bytes);
  const fields = tone(data, exhibitId);
  return {
    hash: createHash("sha256").update(bytes).digest("hex"),
    id: exhibitId,
    counts: data.counts,
    fields,
  };
}

function inWorker(work) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: work });
    worker.once("message", resolve);
    worker.once("error", reject);
    worker.once("exit", (code) => {
      if (code !== 0) reject(new Error(work.exhibitId + " bake failed"));
    });
  });
}

if (!isMainThread) {
  parentPort.postMessage(bake(workerData));
} else if (import.meta.main) {
  const { exhibits } = JSON.parse(readFileSync(join(web, "public/exhibits/manifest.json"), "utf8"));
  const results = await Promise.all(exhibits.filter((e) => e.scene).map(inWorker));
  let offset = 0;
  const header = {},
    parts = [];
  for (const { id, hash, counts, fields } of results) {
    header[id] = { hash, counts, offset };
    parts.push(fields);
    offset += fields.byteLength;
    console.log(id, counts.length, "surfaces", fields.byteLength, "bytes");
  }
  const index = Buffer.from(JSON.stringify(header));
  const size = Buffer.alloc(4);
  size.writeUInt32LE(index.length, 0);
  writeFileSync(output, Buffer.concat([size, index, ...parts]));
}
