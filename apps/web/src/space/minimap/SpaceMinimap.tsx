import {
  Component,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import * as THREE from "three";
import { usePageLanguage } from "../../scroll/usePageLanguage";
import { useGLTF } from "@react-three/drei";
import type { WebGPURenderer } from "three/webgpu";
import { createWebGPURenderer } from "../../rendering/createWebGPURenderer";
import { GALLERY_GLB_URL, GLTF_DRACO_DECODER_PATH } from "../../scenes/gallery/galleryConfig";
import { mountMapAfterCommit } from "./mapMount";
import { buildWalkLayer } from "./walkLayer.ts";
import type { SpacePlayerPose } from "../spaceDailyResume";
import palette from "../../scenes/exhibits/homeAliveFinishes.json" with { type: "json" };
import {
  dampSpaceMinimapAngleRad,
  fitSpaceMinimapCamera,
  minimapBasePercent,
  resolveSpaceMinimapElevationRad,
  SPACE_MINIMAP_AZIMUTH_LAMBDA,
  spaceMinimapAzimuthForYaw,
} from "./minimapCamera";
import {
  buildSpaceHologramModel,
  buildSpaceMinimapModel,
  computeSpaceArchitectureBounds,
  createSpaceMinimapWorldMapper,
  SPACE_MINIMAP_GLB_URL,
  SPACE_MINIMAP_GLB_WORLD_ALIGNED,
  SPACE_MINIMAP_SOURCE,
} from "./minimapModel";
import { resolveSpaceMinimapFloorAt } from "./minimapFloorDetect";
import {
  createGalleryLocationTracker,
  galleryLocationName,
  locationForMinimapPiece,
  type GalleryLocation,
} from "./galleryWayfinding";

// Geometry follows the view. The position mark moves independently, so
// a straight walk never redraws a stationary building.
const FLOOR_SAMPLE_INTERVAL_MS = 1000 / 20;
const SPACE_MINIMAP_MAX_DPR = 1.5;
const SPACE_MINIMAP_LAYER_OPACITY = {
  floor: 0.165,
  wall: 0.062,
  other: 0.09,
} as const;
const SPACE_MINIMAP_STAIR_DEFAULT_OPACITY = 0.068;
const SPACE_MINIMAP_PIECE_HIGHLIGHT = { color: palette.finishes.blue.color, opacity: 0.94 } as const;
const SPACE_MINIMAP_HIGHLIGHT_IN_MS = 260;
const SPACE_MINIMAP_HIGHLIGHT_OUT_MS = 420;

function easeOutBack(t: number) {
  const c = 1.35;
  const u = t - 1;
  return 1 + (c + 1) * u * u * u + c * u * u;
}

function easeInOutCubic(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

class SpaceMinimapErrorBoundary extends Component<
  { children: ReactNode; onFailed: () => void },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    if (import.meta.env.DEV) console.warn("[SpaceMinimap] map disabled:", error);
    this.props.onFailed();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function SpaceMinimapCanvas({
  poseRef,
  active,
  onFailed,
}: {
  poseRef: RefObject<SpacePlayerPose | null>;
  active: boolean;
  onFailed: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const visitorRef = useRef<HTMLSpanElement | null>(null);
  const [location, setLocation] = useState<GalleryLocation | null>(null);
  const language = usePageLanguage();
  const galleryGltf = useGLTF(GALLERY_GLB_URL, GLTF_DRACO_DECODER_PATH);
  const holoGltf = useGLTF(SPACE_MINIMAP_GLB_URL, false);
  const activeRef = useRef(active);
  const syncMap = useRef<(() => void) | null>(null);
  useEffect(() => {
    activeRef.current = active;
    syncMap.current?.();
  }, [active]);

  const mountMap = useCallback(() => {
    const canvas = canvasRef.current;
    const visitor = visitorRef.current;
    if (!canvas || !visitor) return;

    const model =
      SPACE_MINIMAP_SOURCE === "hologram"
        ? buildSpaceHologramModel(holoGltf.scene)
        : buildSpaceMinimapModel(galleryGltf.scene);
    if (!model) {
      if (import.meta.env.DEV)
        console.warn("[SpaceMinimap] no map geometry from source:", SPACE_MINIMAP_SOURCE);
      onFailed();
      return;
    }
    // 玩家点坐标:strip 路径与生成的 GLB 都在世界坐标系,直接用 pose;
    // 仅当 GLB 为局部归一坐标时才需要世界盒映射。
    const worldBounds =
      SPACE_MINIMAP_SOURCE === "hologram" && !SPACE_MINIMAP_GLB_WORLD_ALIGNED
        ? computeSpaceArchitectureBounds(galleryGltf.scene)
        : null;
    const mapWorldPose = worldBounds
      ? createSpaceMinimapWorldMapper(worldBounds, model.center, model.radius)
      : null;

    const scene = new THREE.Scene();
    scene.name = "space_minimap_scene";

    const layerMaterials: THREE.MeshBasicMaterial[] = [];
    const inkColor = new THREE.Color("#ffffff");
    const walk = buildWalkLayer(
      model.floorPieces,
      inkColor,
      SPACE_MINIMAP_LAYER_OPACITY.floor,
      SPACE_MINIMAP_STAIR_DEFAULT_OPACITY,
    );
    const pieceEntries = walk.entries;
    const floorMaterial = new THREE.MeshBasicMaterial({
      name: "space_minimap_walk",
      vertexColors: true,
      toneMapped: false,
      transparent: true,
      depthWrite: false,
    });
    const floorLayer = new THREE.Mesh(walk.geometry, floorMaterial);
    floorLayer.renderOrder = 1;
    floorLayer.raycast = () => null;
    scene.add(floorLayer);
    layerMaterials.push(floorMaterial);
    for (const layer of ["wall", "other"] as const) {
      const geometry = layer === "wall" ? model.wallGeometry : model.otherGeometry;
      if (!geometry) continue;
      const material = new THREE.MeshBasicMaterial({
        name: `space_minimap_holo_${layer}`,
        color: inkColor,
        toneMapped: false,
        transparent: true,
        opacity: SPACE_MINIMAP_LAYER_OPACITY[layer],
        depthWrite: false,
      });
      layerMaterials.push(material);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.renderOrder = 1;
      mesh.raycast = () => null;
      scene.add(mesh);
    }

    if (model.inkGeometry) {
      // Draw the architectural silhouette without covering the active storey.
      const inkMaterial = new THREE.MeshBasicMaterial({
        name: "space_minimap_ink",
        color: "#52657c",
        toneMapped: false,
        side: THREE.BackSide,
        transparent: true,
        opacity: 0.2,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      });
      layerMaterials.push(inkMaterial);
      const inkMesh = new THREE.Mesh(model.inkGeometry, inkMaterial);
      inkMesh.renderOrder = 2;
      inkMesh.raycast = () => null;
      scene.add(inkMesh);
    }

    const camera = new THREE.OrthographicCamera();

    // 站立面高亮状态机:点亮 easeOutBack 微回弹,熄灭 easeInOutCubic 缓收。
    type PieceTween = {
      fromOpacity: number;
      toOpacity: number;
      fromColor: THREE.Color;
      toColor: THREE.Color;
      startMs: number;
      durationMs: number;
      ease: (t: number) => number;
    };
    const pieceTweens = new Map<string, PieceTween>();
    let currentPieceName: string | null = null;
    const highlightColor = new THREE.Color(SPACE_MINIMAP_PIECE_HIGHLIGHT.color);

    const retargetPiece = (
      entry: (typeof pieceEntries)[number],
      target: "highlight" | "default",
      nowMs: number,
    ) => {
      const toOpacity =
        target === "highlight"
          ? SPACE_MINIMAP_PIECE_HIGHLIGHT.opacity
          : entry.kind === "stair"
            ? SPACE_MINIMAP_STAIR_DEFAULT_OPACITY
            : SPACE_MINIMAP_LAYER_OPACITY.floor;
      const toColor = target === "highlight" ? highlightColor : inkColor;
      pieceTweens.set(entry.name, {
        fromOpacity: entry.opacity,
        toOpacity,
        fromColor: entry.color.clone(),
        toColor: toColor.clone(),
        startMs: nowMs,
        durationMs: target === "highlight" ? SPACE_MINIMAP_HIGHLIGHT_IN_MS : SPACE_MINIMAP_HIGHLIGHT_OUT_MS,
        ease: target === "highlight" ? easeOutBack : easeInOutCubic,
      });
    };

    const pieceByName = new Map(pieceEntries.map((entry) => [entry.name, entry]));
    const updateLocation = createGalleryLocationTracker(setLocation);
    let renderer: WebGPURenderer | null = null;
    let disposed = false;
    let rafId = 0;
    let lastDampMs: number | null = null;
    let azimuthRad: number | null = null;
    let elevationRad: number | null = null;
    let viewportAspect = 1;
    let nextCaptionLayout = 0;
    let lastMapBase = 0;
    let viewportDirty = true;
    let floorDirty = true;
    let nextFloorSample = 0;
    const dotTarget = new THREE.Vector3();
    const previousPoint = new THREE.Vector3(Infinity, Infinity, Infinity);
    let viewportWidth = 1, viewportHeight = 1, viewportDpr = 0;
    const resize = (w: number, h: number) => {
      if (!renderer) return;
      const width = Math.max(Math.round(w), 1);
      const height = Math.max(Math.round(h), 1);
      const ratio = Math.min(window.devicePixelRatio || 1, SPACE_MINIMAP_MAX_DPR);
      if (viewportWidth === width && viewportHeight === height && viewportDpr === ratio) return;
      viewportWidth = width;
      viewportHeight = height;
      viewportDpr = ratio;
      viewportAspect = width / height;
      renderer.setDrawingBufferSize(width, height, ratio);
      viewportDirty = true;
    };
    const resizeObserver = new ResizeObserver(([entry]) => {
      if (entry) resize(entry.contentRect.width, entry.contentRect.height);
    });

    createWebGPURenderer({ canvas, alpha: true })
      .then((resolved) => {
        if (disposed) {
          resolved.dispose();
          return;
        }
        renderer = resolved;
        renderer.setClearColor(0x000000, 0);
        resize(canvas.clientWidth, canvas.clientHeight);
        resizeObserver.observe(canvas);
        // Prepare the map's own GPU passes behind the entrance cover. The
        // walking loop still starts only when the visitor crosses the doorway.
        if (!activeRef.current && !document.hidden) {
          fitSpaceMinimapCamera(camera, model.center, model.radius, 0, viewportAspect, resolveSpaceMinimapElevationRad(0));
          renderer.render(scene, camera);
        }
        synchronize();
      })
      .catch((error: unknown) => {
        if (disposed) return;
        if (import.meta.env.DEV) console.warn("[SpaceMinimap] renderer unavailable:", error);
        onFailed();
      });

    const renderFrame = (nowMs: number) => {
      rafId = 0;
      if (!activeRef.current || !renderer || document.hidden) {
        lastDampMs = null;
        return;
      }
      rafId = window.requestAnimationFrame(renderFrame);

      const pose = poseRef.current;
      const targetAzimuth = spaceMinimapAzimuthForYaw(pose?.yawRad ?? 0);
      const targetElevation = resolveSpaceMinimapElevationRad(pose?.pitchRad ?? 0);
      const firstFrame = lastDampMs === null;
      const dampDtSec = lastDampMs === null ? 0 : Math.min((nowMs - lastDampMs) / 1000, 0.1);
      lastDampMs = nowMs;
      const previousAzimuth = azimuthRad;
      const previousElevation = elevationRad;
      if (azimuthRad === null || elevationRad === null || firstFrame) {
        azimuthRad = targetAzimuth;
        elevationRad = targetElevation;
      } else {
        azimuthRad = dampSpaceMinimapAngleRad(
          azimuthRad,
          targetAzimuth,
          SPACE_MINIMAP_AZIMUTH_LAMBDA,
          dampDtSec,
        );
        elevationRad = dampSpaceMinimapAngleRad(
          elevationRad,
          targetElevation,
          SPACE_MINIMAP_AZIMUTH_LAMBDA,
          dampDtSec,
        );
      }

      let redraw =
        firstFrame || viewportDirty || previousAzimuth !== azimuthRad || previousElevation !== elevationRad;
      if (redraw) {
        fitSpaceMinimapCamera(camera, model.center, model.radius, azimuthRad, viewportAspect, elevationRad);
        viewportDirty = false;
      }
      // Keep the caption just below the rotating silhouette. Sample the cached
      // bounds at 5 Hz and ignore sub-percent drift while the camera settles.
      if (nowMs >= nextCaptionLayout) {
        nextCaptionLayout = nowMs + 200;
        const base = minimapBasePercent(
          model.floorPieces,
          model.center,
          camera.top,
          azimuthRad,
          elevationRad,
        );
        if (Math.abs(base - lastMapBase) > 1) {
          canvas.parentElement?.style.setProperty("--space-minimap-base", `${base}%`);
          lastMapBase = base;
        }
      }

      const point = pose ? (mapWorldPose ? mapWorldPose(pose.position) : pose.position) : null;
      if (point) {
        dotTarget.set(point[0], point[1] + 0.28, point[2]);
        if (redraw || dotTarget.distanceToSquared(previousPoint) > 0.00001) {
          if (redraw) camera.updateMatrixWorld();
          if (dotTarget.distanceToSquared(previousPoint) > 0.00001) floorDirty = true;
          previousPoint.copy(dotTarget);
          dotTarget.project(camera);
          visitor.style.transform =
            "translate3d(" +
            ((dotTarget.x + 1) * 0.5 * viewportWidth).toFixed(2) +
            "px," +
            ((1 - dotTarget.y) * 0.5 * viewportHeight).toFixed(2) +
            "px,0)";
          visitor.hidden = false;
        }
      } else if (!visitor.hidden) {
        visitor.hidden = true;
        previousPoint.set(Infinity, Infinity, Infinity);
        floorDirty = true;
      }

      // Floor queries and the location label can run more slowly than the rotating model.
      if (nowMs >= nextFloorSample) {
        nextFloorSample = nowMs + FLOOR_SAMPLE_INTERVAL_MS;
        if (floorDirty) {
          const name = point ? resolveSpaceMinimapFloorAt(model.floorPieces, point) : null;
          if (name !== currentPieceName) {
            const previous = currentPieceName ? pieceByName.get(currentPieceName) : null;
            const next = name ? pieceByName.get(name) : null;
            if (previous) retargetPiece(previous, "default", nowMs);
            if (next) retargetPiece(next, "highlight", nowMs);
            currentPieceName = name;
            redraw = true;
          }
          floorDirty = false;
        }
        const surface = currentPieceName ? locationForMinimapPiece(currentPieceName) : null;
        updateLocation(surface ?? "gallery", pose?.position ?? null, nowMs);
      }
      if (pieceTweens.size) redraw = true;
      for (const [name, tween] of pieceTweens) {
        const entry = pieceByName.get(name);
        if (!entry) {
          pieceTweens.delete(name);
          continue;
        }
        const t = Math.min((nowMs - tween.startMs) / tween.durationMs, 1);
        const eased = tween.ease(t);
        entry.opacity = tween.fromOpacity + (tween.toOpacity - tween.fromOpacity) * eased;
        entry.color.lerpColors(tween.fromColor, tween.toColor, Math.min(Math.max(eased, 0), 1));
        if (t >= 1) {
          entry.opacity = tween.toOpacity;
          entry.color.copy(tween.toColor);
          pieceTweens.delete(name);
        }
        walk.paint(entry);
      }

      if (redraw) renderer.render(scene, camera);
    };
    const synchronize = () => {
      lastDampMs = null;
      window.cancelAnimationFrame(rafId);
      rafId = renderer && activeRef.current && !document.hidden
        ? window.requestAnimationFrame(renderFrame) : 0;
    };
    syncMap.current = synchronize;
    document.addEventListener("visibilitychange", synchronize);

    return () => {
      disposed = true;
      syncMap.current = null;
      document.removeEventListener("visibilitychange", synchronize);
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer?.dispose();
      layerMaterials.forEach((material) => material.dispose());
      walk.geometry.dispose();
      for (const piece of model.floorPieces) piece.geometry.dispose();
      model.wallGeometry?.dispose();
      model.otherGeometry?.dispose();
      model.inkGeometry?.dispose();
      // 共享资源不随地图释放:墨线材质为主场景模块级缓存。
    };
  }, [galleryGltf.scene, holoGltf.scene, onFailed, poseRef]);

  useEffect(() => mountMapAfterCommit(mountMap), [mountMap]);

  return (
    <>
      <canvas ref={canvasRef} className="space-minimap__canvas" />
      <span ref={visitorRef} className="space-minimap__visitor" style={{ background: palette.finishes.blue.color }} aria-hidden hidden />
      {location && <span className="space-minimap__location">{galleryLocationName(location, language)}</span>}
    </>
  );
}

export function SpaceMinimap({
  poseRef,
  visible,
}: {
  poseRef: RefObject<SpacePlayerPose | null>;
  visible: boolean;
}) {
  const [failed, setFailed] = useState(false);
  // 必须稳定:内联箭头每次渲染都是新身份,会把 SpaceMinimapCanvas 的
  // 重型 effect(建模 + 初始化渲染器)反复拆建——表现为点击/悬停时画面卡顿、地图闪烁。
  const handleFailed = useCallback(() => setFailed(true), []);
  if (failed) return null;

  return (
    <div className="space-minimap" data-visible={visible || undefined} aria-hidden={!visible}>
      <SpaceMinimapErrorBoundary onFailed={handleFailed}>
        <Suspense fallback={null}>
          <SpaceMinimapCanvas poseRef={poseRef} active={visible} onFailed={handleFailed} />
        </Suspense>
      </SpaceMinimapErrorBoundary>
    </div>
  );
}
