import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2, Vector3 } from "three";
import { TextGeometry } from "three/addons/geometries/TextGeometry.js";
import type { Font } from "three/addons/loaders/FontLoader.js";

type GlyphCut = Readonly<{ slope: number; height: number }>;
type CutVertex = { position: Vector3; normal: Vector3 };
type CutTriangles = { positions: number[]; normals: number[] };

export const SPACE_GLYPH_CUTS: Readonly<Record<string, GlyphCut>> = {
  S: { slope: 0.26, height: 0.018 },
  P: { slope: 0.18, height: 0.086 },
  A: { slope: -0.22, height: 0.048 },
  C: { slope: -0.16, height: -0.006 },
  E: { slope: 0.14, height: -0.180 },
};

export function createCenteredLobbyTextGeometry(text: string, font: Font, size: number, depth: number) {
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

function cutPointKey(point: Vector3) {
  return [point.x, point.y, point.z].map((coordinate) => Math.round(coordinate * 1e6)).join(",");
}

function traceCutContours(segments: readonly [Vector3, Vector3][]): Vector3[][] {
  const points = new Map<string, Vector3>();
  const neighbors = new Map<string, Set<string>>();
  function addEdge(from: Vector3, to: Vector3) {
    const key = cutPointKey(from);
    const neighbor = cutPointKey(to);
    if (key === neighbor) return;
    points.set(key, from);
    const links = neighbors.get(key) ?? new Set<string>();
    links.add(neighbor);
    neighbors.set(key, links);
  }
  for (const [from, to] of segments) {
    addEdge(from, to);
    addEdge(to, from);
  }

  const contours: Vector3[][] = [];
  while (neighbors.size > 0) {
    const start = neighbors.keys().next().value!;
    const contour: Vector3[] = [];
    let current = start;
    do {
      contour.push(points.get(current)!);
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

/** Slice the original bevel and shell, then seal both pieces along their shared cross-section. */
export function splitLobbyGlyphGeometry(source: TextGeometry, cut: GlyphCut) {
  const position = source.getAttribute("position");
  const normal = source.getAttribute("normal");
  const cutNormal = new Vector3(-cut.slope, 1, 0).normalize();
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
      const distances = triangle.map(({ position }) => position.y - cut.slope * position.x - cut.height);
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
    geometry.computeBoundingBox();
    const pivot = geometry.boundingBox!.getCenter(new Vector3());
    return { geometry, pivot };
  });
}
