import { DoubleSide, type Texture, type MeshStandardMaterial } from "three";
import { MeshStandardNodeMaterial, type Node } from "three/webgpu";
import { abs, cameraPosition, equirectUV, float, mix, normalWorld, positionWorld, reflect, step, texture, vec2, vec3 } from "three/tsl";

// Project the reflected ray onto the walls of the room it is in. The probe
// stores luminance, a wider satin lobe and the luminous panels separately.
export function roomReflection(map: Texture) {
  const p = positionWorld;
  const eye = cameraPosition.sub(p).normalize();
  const dir = reflect(eye.negate(), normalWorld);
  const grazing = abs(normalWorld.dot(eye)).clamp(0, 1).oneMinus().pow(3);
  const passage = p.z.lessThan(-18).and(p.x.greaterThan(-4));
  const east = p.x.greaterThan(-4.8);
  const archive = p.z.greaterThan(4.72).and(p.y.greaterThan(32));
  const centre = passage.select(vec3(-.5,37.5,-34), east.select(vec3(-.35,30.6,-5.7),
    archive.select(vec3(-19.76,34.3,11.5), vec3(-19.76,24.5,-5.66))));
  const upper = passage.select(vec3(2.45,41,-21.78), east.select(vec3(3.95,38,21.45),
    archive.select(vec3(-10.95,36.6,18.5), vec3(-5.05,37.5,4.73))));
  const lower = passage.select(vec3(-3.55,35.98,-52.25), east.select(vec3(-4.8,21,-18),
    archive.select(vec3(-28.55,32.7,4.73), vec3(-34.48,21.98,-16.05))));
  const q = p.clamp(lower.add(.01), upper.sub(.01));
  const edge = lower.add(upper.sub(lower).mul(vec3(step(0, dir.x), step(0, dir.y), step(0, dir.z))));
  const dist = abs(edge.sub(q)).div(abs(dir).max(.0001));
  const hit = q.add(dir.mul(dist.x.min(dist.y).min(dist.z)));
  const uv = equirectUV(hit.sub(centre).normalize()) as Node<"vec2">;
  const row = passage.select(float(2), east.select(float(1), archive.select(float(0), float(3))));
  const sample = texture(map, vec2(uv.x, uv.y.clamp(.004, .996).add(row).mul(.25))).level(float(0)) as Node<"vec4">;
  return { sharp: sample.r, satin: sample.g, light: sample.b, grazing };
}

export function architecturalGlass(
  source: Pick<MeshStandardMaterial, "name" | "color" | "roughness" | "opacity">,
  map: Texture,
  exhibit = false,
) {
  const frosted = /frost|milky/i.test(source.name) || source.roughness > .68;
  const glass = new MeshStandardNodeMaterial({
    color: source.color, name: source.name, transparent: true, side: DoubleSide,
    opacity: source.opacity, depthWrite: false, roughness: frosted ? .42 : .14,
    metalness: .04, forceSinglePass: true,
  });
  const { sharp, satin, light, grazing } = roomReflection(map);
  const intensity = frosted ? satin.mul(.42) : sharp.mul(.84).add(light.mul(.34));
  // Use the exhibit's actual pane colour. The building has its own blue-grey treatment.
  if (!exhibit) glass.colorNode = mix(vec3(.10, .19, .235), vec3(.48, .535, .57), frosted ? .65 : .09);
  glass.emissiveNode = vec3(.86, .96, 1.03).mul(intensity).mul(grazing.mul(1.25).add(.85));
  glass.opacityNode = float(source.opacity).add(grazing.mul(.38)).add(light.mul(frosted ? .05 : .26)).min(.93);
  return glass;
}
