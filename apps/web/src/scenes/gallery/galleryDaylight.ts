import { BufferAttribute, type Object3D, type Mesh } from "three";

type Chart = [vertices: number, corners: number, offset: number, splits: number];

/** Store a single coordinate per vertex, with a short list of exceptions at UV seams.
 * The original gallery index order is preserved by the lossless production packer. */
export function applyDaylightCharts(root: Object3D, bytes: ArrayBuffer) {
  const length = new DataView(bytes).getUint32(0, true);
  const table = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 4, length))) as Record<
    string,
    Chart
  >;
  const start = 4 + length;
  root.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh || !Object.hasOwn(table, mesh.name)) return;
    const geometry = mesh.geometry;
    if (geometry.hasAttribute("daylightUV")) return;
    const [count, corners, offset, splits] = table[mesh.name];
    const index = geometry.index;
    if (!index || geometry.attributes.position.count !== count || index.count !== corners) {
      throw new Error("Rebake gallery daylight for " + mesh.name);
    }
    const original = new Uint16Array(bytes, start + offset, count * 2);
    if (!splits) {
      geometry.setAttribute("daylightUV", new BufferAttribute(original, 2, true));
      return;
    }
    const flat = geometry.toNonIndexed();
    const uv = new Uint16Array(corners * 2);
    for (let i = 0; i < corners; i++) {
      const v = index.getX(i) * 2;
      uv[i * 2] = original[v];
      uv[i * 2 + 1] = original[v + 1];
    }
    const patch = new Uint32Array(bytes, start + offset + count * 4, splits * 2);
    const packed = new Uint32Array(uv.buffer);
    for (let i = 0; i < patch.length; i += 2) packed[patch[i]] = patch[i + 1];
    flat.setAttribute("daylightUV", new BufferAttribute(uv, 2, true));
    mesh.geometry = flat;
  });
}
