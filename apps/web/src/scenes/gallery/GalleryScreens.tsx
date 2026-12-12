import { useFrame } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import * as THREE from "three";
import { generatedExhibitLabels } from "../../generated/exhibitLabels.generated.ts";
import { publicAssetUrl } from "../../platform/publicAssets";
import { workCover } from "../../content/workCover";
import { readSpaceReducedMotionPreference } from "../../space/spaceMotionPolicy";
import { useRegisterExhibitInteractionTarget } from "../exhibits/exhibitInteractionRegistry";
import { LOWER_MASK } from "./galleryViewLayers";
import { HarbourModel } from "./HarbourModel";
import { galleryScreenLayout, PRINTING_SCREEN, type GalleryScreenLayout } from "./galleryScreenLayout";
import type { ExhibitManifestItem } from "../../exhibits/manifest";

function createPrint(panel: GalleryScreenLayout, title: string) {
  const canvas = document.createElement("canvas");
  const wide = panel.width > panel.height;
  const w = (canvas.width = wide ? 1440 : 640),
    h = (canvas.height = Math.round((w * panel.height) / panel.width));
  const ctx = canvas.getContext("2d")!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const accent = panel.id.startsWith("arch_") ? "#a4fae9" : "#ff926a";
  ctx.fillStyle = "#0c171d";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, w, 9);
  if (!wide) {
    ctx.font = "bold 25px monospace";
    ctx.fillText("SPACE  /  " + panel.number, 34, 68);
    ctx.textAlign = "right";
    ctx.fillText(panel.caption, w - 34, 68);
    ctx.textAlign = "left";
    ctx.fillStyle = "#f7f6ed";
    ctx.font = '700 60px "Microsoft YaHei", Arial, sans-serif';
    ctx.fillText(title, 32, h - 84, w - 64);
    ctx.fillStyle = accent;
    ctx.fillRect(32, h - 40, w - 64, 2);
    for (let j = 0; j < 23; j++) ctx.fillRect(w - 34 - j * 7, h - 53, 2, j % 5 ? 12 : 22);
  }
  const image = new Image();
  image.onload = () => {
    const height = wide ? h : h - 270,
      y = wide ? 0 : 104;
    const scale = Math.max(w / image.width, height / image.height);
    ctx.drawImage(
      image,
      (image.width - w / scale) / 2,
      (image.height - height / scale) / 2,
      w / scale,
      height / scale,
      0,
      y,
      w,
      height,
    );
    if (panel.id === "game_shenzhen_waters") {
      const shade = ctx.createLinearGradient(0, y, 0, y + height);
      shade.addColorStop(0, "rgba(4,22,32,0)");
      shade.addColorStop(0.39, "rgba(4,22,32,.35)");
      shade.addColorStop(0.77, "rgba(4,22,32,.94)");
      shade.addColorStop(1, "rgb(4,22,32)");
      ctx.fillStyle = shade;
      ctx.fillRect(0, y, w, height);
    }
    ctx.fillStyle = "rgba(10,26,36,.115)";
    for (let i = y; i < y + height; i += 4) ctx.fillRect(0, i, w, 1);
    texture.needsUpdate = true;
  };
  image.src = workCover(panel.id);
  return {
    texture,
    dispose() {
      image.onload = null;
      texture.dispose();
    },
  };
}

function Screen({
  panel,
  videoUrl,
  active,
}: {
  panel: GalleryScreenLayout;
  videoUrl?: string;
  active: boolean;
}) {
  const { i18n } = useTranslation();
  const title = generatedExhibitLabels[panel.id][i18n.resolvedLanguage === "zh" ? "zh" : "en"];
  const [target, setTarget] = useState<THREE.Group | null>(null);
  const material = useRef<THREE.MeshBasicMaterial>(null);
  const video = useRef<HTMLVideoElement | null>(null);
  const [near, setNear] = useState(false);
  const view = useMemo(() => new THREE.Vector3(), []);
  const towards = useMemo(() => new THREE.Vector3(), []);
  const loaded = useRef(false);
  const isPrinting = panel === PRINTING_SCREEN;
  const wide = panel.width > panel.height;
  useRegisterExhibitInteractionTarget(target);
  useFrame(({ camera }) => {
    const distance = camera.position.distanceToSquared(panel.position);
    if (!loaded.current && distance < (isPrinting ? 13 * 13 : wide ? 29 * 29 : 21 * 21)) {
      loaded.current = true;
      setNear(true);
    }
    const film = video.current;
    if (!film) return;
    const watch =
      distance < (isPrinting ? 7 * 7 : 16 * 16) &&
      !document.hidden &&
      active &&
      camera.position.y > panel.position.y - panel.height / 2 - 0.6 &&
      camera.getWorldDirection(view).dot(panel.direction) < -0.14 &&
      towards.subVectors(panel.position, camera.position).dot(view) > 0.37 * Math.sqrt(distance);
    if (watch && film.paused && !film.error)
      void film.play().catch((reason: unknown) => {
        // Turning away during the first frame pauses the element. It is
        // still playable next time the visitor looks at the screen.
        if (reason instanceof DOMException && reason.name === "AbortError") return;
        if (video.current === film) video.current = null;
      });
    else if (!watch && !film.paused) film.pause();
  });
  useEffect(() => {
    const surface = material.current;
    if (!near || !surface) return;
    const print = createPrint(panel, title);
    surface.color.set(0xffffff);
    surface.map = print.texture;
    surface.needsUpdate = true;
    let movie: THREE.VideoTexture | undefined;
    let clip: HTMLVideoElement | undefined;
    if (wide && videoUrl && !readSpaceReducedMotionPreference()) {
      const element = document.createElement("video");
      clip = element;
      video.current = clip;
      element.loop = true;
      element.muted = true;
      element.playsInline = true;
      element.preload = "none";
      element.onplaying = () => {
        if (movie) return;
        movie = new THREE.VideoTexture(element);
        movie.colorSpace = THREE.SRGBColorSpace;
        surface.map = movie;
        surface.needsUpdate = true;
      };
      element.src = videoUrl;
    }
    const pause = () => {
      if (document.hidden) clip?.pause();
    };
    document.addEventListener("visibilitychange", pause);
    return () => {
      document.removeEventListener("visibilitychange", pause);
      if (clip) {
        clip.onplaying = null;
        clip.pause();
        clip.removeAttribute("src");
        clip.load();
      }
      video.current = null;
      surface.map = null;
      movie?.dispose();
      print.dispose();
    };
  }, [near, panel, title, videoUrl, wide]);
  useEffect(() => {
    if (!active) video.current?.pause();
  }, [active]);
  const { width: w, height: h } = panel;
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
        exhibitMaxDistance: isPrinting ? 7 : wide ? 15 : 9,
      }}
    >
      <mesh layers-mask={mask}>
        <planeGeometry args={[w - 0.05, h - 0.05]} />
        <meshBasicMaterial color="#0e1c23" toneMapped={false} />
      </mesh>
      <mesh layers-mask={mask} position={[0, 0, 0.006]}>
        <planeGeometry args={[w - 0.095, h - 0.095]} />
        <meshBasicMaterial ref={material} color="#18282a" toneMapped={false} />
      </mesh>
      {near && panel.id === "game_shenzhen_waters" ? (
        <Suspense fallback={null}>
          <HarbourModel title={title} />
        </Suspense>
      ) : null}
      <mesh layers-mask={mask} position={[0, h / 2 - 0.024, 0.01]}>
        <planeGeometry args={[w - 0.06, 0.024]} />
        <meshBasicMaterial
          color={wide && !isPrinting ? [2, 0.32, 0.16] : [0.25, 1.65, 1.39]}
          toneMapped={false}
        />
      </mesh>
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
