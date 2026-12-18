import {
  Color,
  DataTexture,
  RedFormat,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  type Texture,
} from "three";
import { MeshStandardNodeMaterial, type Node } from "three/webgpu";
import {
  abs,
  attribute,
  mix,
  uv,
  normalWorld,
  positionWorld,
  smoothstep,
  texture,
  vec2,
  vec3,
} from "three/tsl";

import { SPACE_VISUAL_TOKENS } from "../../space/spaceVisualTokens.ts";
import { roomReflection } from "./galleryReflections.ts";
import { mulberry32 } from "../../particles/seededRandom.ts";

// Shared, non-directional grain for plaster and honed mineral floors.
function materialSample() {
  const n = 256;
  const rng = mulberry32(75184);
  const data = Uint8Array.from({ length: n * n }, () => Math.floor(255 * rng()));
  const map = new DataTexture(data, n, n, RedFormat);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}
const grain = materialSample();
export const PLINTH_GRAY = "#94989d";

export type Surface = "floor" | "wall" | "archive" | "ceiling" | "stair" | "plinth" | "panel";

export function galleryFinish(
  base: string, kind: Surface, map?: Texture, contact?: Texture, reflections?: Texture, inlay?: Node<"vec4">,
) {
  const finish = new MeshStandardNodeMaterial({
    color: base,
    roughness: kind === "floor" || kind === "archive" || kind === "stair" ? .94 : kind === "plinth" ? .52 : .86,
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
    if (inlay) surface = mix(surface, inlay.rgb, inlay.a.mul(up));
    if (contact) surface = surface.mul(texture(contact, uv()).r);
  } else if (kind === "wall" || kind === "archive") {
    const plane = vec2(abs(normalWorld.x).greaterThan(0.5).select(p.z, p.x), p.y);
    const stucco = texture(grain, plane.mul(0.73)).r.sub(0.5);
    surface = albedo.mul(stucco.mul(0.066).mul(abs(normalWorld.y).oneMinus()).add(1));
    if (kind === "archive") {
      // The horizontal landing is exported in the same mesh as its walls.
      const floor = vec3(...new Color(SPACE_VISUAL_TOKENS.colors.floor).toArray());
      surface = mix(surface, floor, smoothstep(0.92, 0.99, up));
    }
  }
  if (kind === "stair") surface = albedo.mul(up.mul(0.18).add(0.82));
  if (kind === "floor" || kind === "archive" || kind === "stair") {
    // World-space sampling keeps the finish continuous across slab boundaries.
    const frost = texture(grain, p.xz.mul(1.6)).r.sub(.5);
    surface = surface.mul(frost.mul(.085).mul(up).add(1));
  }
  if (map) {
    const uv = attribute<"vec2">("daylightUV", "vec2");
    const stairwell = smoothstep(4.6, 5.4, abs(p.x.add(.55))).oneMinus()
      .mul(smoothstep(-12, -10, p.z)).mul(smoothstep(20, 21, p.y));
    // Filter the precomputed wall lighting more broadly under the central
    // skylight. Surface grain and the live window shadows stay sharp.
    const sample = texture(map, vec2(uv.x, uv.y.oneMinus()));
    const irradiance = kind === "wall" ? sample.bias(stairwell.mul(3.25)) as Node<"vec4"> : sample;
    // R is local visibility, G combines room-scale occlusion with two diffuse
    // returns. B holds the square root of area and spot illumination.
    // Retain contact at skirtings without doubling the full profile's screen-space shadow.
    const relief = kind === "wall" || kind === "floor" || kind === "stair" ? stairwell.mul(.26) : 0;
    const near = irradiance.r.mul(0.84).add(0.16).add(irradiance.r.oneMinus().mul(relief));
    const bounce = irradiance.g.mul(.88).add(.15);
    const sky = irradiance.b.mul(0.98);
    const daylight = vec3(1.19, 1.09, .94);
    const indirect = vec3(.90, .955, 1.055);
    let lighting = indirect.mul(bounce).add(daylight.mul(sky)).mul(near);
    if (kind === "wall") {
      // The two stair returns have separate atlas islands. Match the diffuse
      // return on both sides of their joint, retaining the real shadow pass.
      const joint = abs(p.z.add(9.28393)).max(abs(abs(p.x.add(.55005)).sub(1)));
      const blend = smoothstep(.01, .48, joint).oneMinus().mul(abs(normalWorld.x))
        .mul(smoothstep(28.8, 28.97, p.y)).mul(smoothstep(31.9, 32.47, p.y).oneMinus());
      lighting = mix(lighting, vec3(.672, .687, .724), blend.mul(smoothstep(28.97, 29.18, p.y).mul(.34).add(.66)));
    }
    surface = surface.mul(lighting);
  }
  if (kind === "panel") {
    finish.metalness = .14;
    finish.roughness = .45;
  }
  if (reflections && (kind === "plinth" || kind === "panel")) {
    const { satin, grazing } = roomReflection(reflections);
    const polish = kind === "panel" ? grazing.mul(.082).add(.009) : grazing.mul(.05).add(.016);
    finish.emissiveNode = vec3(.9, .965, 1.03).mul(satin).mul(polish);
  }
  finish.colorNode = surface;
  return finish;
}
