import { useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import * as THREE from "three";
import { fitProjectorImageToScreen } from "./projectorLayout.ts";
import { useAudioDirector } from "../../audio/useAudioDirector";
import { buildProjectorSlides, buildExhibitProjectorSlides, type ProjectorReadout, type ProjectorSlide, type ProjectorSlideCommand } from "./projectorSlides";
import type { ExhibitManifestItem } from "../../exhibits/manifest";
import { generatedExhibitLabels } from "../../generated/exhibitLabels.generated";
import { exhibitSelector, SELECTOR_EXHIBIT_IDS } from "../gallery/exhibitSelectorMotion";
import { useProjectorSlideshow } from "./useProjectorSlideshow";
import type { ProjectorFrame } from "./projectorTransition";
import { useRegisterExhibitInteractionTarget } from "../exhibits/exhibitInteractionRegistry";
import { spaceExplorationStore } from "../../space/quests/spaceQuests";

const PROJECTOR_SCREEN_NODE_NAME = "EXHIBITS_Projector_001";
const PROJECTOR_SCREEN_FRONT_OFFSET = 0.055;
const PROJECTOR_SCANLINE_FRONT_OFFSET = 0.006;
const PROJECTOR_SCREEN_WIDTH_RATIO = 0.84;
const PROJECTOR_SCREEN_HEIGHT_RATIO = 0.72;
const PROJECTOR_SCREEN_OPACITY = 0.88;
const PROJECTOR_INTERACTION_DISTANCE = 25;
const PROJECTOR_SCANLINE_OPACITY = 0.34;

type ProjectorLayout = {
  screenPosition: [number, number, number];
  screenSize: [number, number];
};

function isMesh(object: THREE.Object3D): object is THREE.Mesh {
  return (object as THREE.Mesh).isMesh === true;
}

function findProjectorScreen(root: THREE.Object3D): THREE.Mesh | null {
  let screen: THREE.Mesh | null = null;
  root.traverse((object) => {
    if (screen || !isMesh(object)) return;
    if (object.name === PROJECTOR_SCREEN_NODE_NAME) screen = object;
  });
  return screen;
}

function markProjectorScreen(screen: THREE.Mesh) {
  const { interactionKind, exhibitMaxDistance } = screen.userData;
  screen.userData.interactionKind = "projector";
  screen.userData.exhibitMaxDistance = PROJECTOR_INTERACTION_DISTANCE;
  return () => {
    if (interactionKind === undefined) delete screen.userData.interactionKind;
    else screen.userData.interactionKind = interactionKind;
    if (exhibitMaxDistance === undefined) delete screen.userData.exhibitMaxDistance;
    else screen.userData.exhibitMaxDistance = exhibitMaxDistance;
  };
}

function resolveProjectorLayout(screen: THREE.Mesh): ProjectorLayout {
  screen.updateWorldMatrix(true, false);
  const box = new THREE.Box3().setFromObject(screen);
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(size);

  const screenWidth = size.x * PROJECTOR_SCREEN_WIDTH_RATIO;
  const screenHeight = size.y * PROJECTOR_SCREEN_HEIGHT_RATIO;
  const screenZ = box.min.z - PROJECTOR_SCREEN_FRONT_OFFSET;
  const screenPosition = new THREE.Vector3(center.x, center.y + 0.05, screenZ);

  return {
    screenPosition: screenPosition.toArray(),
    screenSize: [screenWidth, screenHeight],
  };
}

function disableProjectorRaycast() {}

function createProjectorScanlineTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 8;
  canvas.height = 256;
  const context = canvas.getContext("2d");

  if (context) {
    for (let y = 0; y < canvas.height; y += 5) {
      context.fillStyle = "rgba(0, 0, 0, 0.72)";
      context.fillRect(0, y, canvas.width, 1);
      context.fillStyle = "rgba(255, 255, 255, 0.08)";
      context.fillRect(0, y + 2, canvas.width, 1);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

export function SpaceProjectorInstallation({
  root,
  exhibits,
  interactive,
  command,
  onReadout,
}: {
  root: THREE.Object3D;
  exhibits: ExhibitManifestItem[] | null;
  interactive: boolean;
  command: ProjectorSlideCommand | null;
  onReadout: (readout: ProjectorReadout | null) => void;
}) {
  const audio = useAudioDirector();
  const screen = useMemo(() => findProjectorScreen(root), [root]);
  const layout = useMemo(() => (screen ? resolveProjectorLayout(screen) : null), [screen]);
  const slot = useSyncExternalStore(exhibitSelector.subscribe, exhibitSelector.getPresentedSlot);
  const id = slot === null ? null : SELECTOR_EXHIBIT_IDS[slot];
  const selected = exhibits?.find(item => item.exhibitId === id);
  const slides = useMemo(() => [
    ...(selected && id ? buildExhibitProjectorSlides(selected, generatedExhibitLabels[id]) : []),
    ...buildProjectorSlides(),
  ], [id, selected]);
  const projection = useRef<THREE.Group>(null);
  const image = useRef<THREE.MeshBasicMaterial>(null);
  const scanlines = useRef<THREE.MeshBasicMaterial>(null);
  const fittedSize = useRef<[number, number]>([1, 1]);
  const mounted = Boolean(layout && slides.length > 0);
  const canControl = mounted && interactive && slides.length > 1;

  useLayoutEffect(() => {
    const material = scanlines.current;
    if (!mounted || !material) return;
    const texture = createProjectorScanlineTexture();
    material.map = texture;
    material.needsUpdate = true;
    return () => {
      material.map = null;
      texture.dispose();
    };
  }, [mounted]);

  useLayoutEffect(() => {
    if (screen && canControl) return markProjectorScreen(screen);
  }, [screen, canControl]);

  const view = useMemo(() => {
    if (!layout) return null;
    return {
      present(slide: ProjectorSlide, texture: THREE.Texture, changed: boolean) {
        if (!image.current || !projection.current) return;
        image.current.needsUpdate = image.current.map === null;
        image.current.map = texture;
        const decoded = texture.image as HTMLImageElement | HTMLCanvasElement;
        fittedSize.current = fitProjectorImageToScreen({
          imageWidth: decoded.width,
          imageHeight: decoded.height,
          screenWidth: layout.screenSize[0],
          screenHeight: layout.screenSize[1],
        });
        projection.current.scale.set(...fittedSize.current, 1);
        projection.current.visible = true;
        onReadout({ caption: slide.caption });
        if (changed) {
          spaceExplorationStore.dispatch(
            { type: "projector-slide-changed", slideId: slide.imageUrl },
            Date.now(),
          );
        }
      },
      draw(frame: ProjectorFrame) {
        const ink = scanlines.current;
        const picture = image.current;
        const surface = projection.current;
        if (!ink || !picture || !surface) return;
        surface.visible = picture.map !== null && frame.opacity > 0;
        surface.scale.set(fittedSize.current[0], fittedSize.current[1] * frame.height, 1);
        picture.opacity = PROJECTOR_SCREEN_OPACITY * frame.opacity;
        ink.opacity = PROJECTOR_SCANLINE_OPACITY * frame.opacity;
      },
      clear() {
        onReadout(null);
        if (image.current) image.current.map = null;
        if (projection.current) projection.current.visible = false;
      },
      playSound: () => audio.playExhibitCue({ kind: "projector" }),
      stopSound: () => audio.stopExhibitCue("projector"),
    };
  }, [audio, layout, onReadout]);

  useRegisterExhibitInteractionTarget(screen, canControl);
  useProjectorSlideshow(slides, command, canControl, view);

  if (!layout || !mounted) return null;
  return (
    <group position={layout.screenPosition}>
      <group ref={projection} visible={false}>
        <mesh name="PROJECTOR_WALL_IMAGE" renderOrder={8} raycast={disableProjectorRaycast}>
          <planeGeometry />
          <meshBasicMaterial
            ref={image}
            color="#ffffff"
            transparent
            opacity={PROJECTOR_SCREEN_OPACITY}
            depthTest
            depthWrite={false}
            toneMapped={false}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh
          name="PROJECTOR_WALL_SCANLINES"
          position={[0, 0, -PROJECTOR_SCANLINE_FRONT_OFFSET]}
          renderOrder={9}
          raycast={disableProjectorRaycast}
        >
          <planeGeometry />
          <meshBasicMaterial
            ref={scanlines}
            color="#111111"
            transparent
            opacity={PROJECTOR_SCANLINE_OPACITY}
            depthTest
            depthWrite={false}
            toneMapped={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>
    </group>
  );
}
