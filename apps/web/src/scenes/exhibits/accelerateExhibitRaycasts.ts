import * as THREE from "three";
import { acceleratedRaycast, MeshBVH } from "three-mesh-bvh";

const MIN_TRIANGLES = 2048;

type TreeRecord = {
  tree: MeshBVH;
  position: THREE.BufferAttribute;
  positionVersion: number;
  index: THREE.BufferAttribute;
  indexVersion: number;
};

// GLTF clones share geometry. A weak cache shares the acceleration data without
// keeping an unloaded geometry alive or attaching state to its render buffers.
const trees = new WeakMap<THREE.BufferGeometry, TreeRecord>();

function staticGeometryRecord(geometry: THREE.BufferGeometry): TreeRecord | null {
  const position = geometry.getAttribute("position");
  const index = geometry.getIndex();
  if (!(position instanceof THREE.BufferAttribute) || !index) return null;
  if (position.usage !== THREE.StaticDrawUsage || index.usage !== THREE.StaticDrawUsage) return null;
  if (index.count / 3 < MIN_TRIANGLES || geometry.groups.length > 0) return null;
  if (geometry.drawRange.start !== 0 || geometry.drawRange.count < index.count) return null;
  if (Object.values(geometry.morphAttributes).some((attributes) => attributes.length > 0)) return null;

  const cached = trees.get(geometry);
  if (cached && cached.position === position && cached.positionVersion === position.version
    && cached.index === index && cached.indexVersion === index.version) return cached;

  try {
    // The installed library supports `indirect` at runtime, although its
    // current TypeScript options omit that flag.
    const options = { indirect: true, setBoundingBox: false };
    const record: TreeRecord = {
      // Indirect mode leaves the original index order and geometry intact.
      tree: new MeshBVH(geometry, options),
      position,
      positionVersion: position.version,
      index,
      indexVersion: index.version,
    };
    trees.set(geometry, record);
    return record;
  } catch {
    // Unsupported geometry must keep Three's normal hit-testing behaviour.
    return null;
  }
}

export function accelerateExhibitRaycasts(root: THREE.Object3D): () => void {
  const restore: Array<() => void> = [];

  root.traverse((object) => {
    const mesh = object as THREE.Mesh & {
      isInstancedMesh?: boolean;
      isSkinnedMesh?: boolean;
      isBatchedMesh?: boolean;
    };
    if (!mesh.isMesh || mesh.isInstancedMesh || mesh.isSkinnedMesh || mesh.isBatchedMesh) return;
    if (mesh.raycast !== THREE.Mesh.prototype.raycast || mesh.getVertexPosition !== THREE.Mesh.prototype.getVertexPosition) return;
    if (Array.isArray(mesh.material)) return;
    const geometry = mesh.geometry;
    const record = staticGeometryRecord(geometry);
    if (!record) return;

    const originalRaycast = mesh.raycast;
    let failed = false;
    const accelerated = function (this: THREE.Mesh, raycaster: THREE.Raycaster, intersects: THREE.Intersection[]) {
      // Any mutation or specialised vertex logic falls back to native raycasting.
      if (failed || this.geometry !== geometry || Array.isArray(this.material)
        || this.getVertexPosition !== THREE.Mesh.prototype.getVertexPosition
        || geometry.getAttribute("position") !== record.position || record.position.version !== record.positionVersion
        || geometry.getIndex() !== record.index || record.index.version !== record.indexVersion
        || record.position.usage !== THREE.StaticDrawUsage || record.index.usage !== THREE.StaticDrawUsage
        || geometry.groups.length > 0 || geometry.drawRange.start !== 0 || geometry.drawRange.count < record.index.count
        || Object.values(geometry.morphAttributes).some((attributes) => attributes.length > 0)) {
        originalRaycast.call(this, raycaster, intersects);
        return;
      }

      const previousTree = geometry.boundsTree;
      const previousLength = intersects.length;
      try {
        geometry.boundsTree = record.tree;
        acceleratedRaycast.call(this, raycaster, intersects);
      } catch {
        failed = true;
        intersects.length = previousLength;
        originalRaycast.call(this, raycaster, intersects);
      } finally {
        if (previousTree === undefined) delete geometry.boundsTree;
        else geometry.boundsTree = previousTree;
      }
    };

    mesh.raycast = accelerated;
    restore.push(() => {
      if (mesh.raycast === accelerated) mesh.raycast = originalRaycast;
    });
  });

  return () => restore.forEach((release) => release());
}
