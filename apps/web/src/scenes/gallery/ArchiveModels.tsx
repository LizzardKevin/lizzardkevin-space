import { useGLTF } from "@react-three/drei";
import { useFrame, useLoader } from "@react-three/fiber";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { DoubleSide, SRGBColorSpace, TextureLoader, type Group, type Mesh } from "three";
import { useTranslation } from "react-i18next";
import { publicAssetUrl } from "../../platform/publicAssets";
import { generatedExhibitLabels } from "../../generated/exhibitLabels.generated";
import { accelerateExhibitRaycasts } from "../exhibits/accelerateExhibitRaycasts";
import { useRegisterExhibitInteractionTarget } from "../exhibits/exhibitInteractionRegistry";
import { ARCHIVE_MODELS, type ArchiveModel } from "./archiveInstallation";
import { LOWER_MASK } from "./galleryViewLayers";
import { ReadingLights } from "./ReadingLights";
import { ashFinish } from "./galleryFinishes";

import { caseSurface } from "./caseSurface";

const shadowsUrl = publicAssetUrl("/models/case-shadows.webp");
const modelsUrl = publicAssetUrl("/models/lower-gallery.glb");

function Study({ spec }: { spec: ArchiveModel }) {
  const [target, setTarget] = useState<Group | null>(null);
  const { scene } = useGLTF(modelsUrl);
  const shadows = useLoader(TextureLoader, shadowsUrl);
  const top = useMemo(() => caseSurface(spec), [spec]);
  useEffect(() => () => top.dispose(), [top]);
  const source = scene.getObjectByName(spec.id) as Mesh;
  const [width, height, depth] = spec.size;
  const { i18n } = useTranslation();
  const title = generatedExhibitLabels[spec.id][i18n.resolvedLanguage === "zh" ? "zh" : "en"];
  const oak = useMemo(() => ashFinish("#ac8964"), []);
  useEffect(() => () => oak.dispose(), [oak]);
  const card = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 768;
    c.height = 160;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#f5f2e8";
    ctx.fillRect(0, 0, 768, 160);
    ctx.fillStyle = "#292822";
    ctx.font = '600 57px "Microsoft YaHei", Arial, sans-serif';
    ctx.textBaseline = "middle";
    ctx.fillText(title, 45, 80, 678);
    return c;
  }, [title]);
  useRegisterExhibitInteractionTarget(target);
  useEffect(() => (target ? accelerateExhibitRaycasts(target) : undefined), [target]);
  return (
    <group
      ref={setTarget}
      name={spec.id}
      position={spec.base}
      userData={{
        exhibitId: spec.id,
        archiveScreen: true,
        exhibitMaxDistance: 8,
        disableExhibitHoverHighlight: true,
      }}
    >
      <mesh layers-mask={LOWER_MASK} position={[0, 0.053, 0]}>
        <boxGeometry args={[width - 0.23, 0.106, depth - 0.23]} />
        <meshStandardMaterial color="#554b3c" roughness={0.86} />
      </mesh>
      <mesh layers-mask={LOWER_MASK} position={[0, (height + 0.021) / 2, 0]} receiveShadow material={oak}>
        <boxGeometry args={[width - 0.063, height - 0.15, depth - 0.063]} />
      </mesh>
      <mesh layers-mask={LOWER_MASK} position={[0, height - 0.046, 0]}>
        <boxGeometry args={[width - 0.045, 0.026, depth - 0.045]} />
        <meshStandardMaterial color="#544632" roughness={0.9} />
      </mesh>
      <mesh layers-mask={LOWER_MASK} position={[0, height - 0.02, 0]} geometry={top} receiveShadow>
        <meshStandardMaterial map={shadows} color="#ece7db" roughness={0.82} />
      </mesh>
      <mesh
        layers-mask={LOWER_MASK}
        position={[0, height, 0]}
        rotation={[0, spec.yaw, 0]}
        geometry={source.geometry}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial vertexColors side={DoubleSide} roughness={0.76} flatShading />
      </mesh>
      <mesh layers-mask={LOWER_MASK} position={[-width / 2 + 0.53, height - 0.21, depth * 0.5 - 0.025]}>
        <planeGeometry args={[0.8, 1 / 6]} />
        <meshBasicMaterial toneMapped={false}>
          <canvasTexture attach="map" args={[card]} colorSpace={SRGBColorSpace} anisotropy={4} />
        </meshBasicMaterial>
      </mesh>
    </group>
  );
}

export function ArchiveModels() {
  const [visible, setVisible] = useState(false);
  const requested = useRef(false);
  useFrame(({ camera }) => {
    // Fetch both files together as we approach the lower stairs. A direct
    // return to the lower gallery also starts both requests on its first frame.
    if (
      !requested.current &&
      (camera.position.y < 21 ||
        (camera.position.y < 23.8 && camera.position.x > -8 && camera.position.z > -0.75))
    ) {
      requested.current = true;
      useGLTF.preload(modelsUrl);
      useLoader.preload(TextureLoader, shadowsUrl);
    }
    const near = camera.position.y < (visible ? 21.8 : 20.9);
    if (visible !== near) setVisible(near);
  });
  return (
    <>
      <RigidBody type="fixed" colliders={false}>
        {ARCHIVE_MODELS.map(({ id, base: [x, y, z], size: [w, h, d] }) => (
          <CuboidCollider
            key={id}
            name={id}
            args={[w * 0.5, h * 0.5, d * 0.5]}
            position={[x, y + h * 0.5, z]}
          />
        ))}
      </RigidBody>
      {visible && <ReadingLights />}
      {visible && (
        <Suspense fallback={null}>
          {ARCHIVE_MODELS.map((spec) => (
            <Study key={spec.id} spec={spec} />
          ))}
        </Suspense>
      )}
    </>
  );
}
