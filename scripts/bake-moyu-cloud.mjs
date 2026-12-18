// Bake the same instant seen at rest in the catalogue for detail and mobile.
import { readFileSync, writeFileSync } from "node:fs";
import { Box3, DoubleSide, EdgesGeometry, Ray, Vector3 } from "three";
import { MeshBVH } from "three-mesh-bvh";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { encodeParticleBin, mulberry32 } from "./bake-particle-visual-cache.mjs";
import { createHarbour, seaFloor } from "../apps/web/src/exhibits/moyu/harbourWaves.ts";
import { deckSpanAt, oceanPitch } from "../apps/web/src/exhibits/moyu/moyuOcean.ts";
import { moyu } from "../apps/web/src/pages/works/moyuMotion.ts";
import { views } from "../apps/web/src/mobile/cloudSource.ts";

const root = new URL("../apps/web/public/", import.meta.url);
const count = 60000;

// Sample structural edges by length and the painted hull by surface area.
// Exclude the keel below the waterline, and favour the wheelhouse over
// large horizontal deck triangles at the small sizes used on phones.
function sample(mesh, edges, n, random, add, visible) {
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
    const weight = edges ? length * Math.min(1, length * 4) * (a.y > 1.5 ? 1.75 : 1)
      : (a.y < .8 ? 2.6 : 1) * (.12 * normal.length() + Math.abs(facing));
    if (!weight) continue;
    total += weight;
    parts.push({ a, b, c, normal: normal.normalize(), end: total });
  }
  if (edges) geo.dispose();
  let j = 0;
  const p = new Vector3(), q = new Vector3();
  const candidates = [];
  const samples = visible ? n * 5 : n;
  for (let i = 0; i < samples; i++) {
    const d = (i + .28 + .44 * random()) * total / samples;
    while (parts[j].end < d) j++;
    const { a, b, c, normal, end } = parts[j];
    if (edges) p.copy(b).lerp(a, (end - d) / (end - (parts[j - 1]?.end ?? 0)));
    else p.copy(a).lerp(q.copy(b).lerp(c, random()), Math.sqrt(random()));
    if (!visible || visible(p) || random() < .04) candidates.push([p.x, p.y, p.z, normal]);
  }
  // Stratify in source order so the smaller packed cloud retains the mast,
  // the window mullions and the bow as well as the large painted surfaces.
  for (let i = 0; i < n; i++) {
    add(...candidates[Math.floor((i+.5)*candidates.length/n)]);
  }
}

export async function bakeMoyu() {
  const bytes = readFileSync(new URL("exhibits/game_shenzhen_waters/vessel.glb", root));
  const { scene } = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), "");
  const [hull, lamps] = scene.children;
  const data = new Float32Array(count * 7), box = new Box3(), random = mulberry32(1234);
  const { level } = createHarbour();
  const { halfWidth: w, halfDepth: d } = moyu;
  const [yaw, pitch] = views.game_shenzhen_waters;
  const tree = new MeshBVH(hull.geometry, { indirect: true });
  const ray = new Ray(new Vector3(), new Vector3(
    -Math.sin(yaw)*Math.cos(pitch), Math.sin(pitch), Math.cos(yaw)*Math.cos(pitch),
  ));
  function visible(point) {
    ray.origin.copy(point);
    return !tree.raycastFirst(ray, DoubleSide, .012);
  }
  const p = new Vector3(), normal = new Vector3();
  let i = 0;
  function add(x, y, z, nx, ny, nz) {
    data.set([x, y, z, nx, ny, nz, random()], 7 * i++);
    box.expandByPoint(p.set(x, y, z));
  }
  function vessel(x, y, z, n) {
    add(x, y, z, n.x, n.y, n.z);
  }
  sample(hull, true, 22200, random, vessel, visible);
  sample(hull, false, moyu.lamps * 3 - i, random, vessel, visible);
  sample(lamps, true, moyu.sea * 3 - i, random, vessel);

  // Sample the native diagonal wave faces and the four sides of the
  // same rectangular cut shown in the gallery. Leave the hull footprint clear.
  function water(x, z) {
    const y = level(x, z);
    normal.set(y - level(x + .01, z), .01, y - level(x, z + .01)).normalize();
    add(x, y, z, normal.x, normal.y, normal.z);
  }
  while (i < moyu.cut * 3) {
    const x = (2 * random() - 1) * w;
    const z = (Math.floor(random() * 27) * 2 - 26) * oceanPitch;
    const length = 6 + Math.floor(random() * 30);
    for (let j = 0; j < length && i < moyu.cut * 3; j++) {
      const px = x + (j + random() * .4) * .041;
      if (px < w && Math.abs(z) > deckSpanAt(px) + .15 && visible(p.set(px, level(px, z), z))) {
        water(px, z + (random() - .5) * .042);
      }
    }
  }
  // The first four packed wall samples are the bottom corners.
  for (const x of [-w, w]) for (const z of [-d, d]) {
    for (let j = 0; j < 3; j++) add(x, seaFloor, z, 0, 0, Math.sign(z));
  }
  const edges = moyu.rod - moyu.cut - 4;
  for (let k = 0; k < edges * 3; k++) {
    const u = (k / (edges * 3)) * 4 * (d + w);
    const sign = u < 2 * (d + w) ? -1 : 1;
    const t = u % (2 * (d + w)), side = t < 2 * d;
    const x = side ? sign * w : t - 2 * d - w;
    const z = side ? t - d : sign * d;
    const band = Math.floor(k / 3) % 5;
    const height = band === 0 ? 0 : band <= 2 ? 1 : random();
    add(x, seaFloor + (level(x, z) - seaFloor) * height, z, side ? sign : 0, 0, side ? 0 : sign);
  }
  // Reserve near-bow glints for the catalogue's cast, catch and spray.
  while (i < count) water(4.56 + random() * (w - 4.56), (Math.floor(random() * 27) - 13) * oceanPitch * 2);
  return encodeParticleBin({ pointCount: count, data, bounds: { min: box.min.toArray(), max: box.max.toArray() } });
}

if (import.meta.main) writeFileSync(new URL("particles/game_shenzhen_waters.particles.bin", root), await bakeMoyu());
