import { useGLTF } from "@react-three/drei";
import { useLoader } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { DoubleSide, TextureLoader, type Mesh, type Texture } from "three";
import { abs, positionLocal, smoothstep, texture, vec2, vec4 } from "three/tsl";
import { studyUrl, shadeUrl, studyFloorUrl } from "./studyAssets";
import { GalleryImageLoader } from "./galleryImageLoader";
import { accelerateExhibitRaycasts } from "../exhibits/accelerateExhibitRaycasts";
import { useGalleryReflections } from "./useGalleryReflections";
import { galleryFinish, PLINTH_GRAY } from "./galleryFinishes";
import { gamePlinths, type GameWork } from "./archiveRoom";
import { plinthBox } from "./caseSurface";

function studyFloor(floor: Texture) {
  // Reverse the prop export's recentering in the original 8 m square room.
  // Cut the floor at the front of the case instead of stretching the rug.
  const { scale, depth } = gamePlinths.game_detective_study;
  const size = 8 * .227 * scale;
  const xy = positionLocal.xz.mul(vec2(1, -1));
  const st = xy.div(size).add(vec2(.5 + .028281 / 8, .5 + 1.224552 / 8));
  const inset = abs(xy.x).sub(size / 2).max(abs(xy.y).sub(depth / 2 - .034));
  return vec4(texture(floor, st).rgb, smoothstep(-.002, .002, inset).oneMinus());
}

export function GamePlinth({ id, shadow, floor }: { id: GameWork; shadow?: Texture; floor?: Texture }) {
  const { width, height, depth } = gamePlinths[id];
  const base = useMemo(() => plinthBox(width, height, depth), [width, height, depth]);
  const reflections = useGalleryReflections();
  const finish = useMemo(
    () => galleryFinish(PLINTH_GRAY, "plinth", undefined, shadow, reflections, floor && studyFloor(floor)),
    [shadow, reflections, floor],
  );
  useEffect(() => () => base.dispose(), [base]);
  useEffect(() => () => finish.dispose(), [finish]);
  return <mesh geometry={base} position={[0, height / 2, 0]} material={finish} receiveShadow />;
}

export function StudyModel() {
  const { scene } = useGLTF(studyUrl, false);
  const shade = useLoader(TextureLoader, shadeUrl);
  const floor = useLoader(GalleryImageLoader, studyFloorUrl);
  const { height, scale } = gamePlinths.game_detective_study;
  const replica = useRef<Mesh>(null);
  useEffect(() => (replica.current ? accelerateExhibitRaycasts(replica.current) : undefined), []);
  const room = scene.getObjectByName("DetectiveStudy") as Mesh;
  return (
    <group name="Detective study">
      <GamePlinth id="game_detective_study" shadow={shade} floor={floor} />
      <mesh ref={replica} position={[0, height, 0]} scale={scale} geometry={room.geometry} receiveShadow>
        <meshStandardMaterial vertexColors side={DoubleSide} roughness={0.76} flatShading />
      </mesh>
    </group>
  );
}
