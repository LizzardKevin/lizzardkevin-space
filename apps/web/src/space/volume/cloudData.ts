import { BufferAttribute, InstancedBufferGeometry } from "three";
import { publicAssetUrl } from "../../platform/publicAssets.ts";

export type DisplayWork = { id: string; printing: boolean };

export function displayWork(id: string, animated = false): DisplayWork {
  return {
    id,
    printing: animated && id === "arch_3d_printing_architecture",
  };
}

// Each file holds one of the gallery's baked volumes. Positions and normals
// are planar, followed by seed, sky visibility and optional interleaved RGB.
async function loadSamples(id: string, signal: AbortSignal) {
  const file = await fetch(publicAssetUrl(`/volumes/${id}.bin`), { signal });
  if (!file.ok || !file.body) throw new Error(id);
  const data = await new Response(file.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  signal.throwIfAborted();
  const header = new DataView(data);
  const count = header.getUint32(0, true);
  const step = header.getFloat32(4, true);
  const colored = header.getUint32(8, true) === 1;
  if (!count || !(step > 0) || data.byteLength !== 12 + count * (colored ? 14 : 11)) throw new Error(id);
  const xyz = new Int16Array(data, 12, count * 3);
  const normals = new Int8Array(data, 12 + count * 6, count * 3);
  const meta = new Uint8Array(data, 12 + count * 9);
  const positions = new Float32Array(count * 3);
  const surface = new Int8Array(positions.length);
  const grain = new Uint8Array(count * 2);
  for (let i = 0; i < count; i++) {
    for (let axis = 0; axis < 3; axis++) {
      const index = i + axis * count;
      const j = i * 3 + axis;
      positions[j] = xyz[index] / 65534;
      surface[j] = normals[index];
    }
    grain[2 * i] = meta[i];
    grain[2 * i + 1] = meta[count + i];
  }
  const ink = colored ? meta.slice(2 * count) : null;
  return { id, count, step, positions, surface, grain, ink };
}

// Retain only the last work's CPU samples for reopening. Each stage owns
// its geometry and GPU handles, even when the wall and the model share a file.
let recent: Awaited<ReturnType<typeof loadSamples>> | undefined;

export async function cloudData(work: DisplayWork, signal: AbortSignal) {
  const samples = recent?.id === work.id ? recent : await loadSamples(work.id, signal);
  signal.throwIfAborted();
  recent = samples;
  const { count, step, positions, surface, ink, grain } = samples;
  const geometry = new InstancedBufferGeometry();
  // Coarse sites retain their fourth layer; each instance draws the same
  // samples with the original per-layer seed and global particle index.
  geometry.instanceCount = !ink && !work.printing && step > .006 && count <= 50000 ? 4 : 3;
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new BufferAttribute(surface, 3, true));
  if (ink) geometry.setAttribute("color", new BufferAttribute(ink, 3, true));
  geometry.setAttribute("grain", new BufferAttribute(grain, 2, true));
  geometry.computeBoundingBox();
  return { geometry, step, colored: !!ink, count };
}
