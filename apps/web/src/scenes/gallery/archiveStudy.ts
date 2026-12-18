import { BufferAttribute, BufferGeometry, Color, type Mesh, type Texture } from "three";
import { architecturalGlass } from "./galleryReflections.ts";

export function studyGlass(reflections: Texture, tinted: boolean) {
  const glass = architecturalGlass({
    color: new Color(tinted ? "#407aa4" : "#dcddde"),
    name: tinted ? "Blue glazing" : "Clear glazing",
    opacity: tinted ? .33 : .16,
    roughness: .19,
  }, reflections, true);
  // These meshes carry positions and baked colour only. Derive flat normals
  // from the surface so the reflection follows the original curtain wall.
  glass.flatShading = true;
  return glass;
}

const ranges = new WeakMap<Mesh, BufferGeometry[]>();

/** Three independent draws share one set of vertex buffers and disjoint index views. */
export function studySurfaces(source: Mesh) {
  const cached = ranges.get(source);
  if (cached) return cached;
  const original = source.geometry;
  const counts: number[] = source.userData.finishCounts;
  const index = original.index!.array;
  let offset = 0;
  const surfaces = counts.map(count => {
    const part = new BufferGeometry();
    part.setAttribute("position", original.getAttribute("position"));
    part.setAttribute("color", original.getAttribute("color"));
    part.setIndex(new BufferAttribute(index.subarray(offset, offset + count * 3), 1));
    offset += count * 3;
    return part;
  });
  original.addEventListener("dispose", () => {
    surfaces.forEach(part => part.dispose());
    ranges.delete(source);
  });
  ranges.set(source, surfaces);
  return surfaces;
}
