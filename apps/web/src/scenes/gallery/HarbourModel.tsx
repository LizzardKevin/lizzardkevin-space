import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { GamePlinth } from "./GamePlinth";
import { gamePlinths, inArchiveView, vesselPose } from "./archiveRoom";
import { accelerateExhibitRaycasts } from "../exhibits/accelerateExhibitRaycasts";
import { roomReflection } from "./galleryReflections";
import { useGalleryReflections } from "./useGalleryReflections";
import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, type Group, type Mesh, type Texture } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { abs, color, cross, dFdx, dFdy, dot, max, mix, normalWorld, positionLocal, positionWorld, smoothstep, uv, vec3 } from "three/tsl";
import { createHarbour, first, rows, seaFloor, seaSection } from "../../exhibits/moyu/harbourWaves";
import { side } from "../../exhibits/moyu/moyuOcean";
import { vesselUrl } from "./studyAssets";

const { height, scale } = gamePlinths.game_shenzhen_waters;
const unit = vesselPose.scale * scale;
const waterline = height + vesselPose.rise;

function harbourLight(reflections: Texture) {
  const hull = new MeshBasicNodeMaterial({ side: DoubleSide, vertexColors: true, toneMapped: false });
  const lamp = new MeshBasicNodeMaterial({ side: DoubleSide, toneMapped: false });
  const sea = new MeshBasicNodeMaterial({ toneMapped: false, side: DoubleSide });
  // The source uses linear painted vertex colours. The underside receives
  // light from the water, with a warm upper key from the left of the case.
  const key = max(0, dot(normalWorld, vec3(-0.54, 0.71, -0.45)));
  const bounce = max(0, normalWorld.y.negate());
  hull.colorNode = vec3(0.71, 0.71, 0.7)
    .add(vec3(1.12, 0.92, 0.74).mul(key))
    .add(vec3(0.13, 0.15, 0.17).mul(bounce));
  const { sharp, grazing } = roomReflection(reflections);
  lamp.colorNode = vec3(1.12, .77, .38).add(vec3(.75, .88, 1).mul(sharp).mul(grazing.add(.26)));
  // Moyu's reef palette and water.wgsl foam channels, lit by the gallery
  // instead of the game's sky and planar-reflection pass.
  const face = uv().y, mass = uv().x.clamp(0, 1);
  const facet = cross(dFdx(positionWorld), dFdy(positionWorld)).normalize();
  const brightness = mix(.35, 1.31, face).mul(abs(dot(facet, vec3(-.54,.71,-.45))).mul(.30).add(.83));
  const water = mix(color(0x073445), color(0x36aaa0), face.mul(.69).add(.014)).mul(brightness);
  const white = mix(vec3(.29,.65,.69), vec3(.84,.96,.96), mass.sqrt());
  const surface = smoothstep(.08, .44, abs(facet.y));
  const crest = smoothstep(.086, .69, mass).mul(surface);
  const cut = smoothstep(seaFloor, -.12, positionLocal.y);
  sea.colorNode = mix(color(0x073445).mul(.38), mix(water, white, crest), cut.mul(surface.mul(.56).add(.44)));
  return { hull, lamp, sea };
}

function harbourMesh() {
  const harbour = createHarbour();
  const { indices, rim } = seaSection();
  const geometry = new BufferGeometry(), top = rows * side;
  const xyz = new BufferAttribute(new Float32Array((top + rim.length) * 3), 3).setUsage(DynamicDrawUsage);
  const uv = new BufferAttribute(new Float32Array((top + rim.length) * 2), 2).setUsage(DynamicDrawUsage);
  const surface = harbour.sea.position.subarray(first * 3, (first + top) * 3);
  const light = harbour.sea.uv.subarray(first * 2, (first + top) * 2);
  function refresh() {
    xyz.array.set(surface);
    uv.array.set(light);
    xyz.needsUpdate = uv.needsUpdate = true;
  }
  refresh();
  rim.forEach((k, i) => xyz.setXYZ(top + i, xyz.getX(k), seaFloor, xyz.getZ(k)));
  geometry.setAttribute("position", xyz);
  geometry.setAttribute("uv", uv);
  geometry.setIndex(indices);
  return { ...harbour, geometry, refresh };
}

export function HarbourModel() {
  const { scene } = useGLTF(vesselUrl, false);
  const hull = (scene.children[0] as Mesh).geometry;
  const lamps = (scene.children[1] as Mesh).geometry;
  const boat = useRef<Group>(null);
  useEffect(() => (boat.current ? accelerateExhibitRaycasts(boat.current) : undefined), []);
  const reflections = useGalleryReflections();
  const light = useMemo(() => harbourLight(reflections), [reflections]);
  const water = useMemo(() => harbourMesh(), []);
  const clock = useRef(0);
  useFrame(({ camera }, dt) => {
    if (!boat.current || document.hidden || !inArchiveView(camera.position)) return;
    clock.current += Math.min(.06, dt);
    if (water.advance(clock.current)) water.refresh();
    boat.current.position.y = waterline + water.hull.bob * unit;
    boat.current.rotation.set(water.hull.roll, vesselPose.yaw, water.hull.trim, "YXZ");
  });
  useEffect(
    () => () => {
      water.geometry.dispose();
      light.hull.dispose();
      light.lamp.dispose();
      light.sea.dispose();
    },
    [light, water],
  );
  return (
    <group name="Moyu">
      <group ref={boat} position={[0, waterline, 0]} rotation={[0, vesselPose.yaw, 0]} dispose={null}>
        <group position={[vesselPose.offset * scale, 0, 0]} scale={unit}>
          <mesh geometry={hull} material={light.hull} />
          <mesh geometry={lamps} material={light.lamp} raycast={() => null} />
        </group>
      </group>
      <mesh position={[0, waterline, 0]} scale={unit} material={light.sea} geometry={water.geometry} raycast={() => null} />
      <GamePlinth id="game_shenzhen_waters" />
    </group>
  );
}
