import { useGLTF } from "@react-three/drei";
import { useLoader } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { DoubleSide, TextureLoader, type Mesh, type Texture } from "three";
import { studyUrl, shadeUrl } from "./studyAssets";
import { accelerateExhibitRaycasts } from "../exhibits/accelerateExhibitRaycasts";
import { useGalleryReflections } from "./useGalleryReflections";
import { galleryFinish, PLINTH_GRAY } from "./galleryFinishes";
import { gamePlinths, type GameWork } from "./archiveRoom";
import { plinthBox } from "./caseSurface";

export function GamePlinth({ id, shadow }: { id: GameWork; shadow?: Texture }) {
  const { width, height, depth } = gamePlinths[id];
  const base = useMemo(() => plinthBox(width, height, depth), [width, height, depth]);
  const reflections = useGalleryReflections();
  const finish = useMemo(() => galleryFinish(PLINTH_GRAY, "plinth", undefined, shadow, reflections), [shadow, reflections]);
  useEffect(() => () => base.dispose(), [base]);
  useEffect(() => () => finish.dispose(), [finish]);
  return <mesh geometry={base} position={[0, height / 2, 0]} material={finish} receiveShadow />;
}

export function StudyModel() {
  const { scene } = useGLTF(studyUrl);
  const shade = useLoader(TextureLoader, shadeUrl);
  const { height, scale } = gamePlinths.game_detective_study;
  const replica = useRef<Mesh>(null);
  useEffect(() => (replica.current ? accelerateExhibitRaycasts(replica.current) : undefined), []);
  const room = scene.getObjectByName("DetectiveStudy") as Mesh;
  return (
    <group name="Detective study">
      <GamePlinth id="game_detective_study" shadow={shade} />
      <mesh ref={replica} position={[0, height, 0]} scale={scale} geometry={room.geometry} receiveShadow>
        <meshStandardMaterial vertexColors side={DoubleSide} roughness={0.76} flatShading />
      </mesh>
    </group>
  );
}
