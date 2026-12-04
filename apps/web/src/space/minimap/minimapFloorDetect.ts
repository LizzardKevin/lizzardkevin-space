import type { SpaceMinimapFloorPiece } from "./minimapModel";

/** Pose is the capsule centre, 0.65 m half-height plus a 0.25 m radius. */
export const SPACE_MINIMAP_FEET_OFFSET = -0.9;
export const SPACE_MINIMAP_FLOOR_TOP_TOLERANCE = 0.35;
export const SPACE_MINIMAP_STAIR_SPAN_BELOW = 0.5;
export const SPACE_MINIMAP_STAIR_SPAN_ABOVE = 0.5;

const EDGE_MARGIN = 0.05;
const CELL_SIZE = 4;
type Footprint = {
  piece: SpaceMinimapFloorPiece;
  x: number; y: number; z: number;
  bx: number; by: number; bz: number;
  cx: number; cy: number; cz: number;
  area: number;
  marginA: number; marginB: number; marginC: number;
};
type FootprintGrid = Map<string, Footprint[]>;
const grids = new WeakMap<readonly SpaceMinimapFloorPiece[], FootprintGrid>();
const cell = (coordinate: number) => Math.floor(coordinate / CELL_SIZE);

// The gallery rings have real openings. Index upward faces of the stripped
// model once in XZ, retaining height for overlapping decks and spiral treads.
function indexFootprints(pieces: readonly SpaceMinimapFloorPiece[]) {
  const grid: FootprintGrid = new Map();
  for (const piece of pieces) {
    const positions = piece.geometry.getAttribute("position");
    if (!positions) continue;
    const indices = piece.geometry.getIndex();
    const count = indices?.count ?? positions.count;
    for (let i = 0; i < count; i += 3) {
      const a = indices?.getX(i) ?? i;
      const b = indices?.getX(i + 1) ?? i + 1;
      const c = indices?.getX(i + 2) ?? i + 2;
      const x = positions.getX(a), y = positions.getY(a), z = positions.getZ(a);
      const bx = positions.getX(b) - x, bz = positions.getZ(b) - z;
      const cx = positions.getX(c) - x, cz = positions.getZ(c) - z;
      const area = bz * cx - bx * cz;
      if (area <= 1e-6) continue;
      const face: Footprint = {
        piece, x, y, z, bx, bz, cx, cz, area,
        by: positions.getY(b) - y, cy: positions.getY(c) - y,
        marginA: EDGE_MARGIN * Math.hypot(cx - bx, cz - bz),
        marginB: EDGE_MARGIN * Math.hypot(cx, cz),
        marginC: EDGE_MARGIN * Math.hypot(bx, bz),
      };
      const minX = cell(x + Math.min(0, bx, cx) - EDGE_MARGIN);
      const maxX = cell(x + Math.max(0, bx, cx) + EDGE_MARGIN);
      const minZ = cell(z + Math.min(0, bz, cz) - EDGE_MARGIN);
      const maxZ = cell(z + Math.max(0, bz, cz) + EDGE_MARGIN);
      for (let ix = minX; ix <= maxX; ix++) {
        for (let iz = minZ; iz <= maxZ; iz++) {
          const key = `${ix},${iz}`;
          const faces = grid.get(key);
          if (faces) faces.push(face);
          else grid.set(key, [face]);
        }
      }
    }
  }
  grids.set(pieces, grid);
  return grid;
}

// A margin around the three infinite edge lines would turn a very sharp
// corner into a long spur. Clip to the finite edge before accepting a near hit.
function edgeHeight(dx: number, dz: number, ex: number, ez: number, y: number, rise: number) {
  const t = Math.max(0, Math.min(1, (dx * ex + dz * ez) / (ex * ex + ez * ez)));
  const gapX = dx - t * ex, gapZ = dz - t * ez;
  return gapX * gapX + gapZ * gapZ <= EDGE_MARGIN ** 2 ? y + t * rise : -Infinity;
}

export function resolveSpaceMinimapFloorAt(
  pieces: readonly SpaceMinimapFloorPiece[],
  position: readonly [number, number, number],
): string | null {
  const [x, y, z] = position;
  const feet = y + SPACE_MINIMAP_FEET_OFFSET;
  const grid = grids.get(pieces) ?? indexFootprints(pieces);
  const faces = grid.get(`${cell(x)},${cell(z)}`);
  if (!faces) return null;

  let highest = -Infinity;
  let hit: SpaceMinimapFloorPiece | null = null;
  for (const face of faces) {
    const dx = x - face.x, dz = z - face.z;
    const b = dz * face.cx - dx * face.cz;
    const c = dx * face.bz - dz * face.bx;
    if (b < -face.marginB || c < -face.marginC || b + c > face.area + face.marginA) continue;
    const a = face.area - b - c;
    const top = a >= 0 && b >= 0 && c >= 0
      ? face.y + (b * face.by + c * face.cy) / face.area
      : Math.max(
          edgeHeight(dx, dz, face.bx, face.bz, face.y, face.by),
          edgeHeight(dx, dz, face.cx, face.cz, face.y, face.cy),
          edgeHeight(dx - face.bx, dz - face.bz, face.cx - face.bx, face.cz - face.bz, face.y + face.by, face.cy - face.by),
        );
    if (top === -Infinity) continue;
    const stair = face.piece.kind === "stair";
    const tolerance = stair ? SPACE_MINIMAP_STAIR_SPAN_BELOW : SPACE_MINIMAP_FLOOR_TOP_TOLERANCE;
    if (top > feet + tolerance || top < highest) continue;
    if (stair && feet > top + SPACE_MINIMAP_STAIR_SPAN_ABOVE) continue;
    if (top === highest && !stair) continue;
    highest = top;
    hit = face.piece;
  }
  return hit?.name ?? null;
}
