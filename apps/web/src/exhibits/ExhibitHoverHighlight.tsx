import { useCallback, useEffect, useRef } from "react";
import * as THREE from "three";
import { EXHIBIT_TARGET } from "../scenes/gallery/galleryConfig";
import { resolveExhibitHoverIntensity, type ExhibitTarget } from "./exhibitTarget";

type MaterialSnapshot = {
  emissive: THREE.Color;
  emissiveIntensity: number;
};

function isMesh(obj: THREE.Object3D): obj is THREE.Mesh {
  return (obj as THREE.Mesh).isMesh === true;
}

function snapshotMaterial(material: THREE.Material): MaterialSnapshot | null {
  const m = material as THREE.MeshStandardMaterial;
  if (!("emissive" in m) || !m.emissive) return null;
  return {
    emissive: m.emissive.clone(),
    emissiveIntensity: m.emissiveIntensity ?? 0,
  };
}

function applyHover(material: THREE.Material, intensity: number) {
  const m = material as THREE.MeshStandardMaterial;
  if (!("emissive" in m) || !m.emissive) return;
  m.emissive.set(EXHIBIT_TARGET.emissiveColor);
  m.emissiveIntensity = intensity;
}

function restoreMaterial(material: THREE.Material, snap: MaterialSnapshot) {
  const m = material as THREE.MeshStandardMaterial;
  if (!("emissive" in m) || !m.emissive) return;
  m.emissive.copy(snap.emissive);
  m.emissiveIntensity = snap.emissiveIntensity;
}

/** Subtle emissive boost on the aimed exhibit mesh. */
export function ExhibitHoverHighlight({ target }: { target: ExhibitTarget | null }) {
  const snapshotsRef = useRef<Map<string, MaterialSnapshot>>(new Map());
  const meshesRef = useRef<THREE.Mesh[]>([]);
  const restoreFrameRef = useRef<number | null>(null);

  const restoreCurrentHover = useCallback(() => {
    const snapshots = snapshotsRef.current;
    for (const mesh of meshesRef.current) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        const snap = snapshots.get(mat.uuid);
        if (snap) restoreMaterial(mat, snap);
      }
    }
    snapshots.clear();
    meshesRef.current = [];
  }, []);

  useEffect(() => {
    const snapshots = snapshotsRef.current;

    if (restoreFrameRef.current !== null) {
      cancelAnimationFrame(restoreFrameRef.current);
      restoreFrameRef.current = null;
    }

    if (!target) {
      restoreFrameRef.current = requestAnimationFrame(() => {
        restoreFrameRef.current = null;
        restoreCurrentHover();
      });
      return;
    }

    restoreCurrentHover();
    if (target.interactionKind !== "exhibit" || target.suppressHoverHighlight) return;

    const meshes: THREE.Mesh[] = [];
    const intensity = resolveExhibitHoverIntensity(target.object);
    target.object.traverse((obj) => {
      if (!isMesh(obj)) return;
      meshes.push(obj);
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (snapshots.has(mat.uuid)) continue;
        const snap = snapshotMaterial(mat);
        if (!snap) continue;
        snapshots.set(mat.uuid, snap);
        applyHover(mat, intensity);
      }
    });
    meshesRef.current = meshes;

    return () => {
      if (restoreFrameRef.current !== null) {
        cancelAnimationFrame(restoreFrameRef.current);
      }
      restoreFrameRef.current = requestAnimationFrame(() => {
        restoreFrameRef.current = null;
        restoreCurrentHover();
      });
    };
  }, [restoreCurrentHover, target]);

  return null;
}
