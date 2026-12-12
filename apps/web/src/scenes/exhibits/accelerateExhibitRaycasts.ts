import * as THREE from "three";
import { acceleratedRaycast, MeshBVH } from "three-mesh-bvh";
import { fixedModels, originalForPicking, registerDistantIndex } from "./exhibitDetail.ts";
import type { DistantIndex } from "./distantIndex.ts";
import { indexOptions, readExhibitIndex, type ExhibitIndex } from "./exhibitIndex.ts";

const MIN_TRIANGLES = 2048;
// The gallery walls have broad bounds but only hundreds of triangles each.
const MIN_OCCLUDER_TRIANGLES = 128;
const OCCLUSION_EPSILON = 0.05;

type TreeRecord = {
  tree: MeshBVH | null;
  position: THREE.BufferAttribute;
  positionVersion: number;
  index: THREE.BufferAttribute;
  indexVersion: number;
};

// GLTF clones share geometry. A weak cache shares the acceleration data without
// keeping an unloaded geometry alive or attaching state to its render buffers.
const trees = new WeakMap<THREE.BufferGeometry, TreeRecord>();

let builder: Worker | undefined;
const jobs = new Map<MessagePort, THREE.BufferGeometry>();

export function releaseExhibitBuilder() {
  builder?.terminate();
  builder = undefined;
  for (const [port, geometry] of jobs) {
    port.close();
    if (!trees.get(geometry)?.tree) trees.delete(geometry);
  }
  jobs.clear();
}

// Large models used to build their picking trees in the frame that first
// exposed them. Transfer copies only; the original arrays stay drawable.
function indexLargeMesh(geometry: THREE.BufferGeometry, record: TreeRecord) {
  const positions = record.position.array;
  const index = record.index.array;
  if (typeof Worker === "undefined" || record.index.count < 4096 * 3 ||
    !(positions instanceof Float32Array) || !(index instanceof Uint16Array || index instanceof Uint32Array)) {
    record.tree = new MeshBVH(geometry, indexOptions);
    return;
  }
  builder ??= new Worker(new URL("./exhibitIndex.worker.ts", import.meta.url), { type: "module" });
  const job = { positions: positions.slice(), index: index.slice(), fixed:fixedModels.has(geometry) };
  const { port1, port2 } = new MessageChannel();
  jobs.set(port1, geometry);
  port1.onmessage = ({ data }: MessageEvent<{tree?:ExhibitIndex;distant?:DistantIndex}>) => {
    if (!data.tree || !job.fixed) {
      jobs.delete(port1);
      port1.close();
    }
    if (trees.get(geometry) === record && geometry.getAttribute("position") === record.position && geometry.index === record.index &&
      record.position.version === record.positionVersion && record.index.version === record.indexVersion) {
      if (data.tree) record.tree = readExhibitIndex(data.tree, geometry);
      if (data.distant) registerDistantIndex(geometry, data.distant);
    }
  };
  builder.postMessage(job, [job.positions.buffer, job.index.buffer, port2]);
}

function staticGeometryRecord(geometry: THREE.BufferGeometry, minTriangles: number): TreeRecord | null {
  const position = geometry.getAttribute("position");
  const index = geometry.getIndex();
  if (!(position instanceof THREE.BufferAttribute) || !index) return null;
  if (position.usage !== THREE.StaticDrawUsage || index.usage !== THREE.StaticDrawUsage) return null;
  if (index.count / 3 < minTriangles || geometry.groups.length > 0) return null;
  if (geometry.drawRange.start !== 0 || geometry.drawRange.count < index.count) return null;
  if (Object.values(geometry.morphAttributes).some((attributes) => attributes.length > 0)) return null;

  const cached = trees.get(geometry);
  if (cached && cached.position === position && cached.positionVersion === position.version
    && cached.index === index && cached.indexVersion === index.version) return cached;

  try {
    const record: TreeRecord = {
      tree: null,
      position,
      positionVersion: position.version,
      index,
      indexVersion: index.version,
    };
    indexLargeMesh(geometry, record);
    trees.set(geometry, record);
    return record;
  } catch {
    // Unsupported geometry must keep Three's normal hit-testing behaviour.
    return null;
  }
}

export function accelerateExhibitRaycasts(root: THREE.Object3D): () => void {
  const meshes: THREE.Mesh[] = [];
  root.traverse((object) => {
    if (object instanceof THREE.Mesh) meshes.push(object);
  });
  return accelerateMeshes(meshes, MIN_TRIANGLES);
}

/** Static gallery colliders are invisible, but still block the line of sight. */
export function createExhibitOcclusion(scene: THREE.Scene) {
  const meshes: THREE.Mesh[] = [];
  scene.traverse((object) => {
    if (object instanceof THREE.Mesh && object.name.startsWith("COL_") && !object.name.startsWith("COL_SELECTOR_MOVING_")) {
      meshes.push(object);
    }
  });
  const dispose = accelerateMeshes(meshes, MIN_OCCLUDER_TRIANGLES);
  const blockers: THREE.Intersection[] = [];
  return {
    dispose,
    isBlocked(caster: THREE.Raycaster, hitDistance: number) {
      const limit = hitDistance - OCCLUSION_EPSILON;
      if (limit <= caster.near) return false;
      const far = caster.far;
      caster.far = Math.min(far, limit);
      blockers.length = 0;
      try {
        const blocker = caster.intersectObjects(meshes, false, blockers)[0];
        return Boolean(blocker && blocker.distance < limit);
      } finally {
        caster.far = far;
      }
    },
  };
}

function accelerateMeshes(meshes: THREE.Mesh[], minTriangles: number) {
  const restore: Array<() => void> = [];

  meshes.forEach((object) => {
    const mesh = object as THREE.Mesh & {
      isInstancedMesh?: boolean;
      isSkinnedMesh?: boolean;
      isBatchedMesh?: boolean;
    };
    if (mesh.isInstancedMesh || mesh.isSkinnedMesh || mesh.isBatchedMesh) return;
    if (mesh.raycast !== THREE.Mesh.prototype.raycast || mesh.getVertexPosition !== THREE.Mesh.prototype.getVertexPosition) return;
    if (Array.isArray(mesh.material)) return;
    const geometry = mesh.geometry;
    const record = staticGeometryRecord(geometry, minTriangles);
    if (!record) return;

    const originalRaycast = mesh.raycast;
    let failed = false;
    const accelerated = function (this: THREE.Mesh, raycaster: THREE.Raycaster, intersects: THREE.Intersection[]) {
      // Any mutation or specialised vertex logic falls back to native raycasting.
      if (!record.tree || failed || originalForPicking(this.geometry) !== geometry || Array.isArray(this.material)
        || this.getVertexPosition !== THREE.Mesh.prototype.getVertexPosition
        || geometry.getAttribute("position") !== record.position || record.position.version !== record.positionVersion
        || geometry.getIndex() !== record.index || record.index.version !== record.indexVersion
        || record.position.usage !== THREE.StaticDrawUsage || record.index.usage !== THREE.StaticDrawUsage
        || geometry.groups.length > 0 || geometry.drawRange.start !== 0 || geometry.drawRange.count < record.index.count
        || Object.values(geometry.morphAttributes).some((attributes) => attributes.length > 0)) {
        originalRaycast.call(this, raycaster, intersects);
        return;
      }

      const drawn = this.geometry;
      const previousTree = geometry.boundsTree;
      const previousLength = intersects.length;
      try {
        this.geometry = geometry;
        geometry.boundsTree = record.tree;
        acceleratedRaycast.call(this, raycaster, intersects);
      } catch {
        failed = true;
        intersects.length = previousLength;
        originalRaycast.call(this, raycaster, intersects);
      } finally {
        this.geometry = drawn;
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
