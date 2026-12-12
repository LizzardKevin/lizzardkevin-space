import { ExtrudeGeometry, PlaneGeometry, type BufferGeometry } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { PRINT_FINISH, type PrintPlacement } from "./galleryPrintLayout.ts";
import { printSurround } from "./printSurround.ts";

type Sheet = PrintPlacement & { tile?: number; cells?: number };

function combined(parts: BufferGeometry[]) {
  const batch = mergeGeometries(parts);
  parts.forEach((geometry) => geometry.dispose());
  return batch;
}

// Draw each wall collection as a pair of static surfaces. The map grid uses
// top-left image coordinates, with two-by-two tiles for the largest prints.
export function printSheets(works: readonly Sheet[], columns: number) {
  const frames: BufferGeometry[] = [],
    pictures: BufferGeometry[] = [];
  const { rim, depth } = PRINT_FINISH;
  const rows = Math.ceil(
    Math.max(
      ...works.map(({ tile, cells }, i) => (tile ?? i) + ((cells ?? 1) - 1) * columns + (cells ?? 1)),
    ) / columns,
  );
  works.forEach(({ width, height, position, rotation, cells = 1 }, index) => {
    const w = width - 2 * rim,
      h = height - 2 * rim;
    const frame = new ExtrudeGeometry(printSurround(width, height, w, h), { depth, bevelEnabled: false });
    frames.push(frame.rotateY(rotation).translate(...position));
    const image = new PlaneGeometry(w, h);
    const uv = image.attributes.uv;
    const cell = works[index].tile ?? index;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(
        i,
        ((cell % columns) + cells * uv.getX(i)) / columns,
        1 - (Math.floor(cell / columns) + cells * (1 - uv.getY(i))) / rows,
      );
    }
    pictures.push(
      image
        .translate(0, 0, depth - 0.005)
        .rotateY(rotation)
        .translate(...position),
    );
  });
  return { frames: combined(frames), pictures: combined(pictures) };
}
