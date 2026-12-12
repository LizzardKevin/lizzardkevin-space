import {
  Color,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  type Texture,
} from "three";
import { MeshStandardNodeMaterial, type Node } from "three/webgpu";
import {
  abs,
  attribute,
  fract,
  min,
  normalWorld,
  positionWorld,
  smoothstep,
  texture,
  vec2,
  vec3,
} from "three/tsl";

import { mulberry32 } from "../../particles/seededRandom.ts";

// Several scales of the same continuous grain. No additional texture requests
// are needed for the plaster, limestone, handrail or oak display cases.
function materialSample() {
  const n = 256,
    data = new Uint8Array(n * n * 4);
  const rng = mulberry32(75184);
  const fibres = Array.from({ length: n }, () => rng());
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const off = (y * n + x) * 4;
      const wave = Math.sin((y * Math.PI) / 128) * 1.47 + Math.cos((y * Math.PI) / 64) * 0.65;
      const band = Math.sin(((x + wave + Math.sin((x * Math.PI) / 32) * 1.25) * Math.PI) / 6.4);
      const f = fibres[(x + Math.round(wave) + n) % n];
      data[off] = Math.floor(255 * rng());
      data[off + 1] = Math.max(0, Math.min(255, 92 + band * 28 + f * 68 + 36 * (rng() - 0.5)));
      data[off + 2] = Math.floor(255 * rng());
      data[off + 3] = 255;
    }
  const map = new DataTexture(data, n, n);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}
const grain = materialSample();
export function ashFinish(base: string) {
  const finish = new MeshStandardNodeMaterial({ roughness: 0.69, metalness: 0 });
  const p = positionWorld;
  const cut = vec2(p.x.mul(0.64).add(p.z), p.y.mul(0.53));
  const fibre = texture(grain, cut).g.sub(0.5);
  const pore = texture(grain, cut.mul(2.6)).r.sub(0.5);
  finish.colorNode = vec3(...new Color(base).toArray()).mul(fibre.mul(0.45).add(pore.mul(0.11)).add(1));
  return finish;
}

export type Surface = "floor" | "wall" | "ceiling" | "stair" | "plinth";

export function galleryFinish(base: string, kind: Surface, map?: Texture) {
  const finish = new MeshStandardNodeMaterial({
    color: base,
    roughness: kind === "floor" ? 0.71 : 0.87,
    metalness: 0,
  });
  const p = positionWorld;
  const albedo = vec3(...new Color(base).toArray());
  const up = normalWorld.y.max(0);
  let surface: Node<"vec3"> = albedo;
  if (kind === "floor") {
    const grout = abs(fract(p.xz.add(0.6).div(1.2)).sub(0.5));
    const slab = smoothstep(0, 0.004, min(grout.x, grout.y));
    const aggregate = texture(grain, p.xz.mul(0.42)).r.sub(0.5);
    const fleck = texture(grain, p.xz.mul(1.86)).b.sub(0.5);
    surface = albedo.mul(slab.mul(0.17).add(0.83)).mul(aggregate.mul(0.093).add(fleck.mul(0.19)).add(1));
  } else if (kind === "wall") {
    const plane = vec2(abs(normalWorld.x).greaterThan(0.5).select(p.z, p.x), p.y);
    const stucco = texture(grain, plane.mul(0.73)).r.sub(0.5);
    surface = albedo.mul(stucco.mul(0.046).add(1));
  }
  if (kind === "stair") surface = albedo.mul(up.mul(0.18).add(0.82));
  if (map) {
    const uv = attribute<"vec2">("daylightUV", "vec2");
    const irradiance = texture(map, vec2(uv.x, uv.y.oneMinus()));
    // R and G store short and long range visibility. B is the solid angle
    // subtended by the glazed roofs and recessed lights, encoded as sqrt.
    const near = irradiance.r.mul(0.75).add(0.25);
    const bounce = irradiance.g.mul(0.67).add(0.425);
    const sky = irradiance.b.mul(0.72);
    const cool = vec3(0.99, 1, 1.03);
    const warm = vec3(1.015, 0.995, 0.95);
    surface = surface.mul(near).mul(warm.mul(bounce).add(cool.mul(sky)));
  }
  finish.colorNode = surface;
  return finish;
}
