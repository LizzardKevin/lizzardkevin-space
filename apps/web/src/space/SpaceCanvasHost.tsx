import "../runtime/suppressThirdPartyDeprecationWarnings";
import { Canvas } from "@react-three/fiber";
import type { CanvasProps } from "@react-three/fiber";
import { PCFShadowMap, PerspectiveCamera, Scene } from "three";
import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { RoomDeparture } from "./roomDeparture";
import { BootAttemptErrorBoundary } from "../boot/BootAttemptErrorBoundary";
import { isBootReportingEnabled } from "../boot/bootReportingGate";
import { watchRendererDeviceLoss } from "../boot/rendererDeviceLoss";
import {
  disposeOwnedBootRenderer,
  replaceWatchedBootRenderer,
  type DisposableBootRenderer,
} from "../boot/ownedBootRenderer";
import {
  createRendererGeneration,
  resolveRendererGeneration,
  runForActiveRendererGeneration,
} from "../boot/rendererGeneration";
import type { SpaceBootController } from "../boot/useSpaceBootController";
import { createWebGPURenderer } from "../rendering/createWebGPURenderer";
import {
  RENDERER_PROFILES,
  resolveRendererDpr,
  switchRendererProfileState,
  type RendererProfile,
} from "../rendering/rendererProfile";
import {
  bridgeRendererInitialization,
  getCanvasRenderer,
  reportRendererInitializationErrorIfMounted,
} from "../rendering/rendererLifecycle";
import {
  ENABLE_GALLERY_GLB,
  ENABLE_GALLERY_RUNTIME_SHADOWS,
  GALLERY_SPAWN,
} from "../scenes/gallery/galleryConfig";
import { spawnToCameraPosition } from "../scenes/gallery/resolveGallerySpawn";
import type { SpacePlayerPose } from "./spaceDailyResume";
import {
  SpaceCanvasSurfaceSlot,
  resolveSpaceCanvasStatus,
  type SpaceCanvasStatus,
} from "./spaceCanvasStatus";
import { GalleryLoadingFrame, SpaceSession, type SpaceSessionProps } from "./SpaceSession";
import { readMotion } from "./spaceMotionSettings";
import { useSpaceVisualSettings } from "./spaceVisualSettings";

type BootOwnedSessionCallbacks =
  | "onPhysicsReady"
  | "onEnvironmentReady"
  | "onGalleryReady"
  | "onExhibitReady"
  | "onExhibitFailed"
  | "onExhibitDeferred"
  | "onAdaptiveDprChange";

type SpaceCanvasSessionProps = Omit<
  SpaceSessionProps,
  "profile" | "quality" | "motionBlurEnabled" | "initialPose" | "focusVignetteRef" | "suspended" | BootOwnedSessionCallbacks
>;

// R3F snapshots scene and camera before awaiting its renderer. Give overlapping
// configurations the same objects so the first viewport measurement stays valid.
function GalleryCanvas(props: Omit<CanvasProps, "camera" | "scene">) {
  const [view] = useState(() => {
    const { eye, fov } = readMotion().values;
    const camera = new PerspectiveCamera(fov, 1, 0.01, 200);
    if (ENABLE_GALLERY_GLB) camera.position.fromArray(spawnToCameraPosition(GALLERY_SPAWN, eye));
    else camera.position.set(0, eye / 100, 6);
    camera.lookAt(0, 0, 0);
    return { camera, scene: new Scene() };
  });
  return <Canvas {...props} camera={view.camera} scene={view.scene} />;
}

export function SpaceCanvasHost({
  boot,
  paused: blocked,
  initialPose,
  latestPoseRef,
  session,
  onCanvasReady,
  renderSurfaces,
}: {
  boot: SpaceBootController;
  paused: boolean;
  initialPose: SpacePlayerPose | null;
  latestPoseRef: RefObject<SpacePlayerPose | null>;
  session: SpaceCanvasSessionProps;
  onCanvasReady?: () => void;
  renderSurfaces: (status: SpaceCanvasStatus) => ReactNode;
}) {
  const {
    state: bootState,
    milestoneReady,
    exhibitReady,
    exhibitFailed,
    exhibitDeferred,
    fail: failBoot,
    deviceLost,
  } = boot;
  const departure = useContext(RoomDeparture);
  const paused = blocked && departure === null;
  const attemptId = bootState.attemptId;
  const { quality, settings } = useSpaceVisualSettings();
  const focusVignetteRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (paused && focusVignetteRef.current) focusVignetteRef.current.style.opacity = "0";
  }, [paused]);
  const requestedProfile = bootState.forceWebGL ? "simplified" : settings.qualityPreset;
  const [rendererGeneration, setRendererGeneration] = useState(() =>
    createRendererGeneration(attemptId, requestedProfile),
  );
  if (
    rendererGeneration.attemptId !== attemptId ||
    rendererGeneration.requestedProfile !== requestedProfile
  ) {
    setRendererGeneration(
      resolveRendererGeneration(rendererGeneration, attemptId, requestedProfile),
    );
  }
  const rendererGenerationRef = useRef(rendererGeneration);
  useLayoutEffect(() => {
    rendererGenerationRef.current = rendererGeneration;
  }, [rendererGeneration]);
  const [rendererRuntime, setRendererRuntime] = useState<{
    attemptId: number;
    requestedProfile: "full" | "simplified";
    initialPose: SpacePlayerPose | null;
    nonce: number;
    resolvedProfile: RendererProfile | null;
    error: Error | null;
  }>(() => ({
    attemptId,
    requestedProfile,
    initialPose,
    nonce: rendererGeneration.nonce,
    resolvedProfile: null,
    error: null,
  }));
  const status = resolveSpaceCanvasStatus(rendererRuntime, {
    attemptId,
    requestedProfile,
    nonce: rendererGeneration.nonce,
    bootFailed: bootState.phase === "failed",
  });
  const resolvedProfile = status.profile;
  const [adaptiveDpr, setAdaptiveDpr] = useState<{ generation: number; value: number } | null>(null);
  const activeGeneration = rendererGeneration.nonce;
  const handleAdaptiveDprChange = useCallback((value: number) => {
    setAdaptiveDpr({ generation: activeGeneration, value });
  }, [activeGeneration]);
  // Canvas reconfigures on React renders, so it must own the adaptive value.
  const canvasDpr = resolvedProfile && adaptiveDpr?.generation === activeGeneration
    ? adaptiveDpr.value
    : resolveRendererDpr(resolvedProfile);
  const activeRendererError = status.error;
  const rendererOwnerMountedRef = useRef(true);
  const rendererLossCleanupRef = useRef<(() => void) | null>(null);
  const ownedRendererRef = useRef<DisposableBootRenderer | null>(null);
  const canvasRenderers = useRef(new WeakMap<HTMLCanvasElement, ReturnType<typeof createWebGPURenderer>>());
  const bootReportingScopeRef = useRef({ attemptId, phase: bootState.phase });

  useLayoutEffect(() => {
    bootReportingScopeRef.current = { attemptId, phase: bootState.phase };
  }, [attemptId, bootState.phase]);
  const canReportBootProgress = useCallback(
    (reportedAttemptId: number) =>
      isBootReportingEnabled(bootReportingScopeRef.current, reportedAttemptId),
    [],
  );

  useEffect(() => {
    rendererOwnerMountedRef.current = true;
    return () => {
      rendererOwnerMountedRef.current = false;
      rendererLossCleanupRef.current?.();
      rendererLossCleanupRef.current = null;
    };
  }, []);

  const bootAttemptFailed = bootState.phase === "failed";
  useEffect(() => {
    return () => {
      rendererLossCleanupRef.current?.();
      rendererLossCleanupRef.current = null;
      disposeOwnedBootRenderer(ownedRendererRef);
    };
  }, [attemptId, bootAttemptFailed, requestedProfile]);

  const handlePhysicsReady = useCallback(() => {
    if (canReportBootProgress(attemptId)) milestoneReady(attemptId, "physics");
  }, [attemptId, canReportBootProgress, milestoneReady]);
  const handleEnvironmentReady = useCallback(() => {
    if (canReportBootProgress(attemptId)) milestoneReady(attemptId, "environment");
  }, [attemptId, canReportBootProgress, milestoneReady]);
  const handleGalleryReady = useCallback(() => {
    if (canReportBootProgress(attemptId)) milestoneReady(attemptId, "gallery");
    onCanvasReady?.();
  }, [attemptId, canReportBootProgress, milestoneReady, onCanvasReady]);
  const handleExhibitReady = useCallback((exhibitId: string) => {
    if (canReportBootProgress(attemptId)) exhibitReady(attemptId, exhibitId);
  }, [attemptId, canReportBootProgress, exhibitReady]);
  const handleExhibitFailed = useCallback((exhibitId: string) => {
    if (canReportBootProgress(attemptId)) exhibitFailed(attemptId, exhibitId);
  }, [attemptId, canReportBootProgress, exhibitFailed]);
  const handleExhibitDeferred = useCallback((exhibitId: string) => {
    if (canReportBootProgress(attemptId)) exhibitDeferred(attemptId, exhibitId);
  }, [attemptId, canReportBootProgress, exhibitDeferred]);
  const handleBootSubtreeError = useCallback((failedAttemptId: number, error: Error) => {
    failBoot(failedAttemptId, error);
  }, [failBoot]);

  const useShadows = !ENABLE_GALLERY_GLB || ENABLE_GALLERY_RUNTIME_SHADOWS;

  return (
    <>
      <BootAttemptErrorBoundary attemptId={attemptId} onError={handleBootSubtreeError}>
        {activeRendererError || bootState.phase === "failed" ? null : (
          <div
          className={`space-canvasWrap${paused ? " space-canvasWrap--disabled" : ""}`}
        >
          <GalleryCanvas
            key={`space-canvas-${attemptId}-${requestedProfile}`}
            frameloop={paused ? "never" : "always"}
            id="space-canvas"
            style={{ position: "absolute", inset: 0 }}
            dpr={canvasDpr}
            gl={(props) => getCanvasRenderer(canvasRenderers.current, props.canvas as HTMLCanvasElement, () =>
              bridgeRendererInitialization(
                createWebGPURenderer({
                  canvas: props.canvas as HTMLCanvasElement,
                  requestedProfile,
                  // Both backends draw only a full-screen triangle when a shared effect is enabled.
                  compositeOnly: quality.post.ambientOcclusion.enabled || quality.post.exhibitFocus.enabled,
                  onResolved: (resolution) => {
                    runForActiveRendererGeneration(
                      rendererGenerationRef.current,
                      rendererGeneration,
                      () => {
                        setRendererRuntime((current) => {
                          if (!runForActiveRendererGeneration(
                            rendererGenerationRef.current,
                            rendererGeneration,
                            () => undefined,
                          )) return current;
                          const switched = switchRendererProfileState(
                            current,
                            requestedProfile,
                            latestPoseRef.current ?? initialPose,
                          );
                          return {
                            ...switched,
                            attemptId,
                            requestedProfile,
                            nonce: rendererGeneration.nonce,
                            initialPose: latestPoseRef.current ?? initialPose,
                            resolvedProfile: RENDERER_PROFILES[resolution.profile],
                            error: null,
                          };
                        });
                        if (canReportBootProgress(attemptId)) {
                          milestoneReady(attemptId, "renderer");
                        }
                      },
                    );
                  },
                }).then((renderer) => {
                  if (!runForActiveRendererGeneration(
                    rendererGenerationRef.current,
                    rendererGeneration,
                    () => undefined,
                  )) {
                    renderer.dispose();
                    throw new Error("Renderer initialization superseded by a newer generation");
                  }
                  replaceWatchedBootRenderer(ownedRendererRef, rendererLossCleanupRef, renderer);
                  rendererLossCleanupRef.current = watchRendererDeviceLoss(
                    renderer,
                    props.canvas as HTMLCanvasElement,
                    (error) => {
                      runForActiveRendererGeneration(
                        rendererGenerationRef.current,
                        rendererGeneration,
                        () => deviceLost(attemptId, error),
                      );
                    },
                  );
                  return renderer;
                }),
                (error) => {
                  if (!runForActiveRendererGeneration(
                    rendererGenerationRef.current,
                    rendererGeneration,
                    () => undefined,
                  )) return;
                  reportRendererInitializationErrorIfMounted(
                    () => rendererOwnerMountedRef.current,
                    (reportedError) => {
                      if (!runForActiveRendererGeneration(
                        rendererGenerationRef.current,
                        rendererGeneration,
                        () => undefined,
                      )) return;
                      setRendererRuntime((current) =>
                        current.attemptId === attemptId &&
                        current.requestedProfile === requestedProfile &&
                        current.nonce === rendererGeneration.nonce
                          ? {
                              ...current,
                              error:
                                reportedError instanceof Error
                                  ? reportedError
                                  : new Error("Renderer initialization failed"),
                            }
                          : current,
                      );
                      failBoot(attemptId, reportedError);
                    },
                    error,
                  );
                },
              )
            )}
            shadows={resolvedProfile && resolvedProfile.shadows && useShadows ? { type: PCFShadowMap } : false}
          >
            {resolvedProfile ? (
              <SpaceSession
                {...session}
                profile={resolvedProfile}
                quality={quality}
                focusVignetteRef={focusVignetteRef}
                suspended={paused}
                motionBlurEnabled={settings.motionBlur}
                onAdaptiveDprChange={handleAdaptiveDprChange}
                onPhysicsReady={handlePhysicsReady}
                onEnvironmentReady={handleEnvironmentReady}
                onGalleryReady={handleGalleryReady}
                onExhibitReady={handleExhibitReady}
                onExhibitFailed={handleExhibitFailed}
                onExhibitDeferred={handleExhibitDeferred}
                initialPose={rendererRuntime.initialPose}
              />
            ) : <GalleryLoadingFrame />}
          </GalleryCanvas>
          <div ref={focusVignetteRef} className="space-focus-vignette" aria-hidden="true" />
          </div>
        )}
      </BootAttemptErrorBoundary>
      <SpaceCanvasSurfaceSlot status={status} renderSurfaces={renderSurfaces} />
    </>
  );
}
