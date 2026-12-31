import { BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, ShapePath, ShapeUtils, Vector2, Vector3 } from "three";
import title from "./spaceInkTitle.generated.json" with { type: "json" };
import { LOBBY_OUTLINES, LOBBY_RIM, type LobbyOutline } from "./lobbyGlassProfiles.ts";

export type InkGlyph = keyof typeof title.outlines;
type GlyphCut = readonly [piece: number, angleDegrees: number, offsetInFontUnits: number];
type CutVertex = { position: Vector3; normal: Vector3 };
type CutTriangles = { positions: number[]; normals: number[] };

// Distances are measured from the centered glyph. The first cuts of L, i and E
// separate the original disconnected components before slicing individual strokes.
const cuts: Record<InkGlyph, readonly GlyphCut[]> = {
  "L": [[0, 90, -156], [0, 0, -3.96], [0, 29, 110.37], [2, 52, -35.23], [4, 65, -256.42], [2, 105, 294.46]],
  "i": [[0, 87, 164.03], [0, 23, 136.58], [2, 167, -14.97], [3, 74, -158.44], [2, 114, -16.24], [3, 126, -91.86]],
  "z": [[0, 118, 18.75], [1, 53, -139.99], [0, 29, 89.93], [2, 130, -104.69], [4, 168, 43.89], [1, 105, 217.58]],
  "z.alt": [[0, 128, -25.14], [0, 65, 144.47], [2, 102, -185.26], [1, 54, -42.12], [0, 157, -0.42], [4, 75, -45.33]],
  "a": [[0, 52, -29.15], [0, 15, 168.76], [2, 142, -74.22], [1, 74, 155.04], [3, 64, -177.82], [2, 165, -30.69]],
  "r": [[0, 36, -24.68], [1, 129, 78.05], [0, 144, 95.4], [3, 62, -256.62], [1, 166, -88.52], [0, 15, -32.31]],
  "d": [[0, 42, -42.9], [0, 24, 123.47], [2, 168, 96.56], [0, 141, -85.09], [4, 100, -310.86], [3, 127, 65.06]],
  "K": [[0, 24, -84.61], [0, 115, 69.07], [2, 77, -126.66], [0, 48, 260.04], [4, 160, 113.17], [2, 141, -123.12]],
  "e": [[0, 129, 17.71], [1, 104, -147.32], [0, 60, 92.61], [2, 15, 128.06], [1, 73, 5.75], [5, 157, -122.18]],
  "v": [[0, 169, 6.24], [0, 30, -131.67], [2, 53, 114.54], [0, 143, 198.34], [4, 104, -146.95], [2, 74, -167.56]],
  "n": [[0, 166, -36.49], [0, 104, 23.52], [2, 49, 96.36], [0, 29, -10.76], [3, 131, 3.6], [5, 74, -151.11]],
  "S": [[0, 63, 3.8], [0, 73, 236.43], [2, 102, -132.52], [3, 19, -101.07], [1, 125, 24.46], [0, 159, 11.26]],
  "P": [[0, 54, 11.06], [0, 106, 225.27], [2, 15, -217.65], [1, 37, 229.58], [0, 156, 145.56], [4, 130, -10.6]],
  "A": [[0, 24, 42.11], [1, 73, -138.29], [0, 105, 99.48], [3, 36, -290.55], [2, 147, 150.22], [1, 115, -174.68]],
  "C": [[0, 77, -2.01], [0, 105, 207.77], [2, 168, 95.61], [1, 143, 65.55], [4, 14, -35.18], [0, 29, 116.87]],
  "E": [[0, 90, 140], [1, 88, -135.59], [0, 20, 94.94], [2, 146, 0.94], [4, 17, -117.41], [0, 61, 312.75]],
};

export function inkShapes(key: InkGlyph, height: number) {
  const path = new ShapePath();
  const s = height / title.cap;
  for (const [start, ...segments] of title.outlines[key]) {
    path.moveTo(start[0] * s, start[1] * s);
    for (const [x, y, endX, endY] of segments) {
      if (endX === undefined) path.lineTo(x * s, y * s);
      else path.quadraticCurveTo(x * s, y * s, endX * s, endY * s);
    }
  }
  return path.toShapes(false);
}

export function createCenteredLobbyTextGeometry(
  key: InkGlyph, size: number, depth: number, center?: Vector3, outline: LobbyOutline = LOBBY_OUTLINES[0],
) {
  // The two edge treatments change only the housing. Keep the font's own corners
  // and holes on the cap, including the contextual second z in LizzardKevin.
  const rim = size * LOBBY_RIM;
  const roll = size * outline.roll;
  const geometry = new ExtrudeGeometry(inkShapes(key, size), {
    depth,
    curveSegments: size > 1 ? 5 : 3,
    bevelEnabled: true,
    bevelSegments: 3,
    bevelSize: rim,
    bevelThickness: roll,
  });
  // Recess the cap below the first bevel ring, leaving a continuous raised white lip.
  // Cut this final solid so the inlay and rim stay attached during both flights.
  const positions = geometry.getAttribute("position");
  for (let i = 0; i < positions.count; i++) {
    if (positions.getZ(i) > depth + roll * .99) positions.setZ(i, depth + roll * .57);
  }
  geometry.computeVertexNormals();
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
function sliceGlyphPiece(source: BufferGeometry, angle: number, offset: number) {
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
export function splitLobbyGlyphGeometry(source: BufferGeometry, key: InkGlyph, size: number) {
  const pieces: BufferGeometry[] = [source];
  for (const [index, angle, offset] of cuts[key]) {
    const piece = pieces[index];
    pieces.splice(index, 1, ...sliceGlyphPiece(piece, angle, offset * size / title.cap));
    if (piece !== source) piece.dispose();
  }
  return pieces.map((geometry) => {
    geometry.computeBoundingBox();
    const pivot = geometry.boundingBox!.getCenter(new Vector3());
    return { geometry, pivot };
  });
}
