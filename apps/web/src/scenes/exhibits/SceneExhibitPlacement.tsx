import { useSightlines } from "../gallery/useSightlines";
import { useGLTF } from "@react-three/drei";
import { useFrame, useLoader, useThree } from "@react-three/fiber";
import { Component, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import * as THREE from "three";
import { prepareGalleryMaterials } from "../../rendering/prepareGalleryMaterials";
import type { ExhibitManifestItem, ExhibitSceneConfig } from "../../exhibits/manifest.ts";
import { publishSpaceExhibitPlacementDebug } from "../debug/spaceMovementDebug";
import {
  ENABLE_EXHIBIT_INK_OUTLINES,
  ENABLE_GALLERY_INK_OUTLINES,
  GLTF_DRACO_DECODER_PATH,
} from "../gallery/galleryConfig";
import { addExhibitInkOutline, disposeExhibitInkOutline } from "../gallery/galleryInkOutline.ts";
import { refreshStaticShadowMap } from "../gallery/galleryShadow.ts";
import { useGalleryReflections } from "../gallery/useGalleryReflections";
import { mountExhibitMaterials, sceneExhibitHoverIntensity } from "./exhibitMaterialOverrides.ts";
import { mountExhibitLight, readExhibitLight } from "./exhibitLight";
import lightUrl from "./exhibitLight.bin?url";
import { configureSceneExhibitShadows } from "./sceneExhibitShadows.ts";
import { accelerateExhibitRaycasts } from "./accelerateExhibitRaycasts.ts";
import { useRegisterExhibitInteractionTarget } from "./exhibitInteractionRegistry";
import { exhibitSelector, isSelectorExhibitActive, selectorExhibitSlot, SELECTOR_OPENING_CENTER, type SelectorFrame } from "../gallery/exhibitSelectorMotion";
import { selectorTransforms } from "../gallery/exhibitSelectorTransform";
import {
  approachDistance,
  bindSceneExhibitId,
  EXHIBIT_SNAP_MAX_FLOOR_DROP_M,
  isSceneExhibitInRange,
  resolveExhibitFloorSnap,
} from "./exhibitPlacement.ts";

const lightLoader = new THREE.FileLoader().setResponseType("arraybuffer");
useLoader.preload(lightLoader, lightUrl);

function applySceneScale(object: THREE.Object3D, scale: ExhibitSceneConfig["scale"]) {
  if (Array.isArray(scale)) object.scale.set(scale[0], scale[1], scale[2]);
  else object.scale.setScalar(scale);
}

function applyWorldRotation(object: THREE.Object3D, yawOffsetDeg: number) {
  const yaw = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0),
    THREE.MathUtils.degToRad(yawOffsetDeg),
  );
  object.quaternion.copy(yaw);
}

function resolveExhibitDistancePosition(sceneConfig: ExhibitSceneConfig) {
  return new THREE.Vector3(...sceneConfig.distanceCenter);
}

function DevSceneModelUrlCheck({ exhibit }: { exhibit: ExhibitManifestItem }) {
  useEffect(() => {
    if (!import.meta.env.DEV || !exhibit.scene) return;
    fetch(exhibit.scene.modelUrl, { method: "HEAD" }).then((response) => {
      if (!response.ok) {
        console.error(`Exhibit ${exhibit.exhibitId} SPACE model file is missing: ${exhibit.scene?.modelUrl}`);
      }
    });
  }, [exhibit]);

  return null;
}

class SceneExhibitErrorBoundary extends Component<
  { exhibitId: string; onFailed: (exhibitId: string) => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    if (import.meta.env.DEV) {
      console.error(`[ExhibitPlacement] failed to load ${this.props.exhibitId}`, error);
    }
    this.props.onFailed(this.props.exhibitId);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function SceneExhibitModel({
  exhibit,
  root,
  onReady,
}: {
  exhibit: ExhibitManifestItem;
  root: THREE.Object3D;
  onReady: (exhibitId: string) => void;
}) {
  const sceneConfig = exhibit.scene!;

  const slot = selectorExhibitSlot(exhibit.exhibitId);
  const applySelectorFrame = slot < 0 ? undefined : selectorTransforms[slot];
  const url = sceneConfig.modelUrl;
  const gltf = useGLTF(url, GLTF_DRACO_DECODER_PATH);
  const reflections = useGalleryReflections();
  const bytes = useLoader(lightLoader, lightUrl);
  const lighting = useMemo(() => readExhibitLight(bytes as ArrayBuffer), [bytes]);
  const placed = useMemo(() => {
    const object = gltf.scene.clone(true);
    if (applySelectorFrame) object.userData.onTurntable = true;
    const hoverIntensity = sceneExhibitHoverIntensity(exhibit.exhibitId);
    if (hoverIntensity !== undefined) object.userData.exhibitHoverIntensity ??= hoverIntensity;
    bindSceneExhibitId(object, exhibit.exhibitId);
    applySceneScale(object, sceneConfig.scale);
    applyWorldRotation(object, sceneConfig.placement.yawOffsetDeg);
    object.position.set(0, 0, 0);
    applySelectorFrame?.(object, exhibitSelector.getFrame());
    object.updateMatrixWorld(true);

    let floorName: string | null = null;
    if (sceneConfig.placement.snap === "floor") {
      try {
        const snap = resolveExhibitFloorSnap({
          root,
          anchorPosition: resolveExhibitDistancePosition(sceneConfig),
          exhibitObject: object,
          heightOffset: sceneConfig.placement.heightOffset,
        });
        object.position.copy(snap.position);
        floorName = snap.floorName;
      } catch (error) {
        if (import.meta.env.DEV) {
          console.error(`${exhibit.exhibitId} has no floor hit within ${EXHIBIT_SNAP_MAX_FLOOR_DROP_M}m`, error);
        }
      }
    }

    object.updateMatrixWorld(true);
    return { object, floorName };
  }, [applySelectorFrame, exhibit.exhibitId, gltf.scene, root, sceneConfig]);
  const selectable = useSyncExternalStore(exhibitSelector.subscribe, () =>
    isSelectorExhibitActive(exhibit.exhibitId, exhibitSelector.getSnapshot()),
  );
  useRegisterExhibitInteractionTarget(placed.object, selectable);
  useSightlines(slot < 0 ? placed.object : null);
  const applied = useRef<{ object?: THREE.Object3D; pose?: SelectorFrame }>({});
  const prepared = useRef<THREE.Object3D | null>(null);
  useFrame(({ camera, gl }) => {
    if (!applySelectorFrame) return;
    // The raised platform seals the well. Keep the parked models loaded, but
    // only draw them while the well is open or the visitor can see underneath.
    const state = exhibitSelector.getSnapshot();
    const [x, y, z] = SELECTOR_OPENING_CENTER;
    // Outside the well the slab occludes both parked arms. Preserve the
    // complete mechanism when looking down through the opening or from below.
    const overWell = camera.position.y < y || Math.max(Math.abs(camera.position.x - x),
      Math.abs(camera.position.z - z)) < 2.7 || camera.position.y > y + 2;
    const visible = state.slot === slot || (state.busy && (slot === state.target || overWell)) || camera.position.y < y;
    if (placed.object.visible !== visible) {
      placed.object.visible = visible;
      refreshStaticShadowMap(scene);
    }
    // The next arm is still below the floor for two seconds. Compile its
    // materials asynchronously before its first mesh enters the frustum.
    if (state.busy && slot === state.target && prepared.current !== placed.object) {
      prepared.current = placed.object;
      const restore = prepareGalleryMaterials(placed.object, camera.layers.mask);
      try {
        void gl.compileAsync(placed.object, camera, scene).catch(console.warn);
      } finally {
        restore();
      }
    }
    const pose = exhibitSelector.getFrame();
    if (applied.current.object === placed.object && applied.current.pose === pose) return;
    applySelectorFrame(placed.object, pose);
    applied.current.object = placed.object;
    applied.current.pose = pose;
  });

  const scene = useThree((state) => state.scene);

  useEffect(() => {
    publishSpaceExhibitPlacementDebug({
      timestamp: performance.now(),
      exhibitId: exhibit.exhibitId,
      placementMode: "world",
      variant: "space",
      mounted: true,
      floorName: placed.floorName,
    });
    onReady(exhibit.exhibitId);
  }, [exhibit.exhibitId, onReady, placed.floorName]);

  useLayoutEffect(() => {
    const releaseMaterials = mountExhibitMaterials(placed.object, exhibit.exhibitId, reflections);
    const releaseLight = mountExhibitLight(placed.object, exhibit.exhibitId, lighting);
    configureSceneExhibitShadows(placed.object);
    const releaseRaycasts = accelerateExhibitRaycasts(placed.object);
    // Setup must be replayable: React StrictMode rehearses effect cleanup/setup
    // without rerunning useMemo, so render-time shell creation would disappear.
    if (ENABLE_GALLERY_INK_OUTLINES && ENABLE_EXHIBIT_INK_OUTLINES) {
      addExhibitInkOutline(placed.object, gltf.scene);
    }
    // 展品 LOD 挂载/卸载会改变投影体集合：按需重渲一次静态阴影贴图。
    refreshStaticShadowMap(scene);
    return () => {
      releaseRaycasts();
      disposeExhibitInkOutline(placed.object);
      releaseLight();
      releaseMaterials();
      refreshStaticShadowMap(scene);
    };
  }, [exhibit.exhibitId, gltf.scene, lighting, placed.object, scene, reflections]);

  return <primitive object={placed.object} />;
}

function SceneExhibitController({
  exhibit,
  root,
  onReady,
  onDeferred,
}: {
  exhibit: ExhibitManifestItem;
  root: THREE.Object3D;
  onReady: (exhibitId: string) => void;
  onDeferred: (exhibitId: string) => void;
}) {
  const sceneConfig = exhibit.scene;
  const { camera } = useThree();
  const distancePosition = sceneConfig ? resolveExhibitDistancePosition(sceneConfig) : new THREE.Vector3();
  const [inRange, setInRange] = useState(() => {
    if (!sceneConfig) return false;
    const distance = camera.position.distanceTo(distancePosition);
    return distance <= approachDistance(camera.position, exhibit.exhibitId) && isSceneExhibitInRange(distance, sceneConfig.load);
  });
  const inRangeRef = useRef(inRange);

  useFrame(() => {
    if (!sceneConfig) return;
    const distance = camera.position.distanceTo(distancePosition);
    const next = (inRangeRef.current || distance <= approachDistance(camera.position, exhibit.exhibitId)) &&
      isSceneExhibitInRange(distance, sceneConfig.load);
    if (next === inRangeRef.current) return;
    inRangeRef.current = next;
    setInRange(next);
    publishSpaceExhibitPlacementDebug({
      timestamp: performance.now(),
      exhibitId: exhibit.exhibitId,
      placementMode: "world",
      variant: "space",
      mounted: next,
      floorName: null,
    });
  });

  useEffect(() => {
    if (!inRange) onDeferred(exhibit.exhibitId);
  }, [inRange, exhibit.exhibitId, onDeferred]);

  if (!sceneConfig || !inRange) return null;

  return (
    <>
      <DevSceneModelUrlCheck exhibit={exhibit} />
      <Suspense fallback={null}>
        <SceneExhibitModel
          key={exhibit.exhibitId}
          exhibit={exhibit}
          root={root}
          onReady={onReady}
        />
      </Suspense>
    </>
  );
}

export function ExhibitPlacement({
  root,
  enabled = true,
  exhibits,
  onExhibitReady,
  onExhibitFailed,
  onExhibitDeferred,
}: {
  root: THREE.Object3D;
  enabled?: boolean;
  exhibits: ExhibitManifestItem[] | null;
  onExhibitReady: (exhibitId: string) => void;
  onExhibitFailed: (exhibitId: string) => void;
  onExhibitDeferred: (exhibitId: string) => void;
}) {
  if (!enabled || !exhibits) return null;

  return (
    <>
      {exhibits.map((exhibit) => {
        const scene = exhibit.scene;
        if (!scene) return null;
        return (
          <SceneExhibitErrorBoundary
            key={exhibit.exhibitId}
            exhibitId={exhibit.exhibitId}
            onFailed={onExhibitFailed}
          >
            <SceneExhibitController
              exhibit={exhibit}
              root={root}
              onReady={onExhibitReady}
              onDeferred={onExhibitDeferred}
            />
          </SceneExhibitErrorBoundary>
        );
      })}
    </>
  );
}
