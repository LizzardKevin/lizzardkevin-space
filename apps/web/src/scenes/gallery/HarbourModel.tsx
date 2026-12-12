import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { galleryFinish, PLINTH_GRAY } from "./galleryFinishes";
import { markPlinth } from "./plinth";
import { DoubleSide, BoxGeometry, type Group, type Mesh } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import {
  abs,
  dot,
  float,
  max,
  mix,
  normalWorld,
  positionLocal,
  sin,
  smoothstep,
  uniform,
  uv,
  vec3,
} from "three/tsl";
import { publicAssetUrl } from "../../platform/publicAssets";

const vessel = publicAssetUrl("/exhibits/game_shenzhen_waters/vessel.glb");
const deckX = 0.139;
const waterline = -0.548;

function harbourLight() {
  const hull = new MeshBasicNodeMaterial({ side: DoubleSide, vertexColors: true, toneMapped: false });
  const lamp = new MeshBasicNodeMaterial({ side: DoubleSide, toneMapped: false });
  const sea = new MeshBasicNodeMaterial({ toneMapped: false });
  // The source uses linear painted vertex colours. The underside receives
  // light from the water, with a warm upper key from the left of the case.
  const key = max(0, dot(normalWorld, vec3(-0.54, 0.71, -0.45)));
  const bounce = max(0, normalWorld.y.negate());
  hull.colorNode = vec3(0.71, 0.71, 0.7)
    .add(vec3(1.12, 0.92, 0.74).mul(key))
    .add(vec3(0.13, 0.15, 0.17).mul(bounce));
  lamp.colorNode = vec3(1.22, 0.9, 0.51);
  const clock = uniform(0);
  const x = uv().x,
    y = uv().y;
  const ripples = sin(x.mul(18).add(y.mul(61)).sub(clock.mul(2.3)))
    .add(sin(y.mul(135).add(clock.mul(1.9)).sub(x.mul(14))).mul(0.56))
    .add(sin(x.mul(8).sub(y.mul(168)).add(clock)).mul(0.31));
  const glints = smoothstep(0.82, 1.72, ripples);
  const reflection = smoothstep(0.012, 0.17, abs(x.sub(0.345).add(ripples.mul(0.033))))
    .oneMinus()
    .mul(y.oneMinus());
  const shadow = smoothstep(0.02, 0.3, abs(y.sub(0.5)))
    .mul(smoothstep(0.0, 0.22, x))
    .mul(smoothstep(0.02, 0.13, x.oneMinus()));
  const light = mix(vec3(0.38, 0.44, 0.43), vec3(0.86, 0.71, 0.4), reflection);
  sea.colorNode = vec3(0.028, 0.052, 0.052).add(light.mul(glints.mul(float(0.19).add(shadow.mul(0.62)))));
  sea.positionNode = positionLocal.add(
    vec3(0, 0, sin(positionLocal.y.mul(17).add(positionLocal.x.mul(6)).sub(clock.mul(1.32))).mul(0.008)),
  );
  return {
    hull,
    lamp,
    sea,
    advance(dt: number) {
      clock.value += Math.min(0.06, dt);
      return clock.value;
    },
  };
}

export function HarbourModel() {
  const { scene } = useGLTF(vessel);
  const hull = (scene.children[0] as Mesh).geometry;
  const lamps = (scene.children[1] as Mesh).geometry;
  const boat = useRef<Group>(null);
  const light = useMemo(() => harbourLight(), []);
  const base = useMemo(() => markPlinth(new BoxGeometry(1.93, 0.93, 0.719)), []);
  const finish = useMemo(() => galleryFinish(PLINTH_GRAY, "plinth"), []);
  useEffect(
    () => () => {
      base.dispose();
      finish.dispose();
    },
    [base, finish],
  );
  const motion = useMemo(() => matchMedia("(prefers-reduced-motion: reduce)"), []);
  useFrame(({ camera }, dt) => {
    if (!boat.current || motion.matches || document.hidden || camera.position.z > 7 || camera.position.y < 27)
      return;
    const t = light.advance(dt);
    boat.current.position.y = waterline + Math.sin(1.27 * t) * 0.014 + Math.sin(0.76 * t) * 0.008;
    boat.current.rotation.set(
      0.026 * Math.sin(1.17 * t),
      -0.068 + 0.024 * Math.sin(0.59 * t),
      0.016 * Math.sin(t * 1.27 + 0.93),
    );
  });
  useEffect(
    () => () => {
      light.hull.dispose();
      light.lamp.dispose();
      light.sea.dispose();
    },
    [light],
  );
  return (
    <group name="Waterside Letters">
      <group ref={boat} position={[0, waterline, 0.366]} rotation={[0, -0.068, 0]} dispose={null}>
        <group position={[deckX, 0, 0]} scale={0.205}>
          <mesh geometry={hull} material={light.hull} raycast={() => null} />
          <mesh geometry={lamps} material={light.lamp} raycast={() => null} />
        </group>
      </group>
      <mesh position={[0, waterline, 0.374]} rotation={[-Math.PI / 2, 0, 0]} material={light.sea}>
        <planeGeometry args={[1.93, 0.718, 36, 14]} />
      </mesh>
      <mesh position={[0, waterline - 0.47, 0.369]} geometry={base} material={finish} receiveShadow />
    </group>
  );
}
