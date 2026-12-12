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
  mix,
  uv,
  normalWorld,
  positionWorld,
  smoothstep,
  texture,
  vec2,
  vec3,
} from "three/tsl";

import { mulberry32 } from "../../particles/seededRandom.ts";

// Several scales of the same continuous grain. No additional texture requests
// are needed for the plaster and limestone.
function materialSample() {
  const n = 256,
    data = new Uint8Array(n * n * 4);
  const rng = mulberry32(75184);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const off = (y * n + x) * 4;
      data[off] = Math.floor(255 * rng());
      data[off + 1] = Math.floor(255 * rng());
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
export const PLINTH_GRAY = "#94989d";

export type Surface = "floor" | "wall" | "ceiling" | "stair" | "plinth";

export function galleryFinish(base: string, kind: Surface, map?: Texture, contact?: Texture) {
  const finish = new MeshStandardNodeMaterial({
    color: base,
    roughness: kind === "floor" ? 0.56 : 0.87,
    metalness: 0,
  });
  const p = positionWorld;
  const albedo = vec3(...new Color(base).toArray());
  const up = normalWorld.y.max(0);
  let surface: Node<"vec3"> = albedo;
  if (kind === "plinth") {
    const band = attribute<"vec2">("plinthProfile", "vec2");
    const cap = smoothstep(0.027, 0.032, band.x).oneMinus();
    const reveal = smoothstep(0.027, 0.032, band.x).mul(smoothstep(0.041, 0.046, band.x).oneMinus());
    const foot = smoothstep(0.034, 0.043, band.y);
    surface = mix(albedo, vec3(0.52, 0.545, 0.57), cap)
      .mul(foot.mul(0.58).add(0.42))
      .mul(reveal.mul(-0.68).add(1));
    if (contact) surface = surface.mul(texture(contact, uv()).r);
  } else if (kind === "floor") {
    const grout = abs(fract(p.xz.add(0.6).div(1.2)).sub(0.5));
    const slab = smoothstep(0, 0.006, min(grout.x, grout.y));
    const aggregate = texture(grain, p.xz.mul(0.42)).r.sub(0.5);
    const fleck = texture(grain, p.xz.mul(1.86)).b.sub(0.5);
    surface = albedo.mul(slab.mul(0.21).add(0.79)).mul(aggregate.mul(0.093).add(fleck.mul(0.19)).add(1));
  } else if (kind === "wall") {
    const plane = vec2(abs(normalWorld.x).greaterThan(0.5).select(p.z, p.x), p.y);
    const stucco = texture(grain, plane.mul(0.73)).r.sub(0.5);
    surface = albedo.mul(stucco.mul(0.066).add(1));
  }
  if (kind === "stair") surface = albedo.mul(up.mul(0.18).add(0.82));
  if (map) {
    const uv = attribute<"vec2">("daylightUV", "vec2");
    const irradiance = texture(map, vec2(uv.x, uv.y.oneMinus()));
    // R and G store short and long range visibility. B is the solid angle
    // subtended by the glazed roofs, encoded as sqrt.
    const near = irradiance.r.mul(0.88).add(0.12);
    const bounce = irradiance.g.mul(0.79).add(0.3);
    const sky = irradiance.b.mul(0.98);
    const daylight = vec3(1.015, 1.008, 0.987);
    const indirect = vec3(0.968, 0.986, 1.032);
    surface = surface.mul(near).mul(indirect.mul(bounce).add(daylight.mul(sky)));
  }
  finish.colorNode = surface;
  return finish;
}
