import { Vector2, Vector4, type Matrix4, type Texture } from "three";
import type { Node } from "three/webgpu";
import { dot, float, max, smoothstep, texture, uniform, vec2, vec3 } from "three/tsl";
import { CORRIDOR_LOCK, easePassage } from "./galleryPassageMotion.ts";
import { FOCUS_RANGE } from "./corridorShards.ts";

/** Reuse the fragment mip chain for light spilling out of the cuts. No extra render pass. */
export function createCorridorLight(image: Texture, aspect: number) {
  const sun = uniform(new Vector2());
  const energy = uniform(0);
  const flare = uniform(0);
  const aperture = new Vector4();

  function update(view: Matrix4, t: number) {
    const opening = easePassage(.19, .61, t);
    // Track the top-left pane in the same frame as the fracture, even during a quick turn.
    aperture.set((-.37 + .09 * opening) / aspect, .59 - .14 * opening, .74, 1).applyMatrix4(view);
    const depth = Math.max(.01, aperture.z);
    sun.value.set(aperture.x / depth * .5, -aperture.y / depth * .5);
    const exposure = easePassage(.14, .43, t) * (1 - easePassage(CORRIDOR_LOCK - .135, .96, t));
    const front = easePassage(.08, .48, aperture.z);
    energy.value = exposure;
    flare.value = front * exposure * (.24 + .76 * Math.exp(-(((t - .59) / .146) ** 2)));
  }

  function illuminate(uv: Node<"vec2">, surface: Node<"vec3">) {
    const metric = vec2(aspect, 1);
    const center = uv.sub(.5).mul(metric);
    const light = sun.mul(metric);
    const offset = center.sub(light);
    const d2 = dot(offset, offset);
    const core = float(1).div(d2.mul(255).add(1));
    const halo = float(1).div(d2.mul(34).add(1));
    const streak = float(1).div(offset.y.abs().mul(460).add(1)).mul(
      float(1).div(offset.x.mul(offset.x).mul(14).add(1)));
    const beamX = offset.x.sub(offset.y.mul(.35));
    const shaft = float(1).div(beamX.mul(beamX).mul(75).add(1)).mul(smoothstep(-.05, .13, offset.y));
    const sunLight = vec3(1, .76, .41).mul(core.mul(1.04).add(halo.mul(.39)).add(shaft.mul(.12)))
      .add(vec3(.72, .91, 1).mul(streak.mul(.78)));
    const ghost = center.add(light.mul(.74)).length();
    const prism = vec3(.34, .83, .95).mul(smoothstep(.018, .081, ghost).oneMinus().mul(.17))
      .add(vec3(1, .62, .32).mul(smoothstep(0, .009, ghost.sub(.064).abs()).oneMinus().mul(.065)));

    const near = texture(image, uv, 2.5);
    const far = texture(image, uv, 5.2);
    const rim = max(float(0), near.a.sub(FOCUS_RANGE)).mul(1.26);
    const spread = max(float(0), far.a.sub(.088)).mul(1.45);
    const spill = max(vec3(0), far.rgb.sub(surface));
    const reflected = vec3(1, .76, .4).mul(rim.add(spread)).add(spill.mul(vec3(.33, .37, .45)));
    const glow = sunLight.add(prism).mul(flare).add(reflected.mul(energy));
    // Roll off the highlights without erasing the detail in the pale plaster and ceiling lattice.
    const shoulder = glow.mul(glow.mul(1.1).add(1.7)).add(1);
    return surface.oneMinus().div(shoulder).oneMinus().add(
      vec3(1, .72, .37).mul(core.mul(.21).add(halo.mul(.049)).add(streak.mul(.14))).mul(flare),
    );
  }

  return { update, illuminate };
}
