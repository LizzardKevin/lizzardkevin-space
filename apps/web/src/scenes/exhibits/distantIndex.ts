import { MeshoptSimplifier } from "meshoptimizer/simplifier";
import type { ExhibitBuffers } from "./exhibitIndex.ts";

export type DistantIndex = { index: Uint16Array | Uint32Array; error: number };

// A second triangle list, reusing the original positions and painted light.
// Never prune disconnected details such as rails, roofs or window frames.
export async function distantIndex(data: ExhibitBuffers): Promise<DistantIndex | undefined> {
  if (data.index.length < 27000 || !MeshoptSimplifier.supported) return;
  await MeshoptSimplifier.ready;
  const [reduced, error] = MeshoptSimplifier.simplify(
    Uint32Array.from(data.index),
    data.positions,
    3,
    Math.floor((data.index.length * 0.28) / 3) * 3,
    0.006,
    ["ErrorAbsolute", "Permissive"],
  );
  if (reduced.length < 3 || reduced.length > data.index.length * 0.78) return;
  return { index: data.index instanceof Uint16Array ? Uint16Array.from(reduced) : reduced, error };
}
