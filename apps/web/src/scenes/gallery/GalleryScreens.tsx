import { useFrame, useLoader } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import * as THREE from "three";
import { generatedExhibitLabels } from "../../generated/exhibitLabels.generated.ts";
import { publicAssetUrl } from "../../platform/publicAssets";
import { workCover } from "../../content/workCover";
import { readSpaceReducedMotionPreference } from "../../space/spaceMotionPolicy";
import { useRegisterExhibitInteractionTarget } from "../exhibits/exhibitInteractionRegistry";
import { printSurround } from "./printSurround";
import { LOWER_MASK } from "./galleryViewLayers";
import { HarbourModel } from "./HarbourModel";
import { galleryScreenLayout, PRINTING_SCREEN, type GalleryScreenLayout } from "./galleryScreenLayout";
import type { ExhibitManifestItem } from "../../exhibits/manifest";

function createPrint(panel: GalleryScreenLayout, title: string, image: HTMLImageElement) {
  const canvas = document.createElement("canvas");
  const wide = panel.width > panel.height;
  const w = (canvas.width = wide ? 1440 : 640),
    h = (canvas.height = Math.round((w * panel.height) / panel.width));
  const ctx = canvas.getContext("2d")!;
  const accent = "#585247";
  ctx.fillStyle = "#f6f3eb";
  ctx.fillRect(0, 0, w, h);
  if (!wide) {
    ctx.font = "500 25px Arial, sans-serif";
    ctx.fillStyle = accent;
    ctx.fillText(panel.number, 38, 65);
    ctx.textAlign = "right";
    ctx.fillText(panel.caption, w - 38, 65);
    ctx.textAlign = "left";
    ctx.fillStyle = "#25231f";
    ctx.font = '600 54px "Microsoft YaHei", Arial, sans-serif';
    ctx.fillText(title, 36, h - 74, w - 72);
  }

  const height = wide ? h : h - 270,
    y = wide ? 0 : 104;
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
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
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
  useEffect(() => () => print.dispose(), [print]);
  const material = useRef<THREE.MeshBasicMaterial>(null);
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
    const surface = material.current;
    if (!surface || !wide || !videoUrl || readSpaceReducedMotionPreference()) return;
    let movie: THREE.VideoTexture | undefined;
    const clip = document.createElement("video");
    video.current = clip;
    clip.loop = true;
    clip.muted = true;
    clip.playsInline = true;
    clip.preload = "none";
    clip.onplaying = () => {
      if (movie) return;
      movie = new THREE.VideoTexture(clip);
      movie.colorSpace = THREE.SRGBColorSpace;
      surface.map = movie;
      surface.needsUpdate = true;
    };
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
      surface.map = print;
      surface.needsUpdate = true;
      movie?.dispose();
    };
  }, [print, videoUrl, wide]);
  useEffect(() => {
    if (!active) video.current?.pause();
  }, [active]);

  return (
    <mesh layers-mask={mask} position={[0, 0, 0.006]}>
      <planeGeometry args={[panel.width - 0.095, panel.height - 0.095]} />
      <meshBasicMaterial ref={material} map={print} toneMapped={false} />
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
  useFrame(({ camera }) => {
    if (!near && camera.position.distanceToSquared(panel.position) < preloadDistance ** 2) setNear(true);
  });
  const { width: w, height: h } = panel;
  const frame = useMemo(() => printSurround(w - 0.05, h - 0.05, w - 0.095, h - 0.095), [w, h]);
  const mask = panel.position.y < 18 ? LOWER_MASK : 1;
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
        <meshBasicMaterial color="#39352f" toneMapped={false} />
      </mesh>
      {near && (
        <Suspense fallback={null}>
          <ScreenFace panel={panel} title={title} videoUrl={videoUrl} active={active} mask={mask} />
        </Suspense>
      )}
      {near && panel.id === "game_shenzhen_waters" ? (
        <Suspense fallback={null}>
          <HarbourModel title={title} />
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
