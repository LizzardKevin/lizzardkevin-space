import {
  BufferAttribute, BufferGeometry, DynamicDrawUsage, Euler, Quaternion, Vector3,
} from "three";
import { CORRIDOR_DEPTH_COMPRESSION, CORRIDOR_LOCK, easePassage, planCorridorFlight, sampleCorridorFlight } from "./galleryPassageMotion.ts";
import { corridorGlyphs } from "./corridorGlyphs.ts";

// Frustum coordinates are measured in half-heights. The four seams converge on the
// doorway, so the cut pattern follows the architecture at every viewport aspect.
const surfaces = [
  new Vector3(0, 0, 1),
  new Vector3(-1 / .28, 0, 0), new Vector3(1 / .29, 0, 0),
  new Vector3(0, 1 / .32, 0), new Vector3(0, -1 / .15, 0),
];

type Polygon = Vector3[];
// Focus uses the lower part of the mask. The brighter values mark illuminated bevels.
export const FOCUS_RANGE = .12;

function clip(poly: Polygon, axis: Vector3, offset: number) {
  const result: Polygon = [];
  let from = poly[poly.length - 1];
  for (const to of poly) {
    const d0 = axis.dot(from) - offset;
    const d1 = axis.dot(to) - offset;
    if (d0 * d1 < 0) result.push(from.clone().lerp(to, d0 / (d0 - d1)));
    if (d1 >= 0) result.push(to);
    from = to;
  }
  return result;
}

export function corridorCuts(aspect: number) {
  const pieces: { front: Polygon; normal: Vector3 }[] = [];
  let seed = 23541;
  const random = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296;

  // Split in the plane of each wall, not in screen pixels. A cut of the same
  // physical length occupies progressively less of the view towards the door.
  function split(front: Polygon, normal: Vector3) {
    const area = new Vector3();
    const axis = new Vector3();
    const delta = new Vector3();
    for (const [i, point] of front.entries()) {
      area.add(delta.crossVectors(point, front[(i + 1) % front.length]));
      for (let j = 0; j < i; j++) {
        delta.subVectors(point, front[j]);
        if (delta.lengthSq() > axis.lengthSq()) axis.copy(delta);
      }
    }
    const surfaceArea = area.length() * .5;
    if (surfaceArea < 1e-8) return;
    if (surfaceArea <= .034 * (.68 + random() * .58)) {
      pieces.push({ front, normal });
      return;
    }
    axis.normalize().applyAxisAngle(normal, (random() - .5) * 1.36);
    const projections = front.map(p => axis.dot(p));
    const min = Math.min(...projections);
    const offset = min + (.32 + random() * .36) * (Math.max(...projections) - min);
    split(clip(front, axis, offset), normal);
    split(clip(front, axis.negate(), -offset), normal);
  }

  for (const surface of surfaces) {
    let polygon = [new Vector3(-aspect, -1, 1), new Vector3(aspect, -1, 1),
      new Vector3(aspect, 1, 1), new Vector3(-aspect, 1, 1)];
    for (const other of surfaces) {
      if (surface === other || !polygon.length) continue;
      polygon = clip(polygon, surface.clone().sub(other), 0);
    }
    // Intersect the rays with a compressed corridor. Shared seams keep the same projection.
    const plane = surface.clone().multiplyScalar(CORRIDOR_DEPTH_COMPRESSION);
    plane.z += 1 - CORRIDOR_DEPTH_COMPRESSION;
    const front = polygon.map(ray => ray.multiplyScalar(1 / plane.dot(ray)));
    if (front.length) split(front, plane.normalize());
  }
  return pieces;
}

/** One indexed draw for the entire temporary shell. The actual hall and its colliders stay untouched. */
export function buildCorridorShell(aspect: number) {
  const geometry = new BufferGeometry();
  // A single far triangle carries the paper field through the same optical pass.
  const mapping: number[] = [0, 10, 10, 0, -10, 10, 20, 10, 10];
  const reveal: number[] = [0, 0, 0];
  const glyphs = corridorGlyphs(aspect);
  const indices: number[] = [0, 1, 2];
  const panels = corridorCuts(aspect).map(({ front, normal }, index) => {
    const center = front.reduce((sum, v) => sum.add(v), new Vector3()).divideScalar(front.length);
    const plan = planCorridorFlight(center.x / center.z, center.y / center.z, center.z, index, aspect);
    const thickness = center.z * (.021 + .017 * Math.abs(plan.bend));
    const inset = front.map(p => p.clone().lerp(center, .016).addScaledVector(normal, -thickness * .08));
    // The scan belongs to the moving face. Its leading edge follows the panel, even on a turn.
    const scan = (p: Vector3) => p.y + p.x * .22 + p.z * .28;
    const min = Math.min(...inset.map(scan));
    const span = Math.max(...inset.map(scan)) - min;
    const seat = (p: Vector3) => plan.end - .024 - .128 * Math.min(1, Math.max(0, (scan(p) - min) / span));
    // Offset the rhythm on the left wall and floor to avoid stacking foreground runs.
    const phase = normal.x < 0 || normal.y < 0 ? 2 : 1;
    const floatGlyphs = index % 5 === phase ? glyphs.sample(inset, center, normal, seat, index) : undefined;
    const back = front.map(p => p.clone().addScaledVector(normal, thickness));
    type Finish = "image" | "bevel" | "stone" | "border";
    const faces: { first: number; points: Vector3[]; normal: Vector3; kind: Finish }[] = [];

    function face(vertices: Vector3[], axis: Vector3, kind: Finish) {
      const first = mapping.length / 3;
      faces.push({ first, points: vertices.map(v => v.clone().sub(center)), normal: axis, kind });
      for (const p of vertices) {
        // Homogeneous texture coordinates undo the original perspective after interpolation.
        mapping.push((p.x / aspect + p.z) * .5, (p.z - p.y) * .5, p.z);
        reveal.push(floatGlyphs ? seat(p) : 0);
      }
      for (let i = 2; i < vertices.length; i++) indices.push(first, first + i - 1, first + i);
    }
    face(inset, normal.clone().negate(), "image");
    face(back, normal, "stone");
    front.forEach((p, i) => {
      const j = (i + 1) % front.length;
      const edge = front[j].clone().sub(p).cross(normal).normalize();
      // A turn can expose the initial crop. Its perimeter has no physical cut to catch the light.
      const border = Math.abs(p.x / p.z + front[j].x / front[j].z) >= 2 * aspect - 1e-6
        || Math.abs(p.y / p.z + front[j].y / front[j].z) >= 2 - 1e-6;
      face([inset[i], inset[j], front[j], p], edge.clone().sub(normal).normalize(), border ? "border" : "bevel");
      face([p, front[j], back[j], back[i]], edge, border ? "border" : "stone");
    });
    return { faces, center, plan, floatGlyphs };
  });
  const motion = glyphs.seal();
  const positions = new BufferAttribute(new Float32Array(mapping.length), 3).setUsage(DynamicDrawUsage);
  const finish = new BufferAttribute(new Float32Array(mapping.length / 3 * 4), 4).setUsage(DynamicDrawUsage);
  positions.set([-10, -10, 10, -10, 30, 10, 30, -10, 10]);
  geometry.setAttribute("position", positions);
  geometry.setAttribute("sourceCoord", new BufferAttribute(new Float32Array(mapping), 3));
  geometry.setAttribute("reveal", new BufferAttribute(new Float32Array(reveal), 1));
  geometry.setAttribute("finish", finish);
  geometry.setIndex(indices);

  const rotation = new Quaternion();
  const euler = new Euler();
  const light = new Vector3(-.45, .68, -.58).normalize();
  const reflection = new Vector3(.34, .52, -.78).normalize();
  const point = new Vector3();
  const origin = new Vector3();

  function update(time: number, backing = 0) {
    for (let i = 0; i < 3; i++) finish.setXYZW(i, 1, 0, (1 - backing) * FOCUS_RANGE, backing);
    for (const { faces, center, plan, floatGlyphs } of panels) {
      const p = sampleCorridorFlight(plan, time);
      const joint = 1 - easePassage(plan.end - .032, Math.min(plan.end + .058, CORRIDOR_LOCK), time);
      const joining = easePassage(plan.end - .17, plan.end - .025, time) * joint;
      rotation.setFromEuler(euler.set(p.pitch, p.yaw, p.roll));
      origin.set((center.x + p.x * center.z) * p.depth, (center.y + p.y * center.z) * p.depth, center.z * p.depth);
      floatGlyphs?.(time, origin, rotation, p.visibility);
      for (const { first, points, normal, kind } of faces) {
        const n = point.copy(normal).applyQuaternion(rotation);
        const lighting = n.dot(light);
        let shade = 1, solid = 0, glint = 0;
        if (kind === "stone") {
          shade = .54 + .27 * lighting;
          solid = 1;
        } else if (kind !== "border") {
          const highlight = Math.max(0, n.dot(reflection)) ** 16;
          if (kind === "image") {
            shade += ((lighting - .42) * .44 + highlight * .56) * p.turn;
          } else {
            shade += (lighting * .42 - .15) * joint;
            solid = joint;
            glint = Math.min(1, joining * (.72 + .38 * lighting) + highlight * joint);
          }
        }
        for (let i = 0; i < points.length; i++) {
          point.copy(points[i]).applyQuaternion(rotation).add(origin);
          positions.setXYZ(first + i, point.x / aspect, point.y, point.z);
          finish.setXYZW(first + i, shade, solid, p.focus * FOCUS_RANGE + glint * (1 - FOCUS_RANGE), p.visibility);
        }
      }
    }
    positions.needsUpdate = true;
    motion.needsUpdate = true;
    finish.needsUpdate = true;
  }

  return { geometry, glyphs: glyphs.geometry, update };
}
