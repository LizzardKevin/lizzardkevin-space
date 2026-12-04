import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2, Vector3 } from "three";
import { TextGeometry } from "three/addons/geometries/TextGeometry.js";
import type { Font } from "three/addons/loaders/FontLoader.js";

type GlyphCut = Readonly<{ piece: number; angle: number; offset: number }>;
type CutVertex = { position: Vector3; normal: Vector3 };
type CutTriangles = { positions: number[]; normals: number[] };

// The signature uses a smaller font with the same bevel and extrusion as the main title.
export const SIGNATURE_GLYPH_CUTS: Readonly<Record<string, readonly GlyphCut[]>> = {
  L: [
    { piece: 0, angle: 111, offset: 0 },
    { piece: 1, angle: 139, offset: -0.04 },
    { piece: 0, angle: 66, offset: 0.0638 },
    { piece: 3, angle: 66, offset: -0.1504 },
    { piece: 1, angle: 154, offset: 0.1039 },
    { piece: 4, angle: 22, offset: 0.0332 },
  ],
  I: [
    { piece: 0, angle: 83, offset: 0.0224 },
    { piece: 1, angle: 125, offset: -0.1043 },
    { piece: 0, angle: 37, offset: 0.0638 },
    { piece: 2, angle: 154, offset: -0.0031 },
    { piece: 0, angle: 96, offset: 0.1497 },
    { piece: 4, angle: 53, offset: -0.029 },
  ],
  Z: [
    { piece: 0, angle: 96, offset: -0.0469 },
    { piece: 0, angle: 154, offset: -0.0008 },
    { piece: 2, angle: 66, offset: -0.1451 },
    { piece: 0, angle: 53, offset: 0.111 },
    { piece: 1, angle: 125, offset: 0.1252 },
    { piece: 4, angle: 22, offset: 0.0188 },
  ],
  A: [
    { piece: 0, angle: 66, offset: -0.0537 },
    { piece: 0, angle: 22, offset: 0.0724 },
    { piece: 2, angle: 154, offset: 0.0229 },
    { piece: 1, angle: 111, offset: 0.094 },
    { piece: 4, angle: 22, offset: -0.0083 },
    { piece: 2, angle: 154, offset: -0.0148 },
  ],
  R: [
    { piece: 0, angle: 111, offset: 0.0269 },
    { piece: 1, angle: 154, offset: -0.0976 },
    { piece: 0, angle: 37, offset: 0.0637 },
    { piece: 2, angle: 66, offset: -0.1285 },
    { piece: 1, angle: 154, offset: 0.1482 },
    { piece: 3, angle: 83, offset: -0.0182 },
  ],
  D: [
    { piece: 0, angle: 83, offset: 0.0333 },
    { piece: 1, angle: 154, offset: 0.04 },
    { piece: 0, angle: 37, offset: 0.0581 },
    { piece: 3, angle: 37, offset: 0.0142 },
    { piece: 0, angle: 169, offset: -0.0419 },
    { piece: 5, angle: 111, offset: -0.1471 },
  ],
  K: [
    { piece: 0, angle: 125, offset: 0.0037 },
    { piece: 0, angle: 53, offset: -0.0007 },
    { piece: 2, angle: 169, offset: -0.0125 },
    { piece: 0, angle: 22, offset: 0.0606 },
    { piece: 2, angle: 154, offset: 0.1244 },
    { piece: 5, angle: 53, offset: -0.037 },
  ],
  E: [
    { piece: 0, angle: 96, offset: -0.0234 },
    { piece: 0, angle: 154, offset: 0.0959 },
    { piece: 2, angle: 37, offset: -0.1163 },
    { piece: 1, angle: 66, offset: 0.1418 },
    { piece: 3, angle: 125, offset: -0.1498 },
    { piece: 2, angle: 53, offset: 0.025 },
  ],
  V: [
    { piece: 0, angle: 169, offset: -0.0374 },
    { piece: 0, angle: 139, offset: 0.0966 },
    { piece: 2, angle: 53, offset: 0.0568 },
    { piece: 1, angle: 83, offset: -0.0883 },
    { piece: 3, angle: 83, offset: 0.1392 },
    { piece: 1, angle: 154, offset: 0.0457 },
  ],
  N: [
    { piece: 0, angle: 22, offset: -0.0251 },
    { piece: 0, angle: 139, offset: -0.1023 },
    { piece: 2, angle: 37, offset: -0.1191 },
    { piece: 0, angle: 53, offset: 0.1541 },
    { piece: 1, angle: 169, offset: -0.0237 },
    { piece: 4, angle: 96, offset: 0.1011 },
  ],
};

export const SPACE_GLYPH_CUTS: Readonly<Record<string, readonly GlyphCut[]>> = {
  S: [
    { piece: 0, angle: 104.6, offset: 0.0174 },
    { piece: 1, angle: 22, offset: 0.1215 },
    { piece: 0, angle: 139, offset: 0.3952 },
    { piece: 3, angle: 66, offset: -0.4893 },
    { piece: 1, angle: 37, offset: 0.3477 },
    { piece: 4, angle: 83, offset: -0.4093 },
  ],
  P: [
    { piece: 0, angle: 100.2, offset: 0.0846 },
    { piece: 0, angle: 139, offset: 0.4339 },
    { piece: 2, angle: 37, offset: -0.0805 },
    { piece: 1, angle: 22, offset: 0.1625 },
    { piece: 4, angle: 154, offset: 0.1558 },
    { piece: 1, angle: 66, offset: 0.4445 },
  ],
  A: [
    { piece: 0, angle: 77.6, offset: 0.0469 },
    { piece: 1, angle: 22, offset: -0.3489 },
    { piece: 1, angle: 154, offset: -0.3595 },
    { piece: 0, angle: 111, offset: 0.3702 },
    { piece: 2, angle: 66, offset: -0.1918 },
    { piece: 1, angle: 169, offset: 0.0195 },
  ],
  C: [
    { piece: 0, angle: 80.9, offset: -0.0059 },
    { piece: 1, angle: 22, offset: -0.0630 },
    { piece: 0, angle: 139, offset: 0.2614 },
    { piece: 3, angle: 53, offset: -0.4916 },
    { piece: 0, angle: 22, offset: -0.1437 },
    { piece: 4, angle: 125, offset: -0.1656 },
  ],
  E: [
    { piece: 0, angle: 98, offset: -0.1783 },
    { piece: 0, angle: 154, offset: 0.3896 },
    { piece: 1, angle: 66, offset: 0.3597 },
    { piece: 3, angle: 66, offset: -0.5014 },
    { piece: 2, angle: 125, offset: 0.0549 },
    { piece: 4, angle: 22, offset: 0.0046 },
  ],
};

export function createCenteredLobbyTextGeometry(text: string, font: Font, size: number, depth: number, center?: Vector3) {
  const geometry = new TextGeometry(text, {
    font,
    size,
    depth,
    curveSegments: 3,
    bevelEnabled: true,
    bevelSegments: 1,
    bevelSize: 0.025,
    bevelThickness: 0.025,
  });
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox;
  if (bounds) {
    if (center) bounds.getCenter(center);
    geometry.translate(
      -(bounds.min.x + bounds.max.x) / 2,
      -(bounds.min.y + bounds.max.y) / 2,
      0,
    );
  }
  return geometry;
}

function addTriangle(triangles: CutTriangles, ...vertices: CutVertex[]) {
  for (const { position, normal } of vertices) {
    triangles.positions.push(position.x, position.y, position.z);
    triangles.normals.push(normal.x, normal.y, normal.z);
  }
}

function traceCutContours(segments: readonly [Vector3, Vector3][]): Vector3[][] {
  const points: Vector3[] = [];
  const neighbors = new Map<number, Set<number>>();
  function vertexIndex(point: Vector3) {
    const existing = points.findIndex((candidate) => point.distanceToSquared(candidate) < 1e-12);
    return existing < 0 ? points.push(point) - 1 : existing;
  }
  function addEdge(from: number, to: number) {
    const links = neighbors.get(from) ?? new Set<number>();
    links.add(to);
    neighbors.set(from, links);
  }
  for (const [from, to] of segments) {
    const a = vertexIndex(from);
    const b = vertexIndex(to);
    if (a === b) continue;
    addEdge(a, b);
    addEdge(b, a);
  }

  const contours: Vector3[][] = [];
  while (neighbors.size > 0) {
    const start = neighbors.keys().next().value!;
    const contour: Vector3[] = [];
    let current = start;
    do {
      contour.push(points[current]);
      const links = neighbors.get(current);
      const next = links?.values().next().value;
      if (next === undefined) break;
      links?.delete(next);
      if (!links?.size) neighbors.delete(current);
      const reverseLinks = neighbors.get(next);
      reverseLinks?.delete(current);
      if (!reverseLinks?.size) neighbors.delete(next);
      current = next;
    } while (current !== start);
    if (current === start && contour.length >= 3) contours.push(contour);
  }
  return contours;
}

/** Slice through the bevel, shell and any earlier fracture faces. */
function sliceGlyphPiece(source: BufferGeometry, { angle, offset }: GlyphCut) {
  const position = source.getAttribute("position");
  const normal = source.getAttribute("normal");
  const radians = angle * Math.PI / 180;
  const cutNormal = new Vector3(Math.cos(radians), Math.sin(radians), 0);
  const cutTangent = new Vector3(-cutNormal.y, cutNormal.x, 0);
  const segments: [Vector3, Vector3][] = [];
  const halves = [1, -1].map((side) => ({
    side,
    groups: Array.from({ length: 3 }, (): CutTriangles => ({ positions: [], normals: [] })),
  }));

  for (const { start, count, materialIndex } of source.groups) {
    for (let index = start; index < start + count; index += 3) {
      const triangle = Array.from({ length: 3 }, (_, corner): CutVertex => ({
        position: new Vector3().fromBufferAttribute(position, index + corner),
        normal: new Vector3().fromBufferAttribute(normal, index + corner),
      }));
      const distances = triangle.map(({ position }) => position.dot(cutNormal) - offset);
      const intersections = distances.map((distance, corner) => {
        const next = (corner + 1) % 3;
        if ((distance >= 0) === (distances[next] >= 0)) return null;
        const blend = distance / (distance - distances[next]);
        return {
          position: triangle[corner].position.clone().lerp(triangle[next].position, blend),
          normal: triangle[corner].normal.clone().lerp(triangle[next].normal, blend).normalize(),
        };
      });
      const boundary = intersections.filter((vertex) => vertex !== null);
      if (boundary.length === 2) segments.push([boundary[0].position, boundary[1].position]);

      for (const { side, groups } of halves) {
        const polygon: CutVertex[] = [];
        for (let corner = 0; corner < 3; corner += 1) {
          if (distances[corner] * side >= 0) polygon.push(triangle[corner]);
          const intersection = intersections[corner];
          if (intersection) polygon.push(intersection);
        }
        for (let vertex = 1; vertex < polygon.length - 1; vertex += 1) {
          addTriangle(groups[materialIndex ?? 0], polygon[0], polygon[vertex], polygon[vertex + 1]);
        }
      }
    }
  }

  // A vertical slice through these extrusions can have separate contours around the counters.
  for (const contour of traceCutContours(segments)) {
    const projected = contour.map((point) => new Vector2(point.dot(cutTangent), point.z));
    for (const [a, b, c] of ShapeUtils.triangulateShape(projected, [])) {
      const winding = Math.sign(new Vector2().subVectors(projected[b], projected[a])
        .cross(new Vector2().subVectors(projected[c], projected[a])));
      for (const { side, groups } of halves) {
        const outwardNormal = cutNormal.clone().multiplyScalar(-side);
        const indices = winding === -side ? [a, b, c] : [a, c, b];
        addTriangle(groups[2], ...indices.map((index) => ({ position: contour[index], normal: outwardNormal })));
      }
    }
  }

  return halves.map(({ groups }) => {
    const geometry = new BufferGeometry();
    let start = 0;
    for (const [index, { positions }] of groups.entries()) {
      geometry.addGroup(start, positions.length / 3, index);
      start += positions.length / 3;
    }
    geometry.setAttribute("position", new Float32BufferAttribute(groups.flatMap((group) => group.positions), 3));
    geometry.setAttribute("normal", new Float32BufferAttribute(groups.flatMap((group) => group.normals), 3));
    return geometry;
  });
}

/** Each cut replaces one piece in place with the positive and negative sides of its plane. */
export function splitLobbyGlyphGeometry(source: TextGeometry, cuts: readonly GlyphCut[]) {
  const pieces: BufferGeometry[] = [source];
  for (const cut of cuts) {
    const piece = pieces[cut.piece];
    pieces.splice(cut.piece, 1, ...sliceGlyphPiece(piece, cut));
    if (piece !== source) piece.dispose();
  }
  return pieces.map((geometry) => {
    geometry.computeBoundingBox();
    const pivot = geometry.boundingBox!.getCenter(new Vector3());
    return { geometry, pivot };
  });
}
