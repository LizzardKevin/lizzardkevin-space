import { BufferAttribute, DynamicDrawUsage, type Color } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { SpaceMinimapFloorPiece } from "./minimapModel.ts";

// All walkable pieces use a single translucent material. The CPU floor
// index still uses individual meshes. Only the changing tint ranges upload.
export function buildWalkLayer(
  pieces: readonly SpaceMinimapFloorPiece[],
  ink: Color,
  floor: number,
  stair: number,
) {
  const geometry = mergeGeometries(pieces.map((piece) => piece.geometry));
  if (!geometry) throw new Error("Minimap floor pieces must have indexed positions in world coordinates");
  const rgba = new Uint8Array(geometry.getAttribute("position").count * 4);
  const colors = new BufferAttribute(rgba, 4, true);
  colors.setUsage(DynamicDrawUsage);
  geometry.setAttribute("color", colors);
  const packed = new Uint32Array(rgba.buffer);
  const bytes = new Uint8Array(4);
  const pixel = new Uint32Array(bytes.buffer);
  const fill = (first: number, count: number, tint: Color, opacity: number) => {
    bytes[0] = Math.round(tint.r * 255);
    bytes[1] = Math.round(tint.g * 255);
    bytes[2] = Math.round(tint.b * 255);
    bytes[3] = Math.round(Math.min(1, Math.max(0, opacity)) * 255);
    packed.fill(pixel[0], first, first + count);
  };
  let cursor = 0;
  const entries = pieces.map(({ name, kind, geometry: piece }) => {
    const first = cursor;
    const count = piece.getAttribute("position").count;
    cursor += count;
    const opacity = kind === "stair" ? stair : floor;
    fill(first, count, ink, opacity);
    return { name, kind, first, count, color: ink.clone(), opacity };
  });
  return {
    geometry,
    entries,
    paint(entry: (typeof entries)[number]) {
      fill(entry.first, entry.count, entry.color, entry.opacity);
      colors.addUpdateRange(entry.first * 4, entry.count * 4);
      colors.needsUpdate = true;
    },
  };
}
