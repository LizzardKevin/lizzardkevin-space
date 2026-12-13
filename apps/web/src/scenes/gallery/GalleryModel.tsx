import { useGLTF } from "@react-three/drei";
import { mountFloorReflection } from "./floorReflection";
import { useGalleryReflections } from "./useGalleryReflections";
import { GalleryMapLoader } from "./galleryImageLoader";
import { applyDaylightCharts } from "./galleryDaylight";
import { publicAssetUrl } from "../../platform/publicAssets";
import { useLoader, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { ColColliders } from "../collision/colColliders";
import { ExhibitPlacement } from "../exhibits/SceneExhibitPlacement";
import type { ExhibitManifestItem } from "../../exhibits/manifest";
import type { SpaceQualityConfig } from "../../space/spaceVisualSettings";
import type { RendererProfile } from "../../rendering/rendererProfile";
import { SpaceProjectorInstallation } from "../projector/SpaceProjectorInstallation";
import type { ProjectorReadout, ProjectorSlideCommand } from "../projector/projectorSlides";
import { Arrival } from "./Arrival";
import { GalleryPrints } from "./GalleryPrints";
import { GalleryDirections } from "./GalleryDirections";
import { mountSightlines } from "./gallerySightlines";
import { mountStaticBatches } from "./galleryBatches";
import { galleryViewLayer, mountGalleryViewLayers } from "./galleryViewLayers";
import { ArchiveModels } from "./ArchiveModels";
import { ArchiveRoom } from "./GameCollection";
import { GalleryScreens } from "./GalleryScreens";
import { ExhibitSelector } from "./ExhibitSelector";
import { useGallerySpawn } from "./useGallerySpawn";
import {
  GALLERY_BULB,
  GALLERY_GLB_URL,
  GLTF_DRACO_DECODER_PATH,
  USE_OUTSIDE_GALLERY_SPAWN,
} from "./galleryConfig";
import {
  fitDirectionalShadowCamera,
  GALLERY_KEY_LIGHT_NAME,
  mountAtriumShadowAperture,
} from "./galleryShadow.ts";
import { prepareGalleryScene } from "./prepareGalleryScene";
import {
  resolveGallerySafetyCenter,
  resolveGallerySafetyGroundY,
  resolveGallerySpawn,
  resolveOutsideGallerySpawn,
} from "./resolveGallerySpawn";
import { GallerySpawnValidator } from "./GallerySpawnValidator";
import { applyGalleryLightEmissiveIntensity } from "./galleryStyleMaterials";

function GalleryBulbLights({
  bulbs,
  quality,
  enabled,
}: {
  bulbs: { name: string; position: [number, number, number] }[];
  quality: SpaceQualityConfig;
  enabled: boolean;
}) {
  if (!enabled || bulbs.length === 0) return null;

  const visibleBulbs = bulbs.slice(0, GALLERY_BULB.maxCount);

  return (
    <>
      {visibleBulbs.map((b) => (
        <pointLight
          key={b.name}
          position={b.position}
          intensity={quality.lighting.bulbIntensity}
          distance={quality.lighting.bulbDistance}
          decay={2}
          color={GALLERY_BULB.color}
          castShadow={false}
          shadow-mapSize-width={512}
          shadow-mapSize-height={512}
        />
      ))}
    </>
  );
}

export function GalleryModel({
  loadExhibits,
  exhibits,
  onEnvironmentReady,
  onGalleryReady,
  onExhibitReady,
  onExhibitFailed,
  onExhibitDeferred,
  quality,
  profile,
  projectorInteractive,
  projectorCommand,
  onProjectorReadout,
}: {
  loadExhibits: boolean;
  exhibits: ExhibitManifestItem[] | null;
  onEnvironmentReady: () => void;
  onGalleryReady: () => void;
  onExhibitReady: (exhibitId: string) => void;
  onExhibitFailed: (exhibitId: string) => void;
  onExhibitDeferred: (exhibitId: string) => void;
  quality: SpaceQualityConfig;
  profile: RendererProfile;
  projectorInteractive: boolean;
  projectorCommand: ProjectorSlideCommand | null;
  onProjectorReadout: (readout: ProjectorReadout | null) => void;
}) {
  const sceneExhibits = useMemo(() => exhibits?.filter((exhibit) => exhibit.scene) ?? null, [exhibits]);
  const gltf = useGLTF(GALLERY_GLB_URL, GLTF_DRACO_DECODER_PATH);
  const { spawn, setSpawn, setSafetyGroundY, setSafetyCenter } = useGallerySpawn();
  const charts = useLoader(chartLoader, chartUrl) as ArrayBuffer;
  const reflections = useGalleryReflections();
  const light = useLoader(GalleryMapLoader, lightUrl);
  const { bulbs } = useMemo(() => {
    applyDaylightCharts(gltf.scene, charts);
    return prepareGalleryScene(gltf.scene, light, reflections);
  }, [gltf.scene, charts, light, reflections]);

  useEffect(() => {
    onEnvironmentReady();
  }, [gltf.scene, onEnvironmentReady]);

  useEffect(() => {
    setSpawn(
      USE_OUTSIDE_GALLERY_SPAWN ? resolveOutsideGallerySpawn(gltf.scene) : resolveGallerySpawn(gltf.scene),
    );
    setSafetyGroundY(resolveGallerySafetyGroundY(gltf.scene));
    const [x, z] = resolveGallerySafetyCenter(gltf.scene);
    setSafetyCenter(x, z);
    onGalleryReady();
  }, [gltf.scene, onGalleryReady, setSpawn, setSafetyGroundY, setSafetyCenter]);

  useEffect(() => {
    applyGalleryLightEmissiveIntensity(gltf.scene, quality.lighting.lightEmissiveIntensity);
  }, [gltf.scene, quality.lighting.lightEmissiveIntensity]);

  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  useLayoutEffect(() => {
    if (!profile.shadows) return;
    const releaseHall = mountFloorReflection(gltf.scene, camera);
    const releaseEntrance = mountFloorReflection(gltf.scene, camera, true);
    return () => {
      releaseEntrance();
      releaseHall();
    };
  }, [profile.shadows, gltf.scene, camera]);
  const visibility = useRef<ReturnType<typeof mountSightlines> | null>(null);
  useLayoutEffect(() => {
    const restoreLayers = mountGalleryViewLayers(scene, gltf.scene, camera);
    const restoreGeometry = mountStaticBatches(gltf.scene);
    const view = mountSightlines(gltf.scene, true);
    visibility.current = view;
    return () => {
      view.restore();
      visibility.current = null;
      restoreGeometry();
      restoreLayers();
    };
  }, [scene, gltf.scene, camera]);
  useFrame(({ camera }) => {
    camera.layers.set(galleryViewLayer(camera.position));
    visibility.current?.update(camera.position);
  });
  useLayoutEffect(() => {
    if (!profile.shadows) return;
    const keyLight = scene.getObjectByName(GALLERY_KEY_LIGHT_NAME) as THREE.DirectionalLight | undefined;
    if (!keyLight?.castShadow) return;
    const releaseAperture = mountAtriumShadowAperture(gltf.scene, keyLight.shadow.camera);
    fitDirectionalShadowCamera(keyLight, new THREE.Box3().setFromObject(gltf.scene));
    return releaseAperture;
  }, [gltf.scene, profile.shadows, scene]);

  return (
    <group>
      <primitive object={gltf.scene} />
      <GalleryBulbLights
        bulbs={bulbs}
        quality={quality}
        enabled={profile.expensiveLeaves.galleryPointLights}
      />
      <SpaceProjectorInstallation
        root={gltf.scene}
        interactive={projectorInteractive}
        command={projectorCommand}
        onReadout={onProjectorReadout}
      />
      <ArchiveModels />
      <GalleryDirections root={gltf.scene} />
      <GalleryPrints />
      <Arrival />
      <ArchiveRoom />
      <GalleryScreens exhibits={exhibits} active={projectorInteractive} />
      <ExhibitSelector root={gltf.scene} />
      <ExhibitPlacement
        root={gltf.scene}
        enabled={loadExhibits}
        exhibits={sceneExhibits}
        onExhibitReady={onExhibitReady}
        onExhibitFailed={onExhibitFailed}
        onExhibitDeferred={onExhibitDeferred}
      />
      <ColColliders root={gltf.scene} />
      {!USE_OUTSIDE_GALLERY_SPAWN ? (
        <GallerySpawnValidator root={gltf.scene} spawn={spawn} onRespawn={setSpawn} />
      ) : null}
    </group>
  );
}

// These files are required for the first architectural frame. Start
// them together when the gallery module is requested, after entering SPACE.
const chartUrl = publicAssetUrl("/models/light-charts.bin");
const chartLoader = new THREE.FileLoader().setResponseType("arraybuffer");
const lightUrl = publicAssetUrl("/models/room-light.webp");
useGLTF.preload(GALLERY_GLB_URL, GLTF_DRACO_DECODER_PATH);
useLoader.preload(chartLoader, chartUrl);
useLoader.preload(GalleryMapLoader, lightUrl);
