import { BufferGeometry, Color, Float32BufferAttribute, Quaternion, SphereGeometry, Vector3 } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Model in millimetres. Bake the small left-hand key and clay mottling into
// the surface so the miniature needs neither a light nor a shadow pass.
const key = new Vector3(-0.58, 0.83, 0.48).normalize();
const { sin, cos, PI } = Math;
function glaze(shape: BufferGeometry, pigment: string, tint?: (x: number, y: number, z: number) => number) {
  shape.deleteAttribute("uv");
  shape.computeVertexNormals();
  const { position, normal } = shape.attributes;
  const base = new Color(pigment);
  const colors = [];
  const n = new Vector3();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const light = n.fromBufferAttribute(normal, i).dot(key);
    const fleck = sin(x * 4 + z) * cos(y * 3 - x);
    const gain = (.49 + .39 * light + .075 * fleck) * (tint?.(x, y, z) ?? 1);
    colors.push(base.r * gain, base.g * gain, base.b * gain);
  }
  shape.setAttribute("color", new Float32BufferAttribute(colors, 3));
  return shape;
}

function join(parts: BufferGeometry[]) {
  const shape = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return shape;
}

// Concentric loops run from the recessed inside, across the rolled lip,
// then around the trunk to meet along its back.
function hollow() {
  const points = [], indices = [];
  const segments = 64;
  const rings = 18;
  for (let row = 0; row <= rings; row++) {
    for (let i = 0; i < segments; i++) {
      const a = i * 2 * PI / segments;
      const t = Math.max(0, (row - 4) / (rings - 4));
      const reach = 1 / Math.max(Math.abs(cos(a)), Math.abs(sin(a)));
      const rim = [.03, .91, .94, 1, 1.12][row] ?? 1.12;
      const angle = (.66 * rim * (1 - t) + t * PI * reach) * cos(a);
      const y = 64 + (37 * rim * (1 - t) + t * 64 * reach) * sin(a);
      const flute = sin(11 * angle + .018 * y) + .48 * sin(19 * angle - y * .03);
      const r = 48 + 6 * Math.exp(-y / 16) + .0016 * (y - 55) ** 2 + 1.7 * flute;
      const x = r * sin(angle) + .045 * (y - 64);
      const z = row < 2 ? 12 : r * cos(angle) + (row === 2 ? -6 : row === 3 ? 2 : 0);
      points.push(x, y, z);
      if (row) {
        const u = row * segments + i, v = row * segments + (i + 1) % segments;
        indices.push(u - segments, u, v, v, v - segments, u - segments);
      }
    }
  }
  for (let i = 1; i < segments - 1; i++) indices.push(0, i, i + 1);
  const shape = new BufferGeometry();
  shape.setAttribute("position", new Float32BufferAttribute(points, 3));
  shape.setIndex(indices);
  return glaze(shape, "#94664C", (x, y, z) => {
    const inside = (x / 31) ** 2 + ((y - 64) / 38) ** 2;
    if (inside < 1.1 && z > 0) return z < 34 ? .03 : .2;
    return Math.min(1, .54 + y / 30, 1.72 - y / 90);
  });
}

function root(x: number, z: number, length: number, width: number) {
  const shape = new SphereGeometry(1, 14, 12);
  const p = shape.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const h = (p.getY(i) + 1) / 2;
    const reach = 1 - .5 * Math.sqrt(h);
    const radius = width * (1.65 - h);
    p.setXYZ(i, x * reach + radius * p.getX(i), Math.max(0, h * length - 4), z * reach + radius * p.getZ(i));
  }
  return glaze(shape, "#99674a", (_, y) => Math.min(1, .36 + y * .05));
}

function crown(x: number, y: number, z: number, w: number, h: number, depth: number, roll: number,
  green: string, accent: string, leaves: number[][]) {
  const shape = new SphereGeometry(1, 32, 20);
  const p = shape.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i), v = p.getY(i), f = p.getZ(i);
    const lobes = 1 + .047 * sin(8 * u + v) * cos(6 * f + 2 * v) + .026 * cos(11 * v + 5 * f - u);
    p.setXYZ(i, w * u * lobes, h * (v + .035 * sin(9 * u + 5 * f)) * lobes, depth * f * lobes);
  }
  glaze(shape.rotateZ(roll).translate(x, y, z), green, (_, py, pz) =>
    Math.min(1.16, .85 + .45 * (py - y) / h + .18 * (pz - z) / depth));
  // Press small pairs of slip leaves onto selected vertices of each lobe.
  const pieces: BufferGeometry[] = [shape];
  for (const [column, row, tilt] of leaves) {
    const index = row * 33 + column;
    const centre = new Vector3().fromBufferAttribute(p, index);
    const normal = new Vector3().fromBufferAttribute(shape.attributes.normal, index);
    const align = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), normal);
    for (const side of [-1, 1]) {
      const leaf = new SphereGeometry(1, 8, 6).scale(4, side === 1 ? 10 : 8, 2.8)
        .rotateZ(-side * .68).translate(6 * side, 5, -.8).rotateZ(tilt)
        .applyQuaternion(align).translate(centre.x, centre.y, centre.z);
      pieces.push(glaze(leaf, accent));
    }
  }
  return join(pieces);
}

export function banyanClay() {
  const trunk = join([
    hollow(),
    root(85, -4, 89, 15), root(-87, 5, 95, 16),
    root(57, 52, 39, 14), root(-38, 67, 28, 14), root(12, 72, 24, 11),
    root(-91, 9, 134, 6), root(84, 3, 130, 5),
    ...[[-91, 40, 40], [-100, 22, 23], [99, 26, 36]].map(([x, z, length]) =>
      glaze(new SphereGeometry(1, 8, 8).scale(3, length, 3).translate(x, 108, z), "#895c3d")),
    glaze(new SphereGeometry(1, 24, 12).scale(57, 32, 56).translate(3, 132, 0), "#65422e"),
    ...[-1, 1].map(side => glaze(new SphereGeometry(1, 16, 12).scale(21, 59, 23)
      .rotateZ(-side * .86).translate(side * 43, 113, -5), "#87593d")),
  ]);
  const foliage = join([
    crown(-66, 13, 0, 69, 49, 67, .23, "#387754", "#75aa69", [[5, 9, .52]]),
    crown(65, 25, 1, 77, 55, 70, -.31, "#24533B", "#609356", [[9, 9, -.45], [12, 7, -.92]]),
    crown(-12, 65, 5, 78, 59, 79, .14, "#75AA69", "#a3c775", [[6, 8, .42], [8, 5, -.24], [11, 9, -.83]]),
  ]);
  const eyes = join([-1, 1].map(side => {
    const shape = new SphereGeometry(1, 16, 12);
    const p = shape.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      p.setXYZ(i, side * 12 + 6 * x, 9 * p.getY(i) * (1 - .37 * Math.abs(x)), 3 * p.getZ(i));
    }
    return shape;
  }));
  return { trunk, foliage, eyes };
}
