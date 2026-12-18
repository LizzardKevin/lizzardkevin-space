import * as THREE from "three";
import { createProjectorScattering } from "./projectorScattering.ts";
import { ENTRY_MASK } from "../scenes/gallery/galleryViewLayers.ts";
import { SpriteNodeMaterial, type Node, type TextureNode, type WebGPURenderer } from "three/webgpu";
import {
  abs, clamp, color, dot, exp, float, Fn, fract, getViewPosition, If, instancedBufferAttribute,
  interleavedGradientNoise, Loop, max, min, mix, rtt, screenCoordinate, sin, smoothstep, texture,
  uniform, uv, varying, vec2, vec3, vec4,
} from "three/tsl";
import { resolveAtriumDiffuserFootprint } from "../scenes/gallery/galleryShadow.ts";

const SCALE = 1 / 3;
const PASSAGE_GAIN = 1.25;
const APERTURES = [
  { diffuser: "LIGHT_GENERIC_LIGHT_146", floor: "ARCH_FLOOR_PLASTER_WHITE_001", steps: 16, density: 0.0084, feather: 0.55, motes: 2180, moteOpacity: 0.46 },
  { diffuser: "LIGHT_GENERIC_LIGHT_198", floor: "ARCH_FLOOR_PLASTER_WHITE_012", steps: 28, density: 0.0105, feather: 0.95, motes: 790, moteOpacity: 0.46 },
  { diffuser: "LIGHT_GENERIC_LIGHT_199", floor: "ARCH_FLOOR_PLASTER_WHITE_016", steps: 20, density: 0.0092 * PASSAGE_GAIN, feather: 0.95, motes: 340, moteOpacity: 0.35 * PASSAGE_GAIN },
] as const;
const RANGE = 44;
const VISIBLE_FROM = 22;

export function createAtriumScattering(
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  light: THREE.DirectionalLight,
  depth: TextureNode,
  shadowDepth: THREE.DepthTexture,
) {
  const direction = light.getWorldPosition(new THREE.Vector3())
    .sub(light.target.getWorldPosition(new THREE.Vector3())).normalize();
  if (direction.y <= 0) return null;

  // All three authored diffusers project along the same directional light.
  const apertures = APERTURES.flatMap(spec => {
    const aperture = resolveAtriumDiffuserFootprint(scene, spec.diffuser);
    const floor = scene.getObjectByName(spec.floor);
    if (!aperture || !floor) return [];
    const top = aperture.max.y;
    const bottom = new THREE.Box3().setFromObject(floor).max.y;
    if (!Number.isFinite(bottom) || top <= bottom) return [];
    const visibility = aperture.clone().union(aperture.clone().translate(
      direction.clone().multiplyScalar((bottom - top) / direction.y),
    ));
    return [{ ...spec, aperture, top, bottom, visibility, strength: uniform(0) }];
  });
  if (!apertures.length) return null;
  const slope = vec2(direction.x / direction.y, direction.z / direction.y);
  const worldToShadow = uniform(light.shadow.matrix);
  const shadow = texture(shadowDepth);
  const time = uniform(0);
  const enabled = uniform(0);
  const resolution = uniform(new THREE.Vector2(1, 1));
  const origin = uniform(new THREE.Vector3());
  const projector = createProjectorScattering(scene, origin, time);
  const cameraWorld = uniform(camera.matrixWorld);
  const inverseProjection = uniform(camera.projectionMatrixInverse);
  const viewPosition = (p: Node<"vec2">) => getViewPosition(p, depth.sample(p).r, inverseProjection);
  const lightAt = (p: Node<"vec3">, bias: number) => {
    const q = worldToShadow.mul(vec4(p, 1)).xyz.toConst();
    return (shadow.sample(vec2(q.x, q.y.oneMinus())) as TextureNode).compare(q.z.add(bias)) as Node<"float">;
  };

  const march = Fn(() => {
    const point = uv();
    const view = viewPosition(point).toConst();
    const end = cameraWorld.mul(vec4(view, 1)).xyz.toConst();
    const directionWorld = end.sub(origin).normalize().toConst();
    const ray = vec3(directionWorld.xz.sub(slope.mul(directionWorld.y)), directionWorld.y).toConst();
    const inverse = (axis: Node<"float">) => axis.greaterThanEqual(0).select(1, -1).div(max(abs(axis), 0.00001));
    const reciprocal = vec3(inverse(ray.x), inverse(ray.y), inverse(ray.z));
    const opticalDepth = float(0).toVar();

    const pixelPhase = interleavedGradientNoise(screenCoordinate.xy).toConst();
    for (const { aperture, top, bottom, steps, density, feather, strength } of apertures) {
      If(strength.greaterThan(0), () => {
        const shear = (p: Node<"vec3">) => vec3(p.xz.add(slope.mul(float(top).sub(p.y))), p.y);
        const source = shear(origin).toConst();
        const boundsMin = vec3(aperture.min.x, aperture.min.z, bottom);
        const boundsMax = vec3(aperture.max.x, aperture.max.z, top);
        const a = boundsMin.sub(source).mul(reciprocal);
        const b = boundsMax.sub(source).mul(reciprocal);
        const near = min(a, b).toConst();
        const far = max(a, b).toConst();
        const start = max(max(near.x, near.y), max(near.z, 0.12)).toConst();
        const stop = min(min(far.x, far.y), min(far.z, min(view.length(), RANGE))).toConst();

        If(stop.greaterThan(start), () => {
          const stride = stop.sub(start).div(steps).toConst();
          const contribution = stride.mul(density).mul(strength).toConst();
          Loop(steps, ({ i }) => {
            // Decorrelate nearby rays and successive intervals across the repeating roof grid.
            // The phase is independent of the frame, so a stationary camera stays still.
            const offset = fract(pixelPhase.add(float(i).mul(0.61803399)));
            const sampleDistance = start.add(float(i).add(offset).mul(stride));
            const p = origin.add(directionWorld.mul(sampleDistance)).toConst();
            const edge = shear(p).toConst();
            const wall = min(edge.xy.sub(boundsMin.xy), boundsMax.xy.sub(edge.xy)).toConst();
            const apertureFade = smoothstep(0, feather, min(wall.x, wall.y));
            const heightFade = smoothstep(0.05, 2, p.y.sub(bottom)).mul(smoothstep(0, 1.1, float(top).sub(p.y)));
            const drift = sin(dot(p, vec3(0.27, 0.13, 0.35)).add(time.mul(0.32))).mul(0.12).add(0.88);
            opticalDepth.addAssign(lightAt(p, 0.00005).mul(apertureFade).mul(heightFade).mul(drift).mul(contribution));
          });
        });
      });
    }

    const towardLight = max(dot(directionWorld, vec3(direction.x, direction.y, direction.z)), 0);
    const scattering = opticalDepth.mul(towardLight.mul(towardLight).mul(0.48).add(0.62));
    const total = projector ? scattering.add(projector.opticalDepth(directionWorld, view.length())) : scattering;
    const fog = exp(total.negate()).oneMinus();
    return vec4(fog, view.z.negate(), 0, 1);
  })();
  march.name = "Gallery skylight scattering";
  const samples = rtt(march, 1, 1);
  // Reconstruct just the low-resolution scattering. Depth weights preserve window frames,
  // railings and the edge of the landing; the full-resolution scene color is never blurred.
  const filtered = Fn(() => {
    const p = uv();
    const center = samples.sample(p).toConst();
    const sum = center.r.mul(36).toVar();
    const weights = float(36).toVar();
    const kernel = [1, 4, 6, 4, 1];
    const depthTolerance = center.g.mul(0.035).add(0.18).toConst();
    for (let y = -2; y <= 2; y++) {
      for (let x = -2; x <= 2; x++) {
        if (x === 0 && y === 0) continue;
        const tap = samples.sample(p.add(vec2(x, y).div(resolution))).toConst();
        const weight = smoothstep(0.08, depthTolerance, abs(tap.g.sub(center.g))).oneMinus()
          .mul(kernel[x + 2] * kernel[y + 2]).toConst();
        sum.addAssign(tap.r.mul(weight));
        weights.addAssign(weight);
      }
    }
    return vec4(sum.div(weights), center.g, 0, 1);
  })();
  const volume = rtt(filtered, 1, 1);
  samples.value.name = "Gallery skylight shadow samples";
  volume.value.name = "Gallery skylight scattering";
  const targets = [samples, volume];
  for (const target of targets) {
    target.value.minFilter = THREE.NearestFilter;
    target.value.magFilter = THREE.NearestFilter;
    if (target.renderTarget) target.renderTarget.depthBuffer = false;
    target.autoUpdate = false;
  }

  // Reject neighbors across a depth edge when upsampling the lower-resolution volume.
  function composite(source: Node<"vec4">): Node<"vec4"> {
    return Fn(() => {
      const result = source.toVar();
      If(enabled.greaterThan(0), () => {
        const p = uv();
        const distance = viewPosition(p).z.negate().toConst();
        const grid = p.mul(resolution).sub(0.5).toConst();
        const corner = grid.floor().toConst();
        const f = fract(grid).toConst();
        const sum = float(0).toVar();
        const weights = float(0).toVar();
        for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const q = corner.add(vec2(x + 0.5, y + 0.5)).div(resolution);
          const sample = volume.sample(q).toConst();
          const difference = abs(sample.g.sub(distance));
          const weight = (x ? f.x : f.x.oneMinus()).mul(y ? f.y : f.y.oneMinus())
            .mul(smoothstep(0.1, distance.mul(0.035).add(0.18), difference).oneMinus()).toConst();
          sum.addAssign(sample.r.mul(weight));
          weights.addAssign(weight);
        }
        const scattering = clamp(sum.div(max(weights, 0.05)), 0, 0.18);
        result.assign(vec4(result.rgb.add(color(light.color).mul(scattering)), result.a));
      });
      return result;
    })();
  }

  // One instanced draw, with a soft mote profile and the same key-light visibility test.
  const plane = new THREE.PlaneGeometry();
  const dust = new THREE.InstancedBufferGeometry();
  dust.setIndex(plane.index);
  dust.setAttribute("position", plane.attributes.position);
  dust.setAttribute("uv", plane.attributes.uv);
  const dustCount = apertures.reduce((sum, aperture) => sum + aperture.motes, 0);
  const seeds = new Float32Array(dustCount * 3);
  const footprints = new Float32Array(dustCount * 4);
  const moteBands = new Float32Array(dustCount * 3);
  let random = 18631;
  let index = 0;
  for (const { aperture, top, bottom, motes, moteOpacity } of apertures) {
    for (let i = 0; i < motes; i++, index++) {
      for (let axis = 0; axis < 3; axis++) {
        random = (Math.imul(1664525, random) + 1013904223) >>> 0;
        seeds[index * 3 + axis] = random / 0x100000000;
      }
      footprints.set([aperture.min.x, aperture.min.z, aperture.max.x, aperture.max.z], index * 4);
      moteBands.set([bottom, top, moteOpacity], index * 3);
    }
  }
  dust.instanceCount = dustCount;
  const moteMaterial = new SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  moteMaterial.name = "Gallery skylight dust";
  const seed = instancedBufferAttribute(new THREE.InstancedBufferAttribute(seeds, 3)) as Node<"vec3">;
  const footprint = instancedBufferAttribute(new THREE.InstancedBufferAttribute(footprints, 4)) as Node<"vec4">;
  const band = instancedBufferAttribute(new THREE.InstancedBufferAttribute(moteBands, 3)) as Node<"vec3">;
  const p = vec3(
    mix(footprint.x.add(0.4), footprint.z.sub(0.4), seed.x).add(sin(time.mul(0.38).add(seed.y.mul(6.28))).mul(0.38)),
    mix(band.x.add(0.7), band.y.sub(0.6), fract(seed.y.add(time.mul(0.002)))),
    mix(footprint.y.add(0.4), footprint.w.sub(0.4), seed.z).add(sin(time.mul(0.31).add(seed.x.mul(6.28))).mul(0.33)),
  );
  const moteXZ = p.xz.sub(slope.mul(band.y.sub(p.y)));
  const mote = vec3(moteXZ.x, p.y, moteXZ.y);
  const motePosition = varying(mote);
  const moteBand = varying(band);
  moteMaterial.positionNode = mote;
  moteMaterial.scaleNode = vec2(mix(0.009, 0.032, seed.z));
  moteMaterial.colorNode = color("#fffdf5");
  const distanceToMote = motePosition.distance(origin).toConst();
  moteMaterial.opacityNode = smoothstep(0.04, 0.48, uv().sub(0.5).length()).oneMinus()
    .mul(smoothstep(1.5, 4, distanceToMote))
    .mul(smoothstep(17, 28, distanceToMote).oneMinus())
    .mul(smoothstep(moteBand.x.add(0.7), moteBand.x.add(1.8), motePosition.y))
    .mul(smoothstep(moteBand.y.sub(1.7), moteBand.y.sub(0.6), motePosition.y).oneMinus())
    .mul(lightAt(motePosition, 0.00005)).mul(moteBand.z);
  const motes = new THREE.Mesh(dust, moteMaterial);
  motes.name = "Gallery skylight dust";
  motes.layers.mask = ENTRY_MASK;
  motes.frustumCulled = false;
  motes.visible = false;
  motes.raycast = () => {};
  scene.add(motes);

  const frustum = new THREE.Frustum();
  const viewProjection = new THREE.Matrix4();
  const size = new THREE.Vector2();
  let elapsed = 0;
  return {
    composite,
    update(renderer: WebGPURenderer, delta: number) {
      camera.updateMatrixWorld();
      origin.value.setFromMatrixPosition(camera.matrixWorld);
      frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
      for (const { visibility, strength } of apertures) {
        const distance = visibility.distanceToPoint(origin.value);
        strength.value = distance < VISIBLE_FROM && frustum.intersectsBox(visibility)
          ? 1 - THREE.MathUtils.smoothstep(distance, 10, VISIBLE_FROM)
          : 0;
      }
      const projecting = projector?.update(frustum, origin.value);
      motes.visible = apertures.some(({ strength }) => strength.value > 0);
      enabled.value = projecting || motes.visible ? 1 : 0;
      for (const target of targets) target.textureNeedsUpdate = enabled.value > 0;
      if (!enabled.value) return;
      elapsed += Math.min(delta, 0.05);
      time.value = elapsed;
      renderer.getDrawingBufferSize(size);
      size.set(Math.max(1, Math.floor(size.x * SCALE)), Math.max(1, Math.floor(size.y * SCALE)));
      if (!size.equals(resolution.value)) {
        resolution.value.copy(size);
        for (const target of targets) target.setSize(size.x, size.y);
      }
    },
    dispose() {
      projector?.dispose();
      scene.remove(motes);
      dust.dispose();
      moteMaterial.dispose();
      for (const target of targets) {
        (target as typeof target & { _quadMesh: { material: THREE.Material } })._quadMesh.material.dispose();
        target.renderTarget?.dispose();
      }
    },
  };
}
