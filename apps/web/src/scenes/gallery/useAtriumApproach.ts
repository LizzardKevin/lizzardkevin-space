import { useFrame } from "@react-three/fiber";
import { useState } from "react";
import { canSeeAtrium, type AtriumItem } from "./archiveInstallation";

// Preserve the geometry, materials and picking targets on return visits.
// Opaque walls and floors still mask the individual model meshes via useSightlines.
export function useAtriumApproach(item: AtriumItem, prepare?: () => void) {
  const [approached, setApproached] = useState(false);
  useFrame(({ camera }) => {
    if (approached) return;
    const { x, y, z } = camera.position;
    if (!canSeeAtrium(x, y, z, item)) return;
    prepare?.();
    setApproached(true);
  });
  return approached;
}
