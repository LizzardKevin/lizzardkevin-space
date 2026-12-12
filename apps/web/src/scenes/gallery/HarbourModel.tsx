import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { CanvasTexture, DoubleSide, SRGBColorSpace, type Group, type Mesh } from "three";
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
  hull.colorNode = vec3(0.54, 0.66, 0.81)
    .add(vec3(1.12, 0.92, 0.74).mul(key))
    .add(vec3(0.11, 0.29, 0.32).mul(bounce));
  lamp.colorNode = vec3(3.5, 1.59, 0.49);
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
  const light = mix(vec3(0.042, 0.72, 0.88), vec3(2.45, 1.55, 0.38), reflection);
  sea.colorNode = vec3(0.005, 0.044, 0.061).add(light.mul(glints.mul(float(0.19).add(shadow.mul(0.62)))));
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

function makeFascia(title: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 320;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#0b1a21";
  ctx.fillRect(0, 0, 768, 320);
  ctx.fillStyle = "#f6f6ef";
  ctx.font = 'bold 65px "Microsoft YaHei", Arial, sans-serif';
  ctx.fillText(title, 44, 154, 680);
  ctx.fillStyle = "#ff996a";
  ctx.fillRect(44, 206, 680, 3);
  for (let i = 0; i < 32; i++) ctx.fillRect(44 + i * 21.87, 211, 2, i % 4 ? 9 : 22);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

export function HarbourModel({ title }: { title: string }) {
  const { scene } = useGLTF(vessel);
  const hull = (scene.children[0] as Mesh).geometry;
  const lamps = (scene.children[1] as Mesh).geometry;
  const boat = useRef<Group>(null);
  const light = useMemo(() => harbourLight(), []);
  const label = useMemo(() => makeFascia(title), [title]);
  useEffect(() => () => label.dispose(), [label]);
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
      <mesh position={[0, waterline - 0.475, 0.369]}>
        <boxGeometry args={[1.93, 0.91, 0.719]} />
        <meshStandardMaterial color="#0b1a21" roughness={0.52} />
      </mesh>
      <mesh position={[0, waterline - 0.476, 0.735]}>
        <planeGeometry args={[1.91, 0.848]} />
        <meshBasicMaterial map={label} toneMapped={false} />
      </mesh>
      <mesh position={[0, waterline - 0.024, 0.733]}>
        <boxGeometry args={[1.93, 0.037, 0.014]} />
        <meshBasicMaterial color="#68dcda" toneMapped={false} />
      </mesh>
    </group>
  );
}
