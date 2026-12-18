import { BufferAttribute, type BufferGeometry, type Object3D, type Mesh } from "three";

type Chart = [vertices: number, corners: number, offset: number, splits: number, flip: boolean];

// The atlas uses original corner numbers. Reverse single-sheet ceilings only
// after applying the UV seam table, preserving the texel under each vertex.
function faceInterior(geometry: BufferGeometry) {
  const source = geometry.index;
  const count = source?.count ?? geometry.attributes.position.count;
  const order = count > 65535 ? new Uint32Array(count) : new Uint16Array(count);
  for (let i = 0; i < count; i += 3) {
    order[i] = source?.getX(i) ?? i;
    order[i + 1] = source?.getX(i + 2) ?? i + 2;
    order[i + 2] = source?.getX(i + 1) ?? i + 1;
  }
  const normals = geometry.attributes.normal.clone();
  for (let i = 0; i < normals.count; i++) {
    normals.setXYZ(i, -normals.getX(i), -normals.getY(i), -normals.getZ(i));
  }
  geometry.setIndex(new BufferAttribute(order, 1));
  geometry.setAttribute("normal", normals);
}

// The stair cheeks end against wall 031 and slab 013. Drop only the buried
// end caps after the atlas has consumed the original Rhino corner numbers.
function trimStairJoint(geometry: BufferGeometry) {
  const position = geometry.attributes.position;
  const index = geometry.index!;
  const visible: number[] = [];
  const onJoint = (i: number) => Math.abs(position.getZ(i) + 9.28393) < .0001;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    if (!onJoint(a) || !onJoint(b) || !onJoint(c)) visible.push(a, b, c);
  }
  geometry.setIndex(visible);
}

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
    const [count, corners, offset, splits, flip] = table[mesh.name];
    const index = geometry.index;
    if (!index || geometry.attributes.position.count !== count || index.count !== corners) {
      throw new Error("Rebake gallery daylight for " + mesh.name);
    }
    const original = new Uint16Array(bytes, start + offset, count * 2);
    if (!splits) {
      geometry.setAttribute("daylightUV", new BufferAttribute(original, 2, true));
      if (flip) faceInterior(geometry);
      if (/^ARCH_WALL_PLASTER_WHITE_03[34]$/.test(mesh.name)) trimStairJoint(geometry);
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
    if (flip) faceInterior(flat);
    mesh.geometry = flat;
  });
}
