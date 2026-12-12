import { BufferAttribute, type BufferGeometry, type Material, type Mesh, type Object3D } from "three";

type Row = { hash: string; counts: number[]; offset: number };
type Lighting = { entries: Record<string, Row>; data: Uint8Array };

const shades = Uint8Array.from({ length: 64 }, (_, i) => {
  const value = 0.1 + (i >> 2) * 0.06;
  return i % 4 === 3 ? 255 : Math.round(255 * value ** [1.28, 1.07, 0.82][i % 4]);
});
const cache = new WeakMap<BufferGeometry, BufferAttribute>();

export function readExhibitLight(buffer: ArrayBuffer): Lighting {
  const size = new DataView(buffer).getUint32(0, true);
  const entries = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size)));
  return { entries, data: new Uint8Array(buffer, 4 + size) };
}

function expand(geometry: BufferGeometry, data: Uint8Array, offset: number, first: number, count: number) {
  const existing = cache.get(geometry);
  if (existing) return existing;
  const rgba = new Uint8Array(4 * count);
  for (let i = 0; i < count; i++) {
    const vertex = first + i;
    const nibble = (data[offset + (vertex >> 1)] >> ((vertex & 1) * 4)) & 15;
    const k = nibble * 4;
    rgba[i * 4] = shades[k];
    rgba[i * 4 + 1] = shades[k + 1];
    rgba[i * 4 + 2] = shades[k + 2];
    rgba[i * 4 + 3] = 255;
  }
  const color = new BufferAttribute(rgba, 4, true);
  cache.set(geometry, color);
  return color;
}

// Install after cloning the exhibit materials. This preserves the palette,
// avoids relighting glass, and leaves all original geometry buffers intact.
export function mountExhibitLight(root: Object3D, id: string, lighting: Lighting) {
  const { counts, offset } = lighting.entries[id];
  const surfaces: Mesh<BufferGeometry, Material>[] = [];
  root.traverse((object) => {
    const mesh = object as Mesh<BufferGeometry, Material>;
    if (!mesh.isMesh || Array.isArray(mesh.material) || mesh.material.transparent) return;
    surfaces.push(mesh);
  });
  if (
    surfaces.length !== counts.length ||
    surfaces.some(
      (mesh, i) =>
        mesh.geometry.getAttribute("position").count !== counts[i] || mesh.geometry.hasAttribute("color"),
    )
  ) {
    throw new Error(id + ": rebuild the exhibit light after changing a model");
  }
  let first = 0;
  for (const [i, mesh] of surfaces.entries()) {
    const color = expand(mesh.geometry, lighting.data, offset, first, counts[i]);
    mesh.geometry.setAttribute("color", color);
    first += counts[i];
    mesh.material.vertexColors = true;
  }
  return () => {
    for (const mesh of surfaces) {
      mesh.geometry.deleteAttribute("color");
      mesh.material.vertexColors = false;
    }
  };
}
