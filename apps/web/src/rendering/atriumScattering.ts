import * as THREE from "three";
import { SpriteNodeMaterial, type Node, type TextureNode, type WebGPURenderer } from "three/webgpu";
import {
  abs, clamp, color, dot, exp, float, Fn, fract, getViewPosition, If, instancedBufferAttribute,
  interleavedGradientNoise, Loop, max, min, mix, rtt, screenCoordinate, sin, smoothstep, texture,
  uniform, uv, varying, vec2, vec3, vec4,
} from "three/tsl";
import { resolveAtriumDiffuserFootprint } from "../scenes/gallery/galleryShadow.ts";

const SCALE = 1 / 3;
const STEPS = 16;
const DUST_COUNT = 2500;
const RANGE = 44;
const VISIBLE_FROM = 22;

export function createAtriumScattering(
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  light: THREE.DirectionalLight,
  depth: TextureNode,
  shadowDepth: THREE.DepthTexture,
) {
  const aperture = resolveAtriumDiffuserFootprint(scene);
  const floor = scene.getObjectByName("ARCH_FLOOR_PLASTER_WHITE_001");
  if (!aperture || !floor) return null;
  const top = aperture.max.y;
  const bottom = new THREE.Box3().setFromObject(floor).max.y;
  const height = top - bottom;
  const direction = light.getWorldPosition(new THREE.Vector3())
    .sub(light.target.getWorldPosition(new THREE.Vector3())).normalize();
  if (height <= 0 || direction.y <= 0) return null;

  // Project into the diffuser's XZ footprint along the same direction as the key light.
  const slope = vec2(direction.x / direction.y, direction.z / direction.y);
  const shear = (p: Node<"vec3">) => vec3(p.xz.add(slope.mul(float(top).sub(p.y))), p.y);
  const boundsMin = vec3(aperture.min.x, aperture.min.z, bottom);
  const boundsMax = vec3(aperture.max.x, aperture.max.z, top);
  const toFloor = direction.clone().multiplyScalar(-height / direction.y);
  const visibilityBounds = aperture.clone();
  visibilityBounds.union(aperture.clone().translate(toFloor));
  const worldToShadow = uniform(light.shadow.matrix);
  const shadow = texture(shadowDepth);
  const time = uniform(0);
  const enabled = uniform(0);
  const resolution = uniform(new THREE.Vector2(1, 1));
  const origin = uniform(new THREE.Vector3());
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
    const source = shear(origin).toConst();
    const ray = shear(origin.add(directionWorld)).sub(source).toConst();
    const inverse = (axis: Node<"float">) => axis.greaterThanEqual(0).select(1, -1).div(max(abs(axis), 0.00001));
    const reciprocal = vec3(inverse(ray.x), inverse(ray.y), inverse(ray.z));
    const a = boundsMin.sub(source).mul(reciprocal);
    const b = boundsMax.sub(source).mul(reciprocal);
    const near = min(a, b).toConst();
    const far = max(a, b).toConst();
    const start = max(max(near.x, near.y), max(near.z, 0.12)).toConst();
    const stop = min(min(far.x, far.y), min(far.z, min(view.length(), RANGE))).toConst();
    const opticalDepth = float(0).toVar();

    If(stop.greaterThan(start), () => {
      const stride = stop.sub(start).div(STEPS).toConst();
      const first = start.add(stride.mul(mix(0.36, 0.64, interleavedGradientNoise(screenCoordinate.xy)))).toConst();
      Loop(STEPS, ({ i }) => {
        const p = origin.add(directionWorld.mul(first.add(float(i).mul(stride)))).toConst();
        const edge = shear(p).toConst();
        const wall = min(edge.xy.sub(boundsMin.xy), boundsMax.xy.sub(edge.xy)).toConst();
        const apertureFade = smoothstep(0, 0.55, min(wall.x, wall.y));
        const heightFade = smoothstep(0.05, 2, p.y.sub(bottom)).mul(smoothstep(0, 1.1, float(top).sub(p.y)));
        const drift = sin(dot(p, vec3(0.27, 0.13, 0.35)).add(time.mul(0.32))).mul(0.12).add(0.88);
        opticalDepth.addAssign(lightAt(p, 0.00005).mul(apertureFade).mul(heightFade).mul(drift).mul(stride));
      });
    });

    const towardLight = max(dot(directionWorld, vec3(direction.x, direction.y, direction.z)), 0);
    const scattering = opticalDepth.mul(towardLight.mul(towardLight).mul(0.48).add(0.62));
    const fog = exp(scattering.mul(-0.0058)).oneMinus();
    return vec4(fog, view.z.negate(), 0, 1);
  })();
  march.name = "Atrium scattering";
  const volume = rtt(march, 1, 1);
  volume.value.name = "Atrium scattering";
  volume.value.minFilter = THREE.NearestFilter;
  volume.value.magFilter = THREE.NearestFilter;
  if (volume.renderTarget) volume.renderTarget.depthBuffer = false;
  volume.autoUpdate = false;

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
        const scattering = clamp(sum.div(max(weights, 0.05)).mul(enabled), 0, 0.18);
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
  const seeds = new Float32Array(DUST_COUNT * 3);
  let random = 18631;
  for (let i = 0; i < seeds.length; i++) {
    random = (Math.imul(1664525, random) + 1013904223) >>> 0;
    seeds[i] = random / 0x100000000;
  }
  dust.instanceCount = DUST_COUNT;
  const moteMaterial = new SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  moteMaterial.name = "Atrium dust";
  const seed = instancedBufferAttribute(new THREE.InstancedBufferAttribute(seeds, 3)) as Node<"vec3">;
  const p = vec3(
    mix(aperture.min.x + 0.4, aperture.max.x - 0.4, seed.x).add(sin(time.mul(0.38).add(seed.y.mul(6.28))).mul(0.38)),
    mix(bottom + 0.7, top - 0.6, fract(seed.y.add(time.mul(0.002)))),
    mix(aperture.min.z + 0.4, aperture.max.z - 0.4, seed.z).add(sin(time.mul(0.31).add(seed.x.mul(6.28))).mul(0.33)),
  );
  const moteXZ = p.xz.sub(slope.mul(float(top).sub(p.y)));
  const mote = vec3(moteXZ.x, p.y, moteXZ.y);
  const motePosition = varying(mote);
  moteMaterial.positionNode = mote;
  moteMaterial.scaleNode = vec2(mix(0.009, 0.032, seed.z));
  moteMaterial.colorNode = color("#f1eee4");
  const distanceToMote = motePosition.distance(origin).toConst();
  moteMaterial.opacityNode = smoothstep(0.04, 0.48, uv().sub(0.5).length()).oneMinus()
    .mul(smoothstep(1.5, 4, distanceToMote))
    .mul(smoothstep(17, 28, distanceToMote).oneMinus())
    .mul(smoothstep(bottom + 0.7, bottom + 1.8, motePosition.y))
    .mul(smoothstep(top - 1.7, top - 0.6, motePosition.y).oneMinus())
    .mul(lightAt(motePosition, 0.00005)).mul(0.32);
  const motes = new THREE.Mesh(dust, moteMaterial);
  motes.name = "Atrium dust";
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
    update(renderer: WebGPURenderer, delta: number, reduceMotion: boolean) {
      camera.updateMatrixWorld();
      origin.value.setFromMatrixPosition(camera.matrixWorld);
      frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
      const distance = visibilityBounds.distanceToPoint(origin.value);
      enabled.value = distance < VISIBLE_FROM && frustum.intersectsBox(visibilityBounds)
        ? 1 - THREE.MathUtils.smoothstep(distance, 10, VISIBLE_FROM)
        : 0;
      volume.textureNeedsUpdate = enabled.value > 0;
      motes.visible = volume.textureNeedsUpdate && !reduceMotion;
      if (!volume.textureNeedsUpdate) return;
      if (!reduceMotion) elapsed += Math.min(delta, 0.05);
      time.value = reduceMotion ? 0 : elapsed;
      renderer.getDrawingBufferSize(size);
      size.set(Math.max(1, Math.floor(size.x * SCALE)), Math.max(1, Math.floor(size.y * SCALE)));
      if (!size.equals(resolution.value)) {
        resolution.value.copy(size);
        volume.setSize(size.x, size.y);
      }
    },
    dispose() {
      scene.remove(motes);
      dust.dispose();
      moteMaterial.dispose();
      (volume as typeof volume & { _quadMesh: { material: THREE.Material } })._quadMesh.material.dispose();
      volume.renderTarget?.dispose();
    },
  };
}
