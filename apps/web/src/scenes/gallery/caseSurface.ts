import { markPlinth } from "./plinth.ts";
import { BoxGeometry } from "three";
import { ARCHIVE_MODELS, type ArchiveModel } from "./archiveInstallation.ts";

// The main hall table tops share the same light map. The vertical edges and
// underside use one clean corner of their own tile.
export function caseSurface(spec: ArchiveModel) {
  const [width, height, depth] = spec.size;
  const tile = ARCHIVE_MODELS.findIndex((item) => item.id === spec.id);
  return plinthBox(width, height, depth, tile, ARCHIVE_MODELS.length);
}

export function plinthBox(width: number, height: number, depth: number, tile = 0, count = 1) {
  const geometry = new BoxGeometry(width, height, depth);
  const { uv, normal } = geometry.attributes;
  const margin = 0.5 / 512;
  for (let i = 0; i < uv.count; i++) {
    const top = normal.getY(i) > 0;
    const u = top ? margin + uv.getX(i) * (1 - 2 * margin) : margin;
    uv.setXY(i, (tile + u) / count, top ? uv.getY(i) : margin);
  }
  return markPlinth(geometry);
}
