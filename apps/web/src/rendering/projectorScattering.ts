import * as THREE from "three";
import { SpriteNodeMaterial, type Node } from "three/webgpu";
import { abs, color, float, fract, If, instancedBufferAttribute, max, min, mix, sin, smoothstep, uniform, uv, varying, vec2, vec3 } from "three/tsl";
import { PROJECTOR_LENS } from "../scenes/projector/projectorLayout.ts";
import { mulberry32 } from "../particles/seededRandom.ts";

/** The installed lens points along +Z. Clip the view ray to the four planes
 * through the lens and the fitted photograph, then stop at opaque depth. */
export function createProjectorScattering(scene: THREE.Scene, origin: Node<"vec3">, time: Node<"float">) {
  const source = scene.getObjectByName(PROJECTOR_LENS);
  const picture = scene.getObjectByName("PROJECTOR_WALL_IMAGE");
  if (!source || !(picture instanceof THREE.Mesh) || !picture.parent) return null;
  const projection = picture.parent;
  const box = new THREE.Box3().setFromObject(source);
  const lens = uniform(box.getCenter(new THREE.Vector3()));
  const target = uniform(picture.getWorldPosition(new THREE.Vector3()));
  const halfSize = uniform(new THREE.Vector2());
  const strength = uniform(0);
  const axis = target.sub(lens);

  function opticalDepth(direction: Node<"vec3">, distance: Node<"float">) {
    const depth = float(0).toVar();
    If(strength.greaterThan(0), () => {
      const start = float(.08).toVar();
      const stop = distance.toVar();
      const eye = origin.sub(lens).toConst();
      const clip = (offset: Node<"float">, slope: Node<"float">) => {
        const positive = slope.greaterThanEqual(0);
        const t = offset.negate().div(max(abs(slope), .00001)).mul(positive.select(1, -1)).toConst();
        start.assign(positive.select(max(start, t), start));
        stop.assign(positive.select(stop, min(stop, t)));
      };
      clip(eye.z, direction.z);
      clip(axis.z.sub(eye.z), direction.z.negate());
      for (const side of [-1, 1]) {
        const spread = halfSize.sub(axis.xy.mul(side)).div(axis.z);
        const delta = eye.xy.mul(side).add(spread.mul(eye.z)).add(.035);
        const rate = direction.xy.mul(side).add(spread.mul(direction.z));
        clip(delta.x, rate.x);
        clip(delta.y, rate.y);
      }
      If(stop.greaterThan(start), () => {
        const middle = eye.add(direction.mul(start.add(stop).mul(.5)));
        const t = middle.z.div(axis.z);
        // Strong forward scatter towards the lens, little veiling glare over the photo.
        const scatter = smoothstep(-.95, .9, direction.z).mul(-.91).add(1);
        depth.assign(stop.sub(start).mul(.039).div(t.add(.115)).mul(scatter).mul(strength));
      });
    });
    return depth;
  }

  const count = 280;
  const random = mulberry32(843);
  const seeds = Float32Array.from({ length: count * 3 }, () => random());
  const seed = instancedBufferAttribute(new THREE.InstancedBufferAttribute(seeds, 3)) as Node<"vec3">;
  const plane = new THREE.PlaneGeometry();
  const dust = new THREE.InstancedBufferGeometry();
  dust.setIndex(plane.index);
  dust.setAttribute("position", plane.attributes.position);
  dust.setAttribute("uv", plane.attributes.uv);
  dust.instanceCount = count;
  const material = new SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const t = seed.z.mul(.93).add(.05);
  const v = fract(seed.y.add(time.mul(.012)));
  const u = seed.x.mul(1.84).sub(.92).add(sin(time.mul(.46).add(seed.y.mul(6.28))).mul(.075));
  const point = lens.add(axis.mul(t)).add(vec3(vec2(u, v.mul(2).sub(1)).mul(halfSize).mul(t), 0));
  material.positionNode = point;
  material.scaleNode = vec2(mix(.009, .036, seed.x));
  material.colorNode = color("#fffdf5");
  material.opacityNode = smoothstep(.02, .48, uv().sub(.5).length()).oneMinus()
    .mul(varying(smoothstep(0, .12, min(v, v.oneMinus())).mul(smoothstep(.6, 2, point.distance(origin)))))
    .mul(strength).mul(.47);
  const motes = new THREE.Mesh(dust, material);
  motes.name = "Projector dust";
  motes.frustumCulled = false;
  motes.raycast = () => {};
  motes.visible = false;
  scene.add(motes);

  const half = new THREE.Vector3();
  return {
    opticalDepth,
    update(frustum: THREE.Frustum, eye: THREE.Vector3) {
      half.set(projection.scale.x * .5, projection.scale.y * .5, 0);
      halfSize.value.set(half.x, half.y);
      box.min.copy(target.value).sub(half);
      box.max.copy(target.value).add(half);
      box.expandByPoint(lens.value);
      const visible = projection.visible && frustum.intersectsBox(box);
      strength.value = visible ? picture.material.opacity * (1 - THREE.MathUtils.smoothstep(box.distanceToPoint(eye), 14, 23)) : 0;
      motes.visible = strength.value > 0;
      return motes.visible;
    },
    dispose() {
      scene.remove(motes);
      dust.dispose();
      material.dispose();
    },
  };
}
