import { useFrame, useLoader } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { ExhibitManifestItem } from "../../exhibits/manifest";
import { workVideoPoster } from "../../pages/works/workVideoPoster";
import { publicAssetUrl } from "../../platform/publicAssets";
import { readSpaceReducedMotionPreference } from "../../space/spaceMotionPolicy";
import { useRegisterExhibitInteractionTarget } from "../exhibits/exhibitInteractionRegistry";
import { PRINT_FINISH } from "./galleryPrintLayout";
import { printSurround } from "./printSurround";
import { LIVE_SCREEN, PRINTING_SCREEN, type GalleryScreenLayout } from "./galleryScreenLayout";

type ScreenProps = {
  panel: GalleryScreenLayout;
  videoUrl?: string;
  active: boolean;
};

function ScreenFace({ panel, videoUrl, active }: ScreenProps) {
  // Both posters are stills from the films. Use the decoded image directly
  // instead of drawing a second full-size canvas in the walking frame.
  const poster = useLoader(THREE.TextureLoader, workVideoPoster(panel.id)!);
  const cover = useMemo(() => {
    const photo = poster.clone();
    photo.colorSpace = THREE.SRGBColorSpace;
    return photo;
  }, [poster]);
  useEffect(() => () => cover.dispose(), [cover]);
  const [playing, setPlaying] = useState<HTMLVideoElement | null>(null);
  const video = useRef<HTMLVideoElement | null>(null);
  const view = useMemo(() => new THREE.Vector3(), []);
  const towards = useMemo(() => new THREE.Vector3(), []);
  const isPrinting = panel === PRINTING_SCREEN;
  useFrame(({ camera }) => {
    const film = video.current;
    if (!film) return;
    const distance = camera.position.distanceToSquared(panel.position);
    const watch =
      distance < (isPrinting ? 7 * 7 : 16 * 16) &&
      (isPrinting || (camera.position.z > 4.74 && camera.position.z < 21.5)) &&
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
    if (!videoUrl || readSpaceReducedMotionPreference()) return;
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
  }, [videoUrl]);
  useEffect(() => {
    if (!active) video.current?.pause();
  }, [active]);

  return (
    <mesh position={[0, 0, PRINT_FINISH.depth - 0.004]}>
      <planeGeometry args={[panel.width, panel.height]} />
      {playing ? (
        <meshBasicMaterial key="film" toneMapped={false}>
          <videoTexture attach="map" args={[playing]} colorSpace={THREE.SRGBColorSpace} />
        </meshBasicMaterial>
      ) : (
        <meshBasicMaterial key="print" toneMapped={false} map={cover} />
      )}
    </mesh>
  );
}

function Screen({ panel, videoUrl, active }: ScreenProps) {
  const [target, setTarget] = useState<THREE.Group | null>(null);
  const [near, setNear] = useState(false);
  const isPrinting = panel === PRINTING_SCREEN;
  useRegisterExhibitInteractionTarget(target, near);
  useFrame(({ camera }) => {
    if (near) return;
    const { x, y, z } = camera.position;
    if (
      isPrinting
        ? camera.position.distanceToSquared(panel.position) < 15 ** 2
        : x < 0 && z > 6 && y > 23 && y < 32.6
    )
      setNear(true);
  });
  const { width: w, height: h } = panel;
  // Decoding a film or changing interaction mode must not replace frame buffers
  // still referenced by the WebGPU render list.
  const frame = useMemo(
    () =>
      new THREE.ExtrudeGeometry(printSurround(w + 0.084, h + 0.084, w, h), {
        depth: PRINT_FINISH.depth,
        bevelEnabled: false,
      }),
    [w, h],
  );
  useEffect(() => () => frame.dispose(), [frame]);
  return (
    <group
      ref={setTarget}
      position={panel.position}
      rotation={[0, panel.angle, 0]}
      name={panel.id}
      userData={{
        exhibitId: panel.id,
        archiveScreen: !isPrinting,
        disableExhibitHoverHighlight: true,
        exhibitMaxDistance: isPrinting ? 7 : 15,
      }}
    >
      <mesh geometry={frame} receiveShadow>
        <meshStandardMaterial color={PRINT_FINISH.edge} roughness={0.64} metalness={0.07} />
      </mesh>
      {near && (
        <Suspense fallback={null}>
          <ScreenFace key={videoUrl ?? panel.id} panel={panel} videoUrl={videoUrl} active={active} />
        </Suspense>
      )}
    </group>
  );
}

export function GalleryScreens({
  exhibits,
  active,
}: {
  exhibits: ExhibitManifestItem[] | null;
  active: boolean;
}) {
  return (
    <>
      <Screen
        panel={PRINTING_SCREEN}
        active={active}
        videoUrl={publicAssetUrl("/exhibits/arch_3d_printing_architecture/video/assembly-loop.mp4")}
      />
      <Screen
        panel={LIVE_SCREEN}
        active={active}
        videoUrl={exhibits?.find((ex) => ex.exhibitId === LIVE_SCREEN.id)?.media?.videoUrl}
      />
    </>
  );
}
