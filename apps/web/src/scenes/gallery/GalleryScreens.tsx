import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { StudyModel } from "./GamePlinth";
import { preloadStudy } from "./studyAssets";
import { useFrame, useLoader } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import * as THREE from "three";
import { generatedExhibitLabels } from "../../generated/exhibitLabels.generated.ts";
import { publicAssetUrl } from "../../platform/publicAssets";
import { workCover } from "../../content/workCover";
import { readSpaceReducedMotionPreference } from "../../space/spaceMotionPolicy";
import { useRegisterExhibitInteractionTarget } from "../exhibits/exhibitInteractionRegistry";
import { PRINT_FINISH } from "./galleryPrintLayout";
import { printSurround } from "./printSurround";
import { HarbourModel } from "./HarbourModel";
import {
  gamePlinths,
  gameCaseCentre,
  isGameWork,
  galleryScreenLayout,
  PRINTING_SCREEN,
  type GalleryScreenLayout,
} from "./galleryScreenLayout";
import type { ExhibitManifestItem } from "../../exhibits/manifest";

function createPrint(panel: GalleryScreenLayout, title: string, image: HTMLImageElement) {
  const canvas = document.createElement("canvas");
  const wide = panel.width > panel.height;
  const w = (canvas.width = wide ? 1440 : 640),
    h = (canvas.height = Math.round((w * panel.height) / panel.width));
  const ctx = canvas.getContext("2d")!;
  const accent = "#44494b";
  ctx.fillStyle = PRINT_FINISH.mat;
  ctx.fillRect(0, 0, w, h);
  if (!wide) {
    ctx.font = '600 40px "Microsoft YaHei", Arial, sans-serif';
    ctx.fillStyle = "#252a2c";
    ctx.fillText(title, 35, 78, w - 230);
    ctx.textAlign = "right";
    ctx.font = "500 22px Arial, sans-serif";
    ctx.fillStyle = accent;
    ctx.fillText(panel.caption, w - 36, 76, 152);
  }
  const height = wide ? h : Math.round(h * (panel.id === "game_detective_study" ? 0.302 : 0.353)),
    y = wide ? 0 : 114;
  const width = wide ? w : w - 72;
  const scale = Math.max(width / image.width, height / image.height);
  ctx.drawImage(
    image,
    (image.width - width / scale) / 2,
    (image.height - height / scale) / 2,
    width / scale,
    height / scale,
    (w - width) / 2,
    y,
    width,
    height,
  );
  return canvas;
}

type ScreenProps = {
  panel: GalleryScreenLayout;
  videoUrl?: string;
  active: boolean;
};

function ScreenFace({ panel, title, videoUrl, active, mask }: ScreenProps & { title: string; mask: number }) {
  // Decode the cover before building the print. On the first view the WebGPU
  // renderer must see the finished canvas, including its photographic layer.
  const cover = useLoader(THREE.TextureLoader, workCover(panel.id));
  const print = useMemo(
    () => createPrint(panel, title, cover.image as HTMLImageElement),
    [panel, title, cover],
  );
  // The renderer must retire each texture with its material. Replaying a
  // React effect must not dispose a canvas referenced by a queued GPU pass.
  const [playing, setPlaying] = useState<HTMLVideoElement | null>(null);
  const video = useRef<HTMLVideoElement | null>(null);
  const view = useMemo(() => new THREE.Vector3(), []);
  const towards = useMemo(() => new THREE.Vector3(), []);
  const isPrinting = panel === PRINTING_SCREEN;
  const wide = panel.width > panel.height;
  useFrame(({ camera }) => {
    const film = video.current;
    if (!film) return;
    const distance = camera.position.distanceToSquared(panel.position);
    const watch =
      distance < (isPrinting ? 7 * 7 : 16 * 16) &&
      !document.hidden &&
      active &&
      camera.position.y > panel.position.y - panel.height / 2 - 0.6 &&
      camera.position.y < panel.position.y + panel.height / 2 + 1 &&
      camera.getWorldDirection(view).dot(panel.direction) < -0.14 &&
      towards.subVectors(panel.position, camera.position).dot(view) > 0.37 * Math.sqrt(distance);
    if (watch && film.paused && !film.error)
      void film.play().catch((reason: unknown) => {
        // Turning away during the first frame pauses the clip. It is
        // still playable next time the visitor looks at the screen.
        if (reason instanceof DOMException && reason.name === "AbortError") return;
        if (video.current === film) video.current = null;
      });
    else if (!watch && !film.paused) film.pause();
  });
  useEffect(() => {
    if (!wide || !videoUrl || readSpaceReducedMotionPreference()) return;
    const clip = document.createElement("video");
    video.current = clip;
    clip.loop = true;
    clip.muted = true;
    clip.playsInline = true;
    clip.preload = "none";
    clip.onplaying = () => setPlaying(clip);
    clip.src = videoUrl;
    const pause = () => {
      if (document.hidden) clip.pause();
    };
    document.addEventListener("visibilitychange", pause);
    return () => {
      document.removeEventListener("visibilitychange", pause);
      clip.onplaying = null;
      clip.pause();
      clip.removeAttribute("src");
      clip.load();
      video.current = null;
    };
  }, [videoUrl, wide]);
  useEffect(() => {
    if (!active) video.current?.pause();
  }, [active]);

  return (
    <mesh layers-mask={mask} position={[0, 0, 0.006]}>
      <planeGeometry args={[panel.width - 0.095, panel.height - 0.095]} />
      {playing ? (
        <meshBasicMaterial key="film" toneMapped={false}>
          <videoTexture attach="map" args={[playing]} colorSpace={THREE.SRGBColorSpace} />
        </meshBasicMaterial>
      ) : (
        <meshBasicMaterial key="print" toneMapped={false}>
          <canvasTexture attach="map" args={[print]} anisotropy={4} colorSpace={THREE.SRGBColorSpace} />
        </meshBasicMaterial>
      )}
    </mesh>
  );
}

function Screen({ panel, videoUrl, active }: ScreenProps) {
  const { i18n } = useTranslation();
  const title = generatedExhibitLabels[panel.id][i18n.resolvedLanguage === "zh" ? "zh" : "en"];
  const [target, setTarget] = useState<THREE.Group | null>(null);
  const [near, setNear] = useState(false);
  const isPrinting = panel === PRINTING_SCREEN;
  const wide = panel.width > panel.height;
  useRegisterExhibitInteractionTarget(target);
  const preloadDistance = isPrinting ? 13 : wide ? 29 : 21;
  const [studyVisible, setStudyVisible] = useState(false);
  useFrame(({ camera }) => {
    if (!near && camera.position.distanceToSquared(panel.position) < preloadDistance ** 2) setNear(true);
    if (panel.id === "game_detective_study") {
      const show =
        camera.position.y > 19.1 &&
        camera.position.y < 25 &&
        camera.position.distanceToSquared(panel.position) < (studyVisible ? 14 : 12) ** 2;
      if (show !== studyVisible) {
        if (show) preloadStudy();
        setStudyVisible(show);
      }
    }
  });
  const { width: w, height: h } = panel;
  const frame = useMemo(() => printSurround(w - 0.05, h - 0.05, w - 0.095, h - 0.095), [w, h]);
  const mask = 1;
  return (
    <group
      ref={setTarget}
      position={panel.position}
      rotation={[0, panel.angle, 0]}
      name={panel.caption}
      userData={{
        exhibitId: panel.id,
        archiveScreen: !isPrinting,
        disableExhibitHoverHighlight: true,
        exhibitMaxDistance: isPrinting ? 7 : wide ? 15 : 9,
      }}
    >
      <mesh layers-mask={mask}>
        <shapeGeometry args={[frame]} />
        <meshBasicMaterial color={PRINT_FINISH.edge} toneMapped={false} />
      </mesh>
      {near && (
        <Suspense fallback={null}>
          <ScreenFace
            key={videoUrl ?? panel.id}
            panel={panel}
            title={title}
            videoUrl={videoUrl}
            active={active}
            mask={mask}
          />
        </Suspense>
      )}
      {studyVisible && (
        <Suspense fallback={null}>
          <StudyModel />
        </Suspense>
      )}
      {near && panel.id === "game_shenzhen_waters" ? (
        <Suspense fallback={null}>
          <HarbourModel />
        </Suspense>
      ) : null}
    </group>
  );
}

export function GalleryScreens({
  root,
  exhibits,
  active,
}: {
  root: THREE.Object3D;
  exhibits: ExhibitManifestItem[] | null;
  active: boolean;
}) {
  const panels = useMemo(() => galleryScreenLayout(root), [root]);
  return (
    <>
      <Screen
        panel={PRINTING_SCREEN}
        active={active}
        videoUrl={publicAssetUrl("/exhibits/arch_3d_printing_architecture/video/assembly-loop.mp4")}
      />
      <RigidBody type="fixed" colliders={false}>
        {panels.map((panel) => {
          if (!isGameWork(panel.id)) return null;
          const { width, height, depth } = gamePlinths[panel.id];
          const offset = gameCaseCentre(panel.id);
          const centre = panel.position.clone().addScaledVector(panel.direction, offset.z);
          centre.y += offset.y;
          return (
            <CuboidCollider
              key={panel.id}
              name={panel.id}
              position={centre.toArray()}
              rotation={[0, panel.angle, 0]}
              args={[width / 2, height / 2, depth / 2]}
            />
          );
        })}
      </RigidBody>
      {panels.map((panel) => (
        <Screen
          key={panel.id}
          panel={panel}
          active={active}
          videoUrl={exhibits?.find((ex) => ex.exhibitId === panel.id)?.media?.videoUrl}
        />
      ))}
    </>
  );
}
