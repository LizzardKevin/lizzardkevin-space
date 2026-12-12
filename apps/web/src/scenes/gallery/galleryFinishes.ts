import { Color, type DataTexture } from "three";
import { MeshToonNodeMaterial, type Node } from "three/webgpu";
import {
  abs,
  cameraPosition,
  dot,
  float,
  fract,
  max,
  min,
  mix,
  normalWorld,
  positionWorld,
  smoothstep,
  vec2,
  vec3,
} from "three/tsl";

// Match the two actual skylights. Intersect the view ray reflected by a
// horizontal floor with the diffuser plane, without re-rendering the room.
function reflectedRoof() {
  const p = positionWorld;
  const delta = cameraPosition.sub(p);
  const travel = float(40.82).sub(p.y).div(max(delta.y, 0.15));
  const hit = p.xz.sub(delta.xz.mul(travel));
  const gate = abs(hit.sub(vec2(-0.55, -37.015))).div(vec2(2.75, 14.8));
  const hall = abs(hit.sub(vec2(-19.76, -5.64))).div(vec2(11.9, 7.52));
  const corridor = float(1)
    .sub(smoothstep(0.87, 1.05, max(gate.x, gate.y)))
    .mul(smoothstep(35.6, 35.92, p.y));
  const skylight = float(1)
    .sub(smoothstep(0.83, 1.08, max(hall.x, hall.y)))
    .mul(smoothstep(21.6, 21.95, p.y));
  const grid = abs(fract(hit.add(vec2(0.55, 0.31)).mul(0.667)).sub(0.5));
  const light = smoothstep(0.0, 0.17, min(grid.x, grid.y));
  const rayFade = float(1).sub(smoothstep(10, 49, dot(delta.xz, delta.xz).sqrt()));
  return vec3(0.075, 0.14, 0.17)
    .mul(light.mul(0.84).add(0.16))
    .mul(max(corridor, skylight))
    .mul(rayFade)
    .mul(max(0, normalWorld.y));
}

export function galleryFinish(base: string, gradientMap: DataTexture, kind: "floor" | "wall" | "stair") {
  // NodeMaterial reads emissiveNode for all lit materials, although Three's
  // typings currently declare it only on the standard material.
  const finish: MeshToonNodeMaterial & { emissiveNode?: Node<"vec3"> } = new MeshToonNodeMaterial({
    color: base,
    gradientMap,
  });
  const p = positionWorld;
  const albedo = vec3(...new Color(base).toArray());
  const plane = kind === "floor";
  const seams = abs(fract(p.xz.add(vec2(0.55, 0.22)).div(1.5)).sub(0.5));
  const tile = smoothstep(0, 0.007, min(seams.x, seams.y));
  if (plane) {
    const high = smoothstep(21, 22, p.y);
    const glaze = albedo.mul(vec3(0.41, 0.67, 0.85)).mul(tile.mul(0.46).add(0.54));
    finish.colorNode = glaze;
    finish.emissiveNode = reflectedRoof()
      .mul(high)
      .add(vec3(0.002, 0.005, 0.009).mul(tile));
  } else if (kind === "wall") {
    const level = smoothstep(22, 37.2, p.y);
    const nearFloor = abs(fract(p.y.add(0.02).div(4)).sub(0.25));
    const baseWash = float(1)
      .sub(smoothstep(0.15, 0.25, nearFloor))
      .pow(2);
    const vertical = abs(normalWorld.y);
    const horizontal = abs(normalWorld.x).greaterThan(0.5).select(p.z, p.x);
    const panel = abs(fract(horizontal.mul(0.6667)).sub(0.5));
    const joint = smoothstep(0.0, 0.005, panel);
    const finishTint = mix(vec3(0.32, 0.53, 0.72), vec3(0.73, 0.86, 0.93), level);
    const metal = finishTint.mul(joint.mul(0.27).add(0.73)).mul(baseWash.mul(0.28).add(0.72));
    finish.colorNode = albedo.mul(mix(metal, vec3(1), vertical));
    const spill = abs(p.y.sub(36.15));
    const strip = float(1).sub(smoothstep(0.02, 2.48, spill));
    finish.emissiveNode = vec3(0.003, 0.024, 0.03).mul(strip).mul(strip);
  } else {
    finish.colorNode = albedo.mul(vec3(0.7, 0.85, 0.98));
    finish.emissiveNode = vec3(0.004, 0.011, 0.014).mul(max(0, normalWorld.y));
  }
  return finish;
}
