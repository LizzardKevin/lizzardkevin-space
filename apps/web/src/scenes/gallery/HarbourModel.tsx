import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { GamePlinth } from "./GamePlinth";
import { gamePlinths, inArchiveView, vesselPose } from "./archiveRoom";
import { accelerateExhibitRaycasts } from "../exhibits/accelerateExhibitRaycasts";
import { roomReflection } from "./galleryReflections";
import { useGalleryReflections } from "./useGalleryReflections";
import { DoubleSide, type Group, type Mesh, type Texture } from "three";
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
import { harbourPose, swells, waveletAmplitude, crestFactor, waveBias } from "./harbourWaves";
import { vesselUrl } from "./studyAssets";

const { width, height, depth, scale } = gamePlinths.game_shenzhen_waters;
const deckX = vesselPose.offset * scale;
const waterline = height + vesselPose.rise;

function harbourLight(reflections: Texture) {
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
  const { sharp, grazing } = roomReflection(reflections);
  lamp.colorNode = vec3(1.12, .77, .38).add(vec3(.75, .88, 1).mul(sharp).mul(grazing.add(.26)));
  const clock = uniform(0);
  const x = uv().x,
    y = uv().y;
  // Break the long reflected strokes around the keel, leaving broader
  // patches of deep water between the glints along the edges.
  const cross = sin(x.mul(12.9).sub(y.mul(7)).add(clock.mul(0.63))).add(
    sin(x.mul(37).add(y.mul(11)).sub(clock)).mul(0.34),
  );
  const ripples = sin(x.mul(18).add(y.mul(61)).sub(clock.mul(2.3)).add(cross.mul(1.05)))
    .add(sin(y.mul(135).add(clock.mul(1.9)).sub(x.mul(14)).add(cross)).mul(0.56))
    .add(sin(x.mul(8).sub(y.mul(168)).add(clock).sub(cross.mul(1.22))).mul(0.31));
  const glints = smoothstep(0.8, 1.72, ripples);
  const reflection = smoothstep(0.012, 0.17, abs(x.sub(0.345).add(ripples.mul(0.033))))
    .oneMinus()
    .mul(y.oneMinus());
  const dx = x.sub(0.5).mul(2.52);
  const dz = y.sub(0.5).add(x.sub(0.5).mul(0.1)).mul(4.3);
  const dx2 = dx.mul(dx);
  const lit = smoothstep(0.44, 1.86, dx2.mul(dx2).add(dz.mul(dz)).add(cross.mul(0.06)));
  const light = mix(vec3(0.32, 0.43, 0.44), vec3(0.88, 0.75, 0.5), reflection);
  const base = mix(vec3(0.012, 0.025, 0.033), vec3(0.036, 0.073, 0.082), lit);
  sea.colorNode = base.add(light.mul(glints.mul(float(0.08).add(lit.mul(0.65)))));

  // The plane rotates -90 degrees about X, so local Y points toward -Z.
  let displacement = sin(positionLocal.y.mul(17).add(positionLocal.x.mul(6)).sub(clock.mul(1.32))).mul(
    waveletAmplitude,
  );
  for (const wave of swells) {
    displacement = displacement.add(
      sin(positionLocal.x.mul(wave.x).sub(positionLocal.y.mul(wave.z)).add(clock.mul(wave.rate))).mul(
        wave.amplitude,
      ),
    );
  }
  const rim = smoothstep(0.345, 0.5, abs(x.sub(0.5)))
    .oneMinus()
    .mul(smoothstep(0.35, 0.5, abs(y.sub(0.5))).oneMinus());
  const surface = displacement.add(displacement.mul(displacement).mul(crestFactor)).sub(waveBias);
  sea.positionNode = positionLocal.add(vec3(0, 0, surface.mul(rim)));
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
  const { scene } = useGLTF(vesselUrl);
  const hull = (scene.children[0] as Mesh).geometry;
  const lamps = (scene.children[1] as Mesh).geometry;
  const boat = useRef<Group>(null);
  useEffect(() => (boat.current ? accelerateExhibitRaycasts(boat.current) : undefined), []);
  const reflections = useGalleryReflections();
  const light = useMemo(() => harbourLight(reflections), [reflections]);
  const motion = useMemo(() => matchMedia("(prefers-reduced-motion: reduce)"), []);
  useFrame(({ camera }, dt) => {
    if (!boat.current || motion.matches || document.hidden || !inArchiveView(camera.position)) return;
    const t = light.advance(dt);
    const pose = harbourPose(t);
    boat.current.position.y = waterline + pose.y;
    boat.current.rotation.set(pose.pitch, vesselPose.yaw + 0.018 * Math.sin(0.59 * t), pose.roll);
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
      <group ref={boat} position={[0, waterline, 0]} rotation={[0, vesselPose.yaw, 0]} dispose={null}>
        <group position={[deckX, 0, 0]} scale={vesselPose.scale * scale}>
          <mesh geometry={hull} material={light.hull} />
          <mesh geometry={lamps} material={light.lamp} raycast={() => null} />
        </group>
      </group>
      <mesh position={[0, waterline, 0]} rotation={[-Math.PI / 2, 0, 0]} material={light.sea}>
        <planeGeometry args={[width - 0.036, depth - 0.036, 48, 28]} />
      </mesh>
      <GamePlinth id="game_shenzhen_waters" />
    </group>
  );
}
