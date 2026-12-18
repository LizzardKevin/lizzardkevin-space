// Bake the same instant seen at rest in the catalogue for detail and mobile.
import { readFileSync, writeFileSync } from "node:fs";
import { Box3, EdgesGeometry, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { encodeParticleBin, mulberry32 } from "./bake-particle-visual-cache.mjs";
import { fishingPose, moyu, swell } from "../apps/web/src/pages/works/moyuMotion.ts";

const root = new URL("../apps/web/public/", import.meta.url);
const count = 60000;

// Sample structural edges by length and the painted hull by surface area.
// Exclude the keel below the waterline, and favour the wheelhouse over
// large horizontal deck triangles at the small sizes used on phones.
function sample(mesh, edges, n, random, add) {
  const geo = edges ? new EdgesGeometry(mesh.geometry, 27) : mesh.geometry;
  const vertex = i => new Vector3().fromBufferAttribute(geo.attributes.position, geo.index?.getX(i) ?? i);
  const parts = [];
  let total = 0;
  for (let i = 0; i < (geo.index?.count ?? geo.attributes.position.count); i += edges ? 2 : 3) {
    const a = vertex(i), b = vertex(i + 1), c = edges ? null : vertex(i + 2);
    const normal = edges ? new Vector3(.4, .82, .4) : b.clone().sub(a).cross(c.clone().sub(a));
    if (Math.min(a.y, b.y, c?.y ?? a.y) < -.18) continue;
    const length = a.distanceTo(b);
    const facing = normal.x * .35 + normal.y * .27 + normal.z * .9;
    const weight = edges ? length * Math.min(1, length * 4) * (Math.max(a.y, b.y) < .64 ? 2.35 : 1)
      : (a.y < .61 ? 3.7 : 1) * (.15 * normal.length() + Math.max(0, facing));
    if (!weight) continue;
    total += weight;
    parts.push({ a, b, c, normal: normal.normalize(), end: total });
  }
  if (edges) geo.dispose();
  let j = 0;
  const p = new Vector3(), q = new Vector3();
  for (let i = 0; i < n; i++) {
    const d = (i + .28 + .44 * random()) * total / n;
    while (parts[j].end < d) j++;
    const { a, b, c, normal, end } = parts[j];
    if (edges) p.copy(b).lerp(a, (end - d) / (end - (parts[j - 1]?.end ?? 0)));
    else p.copy(a).lerp(q.copy(b).lerp(c, random()), Math.sqrt(random()));
    add(p.x + .67, p.y, p.z, normal);
  }
}

export async function bakeMoyu() {
  const bytes = readFileSync(new URL("exhibits/game_shenzhen_waters/vessel.glb", root));
  const { scene } = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), "");
  const [hull, lamps] = scene.children;
  const data = new Float32Array(count * 7), box = new Box3(), random = mulberry32(1234);
  const pose = fishingPose(0);
  const c = Math.cos(pose.tilt), s = Math.sin(pose.tilt);
  const p = new Vector3(), normal = new Vector3();
  let i = 0;
  function add(x, y, z, nx, ny, nz) {
    data.set([x, y, z, nx, ny, nz, random()], 7 * i++);
    box.expandByPoint(p.set(x, y, z));
  }
  function vessel(x, y, z, n) {
    add(x*c - y*s, x*s + y*c + pose.y, z, n.x*c - n.y*s, n.x*s + n.y*c, n.z);
  }
  sample(hull, true, 20220, random, vessel);
  sample(hull, false, moyu.lamps * 3 - i, random, vessel);
  sample(lamps, true, moyu.sea * 3 - i, random, vessel);

  function water(x, z) {
    const y = swell(x, z, 0);
    normal.set(y - swell(x + .01, z, 0), .01, y - swell(x, z + .01, 0)).normalize();
    add(x, y, z, normal.x, normal.y, normal.z);
  }
  // Keep the first two packed points on opposite sides of the patch.
  for (const x of [moyu.left, moyu.right]) for (const z of [-.04, 0, .04]) water(x, z);
  // Short broken glints leave room between waves; longer strokes run
  // around the foreground to describe the boundary of the sea.
  while (i < moyu.rod * 3) {
    const x = moyu.left + random() * (moyu.right - moyu.left);
    const z = random() * 8.1 - 3.15;
    if ((x / 3.63) ** 4 + (z / 1.36) ** 4 < 1) continue;
    const n = 4 + Math.floor(random() ** 1.7 * 63);
    const slope = -.24 + .31 * Math.sin(z * 3 + x);
    for (let j = 0; j < n && i < moyu.rod * 3; j++) {
      const t = (j - n / 2 + random() * .55) * .023;
      const px = x + t, pz = z + t * slope + (random() - .5) * .12;
      if (px > moyu.left && px < moyu.right && pz > -3.15 && pz < 4.95) water(px, pz);
    }
  }
  const point = new Float32Array(3);
  while (i < count) {
    pose.rig((i + .5) / 3, point);
    add(...point, 0, 0, 1);
  }
  return encodeParticleBin({ pointCount: count, data, bounds: { min: box.min.toArray(), max: box.max.toArray() } });
}

if (import.meta.main) writeFileSync(new URL("particles/game_shenzhen_waters.particles.bin", root), await bakeMoyu());
