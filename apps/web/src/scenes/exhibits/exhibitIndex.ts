import { BufferAttribute, BufferGeometry } from "three";
import { MeshBVH, type SerializedBVH } from "three-mesh-bvh";

// Indirect construction preserves the exported index order used by the
// lighting data and by every clone that shares the geometry.
export const indexOptions = { indirect: true, setBoundingBox: false };

export type ExhibitBuffers = {
  positions: Float32Array;
  index: Uint16Array | Uint32Array;
};

// The installed runtime includes the indirect array in its serialization.
// Version 0.8's declarations only list roots and the original index.
export type ExhibitIndex = Pick<SerializedBVH, "roots"> & {
  indirectBuffer: Uint16Array | Uint32Array;
};

export function buildExhibitIndex({ positions, index }: ExhibitBuffers): ExhibitIndex {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setIndex(new BufferAttribute(index, 1));
  const tree = new MeshBVH(geometry, indexOptions);
  const { roots, indirectBuffer } = MeshBVH.serialize(tree, { cloneBuffers: false }) as SerializedBVH &
    ExhibitIndex;
  return { roots, indirectBuffer };
}

export function readExhibitIndex(data: ExhibitIndex, geometry: BufferGeometry) {
  return MeshBVH.deserialize({ ...data, index: geometry.index!.array }, geometry, { setIndex: false });
}
