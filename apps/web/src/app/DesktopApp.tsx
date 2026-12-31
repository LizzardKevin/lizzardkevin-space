import {
  Suspense,
  type ReactNode,
  lazy,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { usePageTitle } from "./usePageTitle";
import { normalizeSupportedLanguage } from "../i18n/resolveInitialLanguage";
import { useAudioDirector } from "../audio/useAudioDirector";
import {
  SPACE_POINTER_LOCK_FAILED_EVENT,
  releaseSpacePointerLock,
  requestSpacePointerLock,
  reserveSpacePointerLockRequestId,
  resumeSpaceFirstPersonAfterEscape,
  resumeSpaceFirstPersonWithCursorReturn,
  type SpacePointerLockFailureDetail,
} from "../space/requestSpacePointerLock";
import {
  shouldGuardSpacePointerLock,
  useSpacePointerLockGuard,
} from "../space/useSpacePointerLockGuard";
import { PersistentSpaceHostBoundary } from "../space/PersistentSpaceHostBoundary";
import { SpaceRouteCoordinator } from "../space/SpaceRouteCoordinator";
import { resolveSpaceRouteRuntimePolicy } from "../space/routeRuntimePolicy";
import { NotFound } from "./appRoutes";
import { APP_ROUTE_PATHS, canonicalWorkId } from "./routeConfig";
import { useSpaceBootController } from "../boot/useSpaceBootController";
import { resolveDesktopRoute } from "../desktop/desktopRoute";
import { exhibitSummary } from "../space/exhibitContentSummary";
import {
  INITIAL_START_LOBBY_HANDOFF_STATE,
  reduceStartLobbyHandoff,
} from "../lobby/startLobbyHandoff";
import { SPACE_VISUAL_CSS_PROPERTIES } from "../space/spaceVisualTokens";
import { playGatewaySound } from "../lobby/gatewaySound";
import type { GalleryArrival } from "../lobby/galleryPassageMotion";
import { createSpaceReturnPointerLockAttemptCoordinator } from "../space/spaceReturnPointerLockAttempt";
import { StudioProjection, type Projection } from "../desktop/studioProjection";
import { MachineRoom } from "../desktop/MachineRoom";
import { createGalleryReturn, createRoomDeparture, MACHINE_HASH, MACHINE_NAME, type GalleryDeparture } from "../space/roomMotion";
import { RoomDeparture } from "../space/roomDeparture";

const loadSpaceHost = () => import("../space/SpaceHost");
const SpaceHost = lazy(loadSpaceHost);
const SpacePage = lazy(() => import("../pages/SpacePage"));
const DesktopTopBar = lazy(() =>
  import("../desktop/DesktopTopBar").then((module) => ({ default: module.DesktopTopBar })),
);

// The player can project a shared work before the lazy header finishes
// loading. Keep only this visit's latest image, without rerendering the host.
function ProjectionBoundary({ children }: { children: ReactNode }) {
  const [item, setItem] = useState<Projection | null>(null);
  useLayoutEffect(() => {
    const update = (event: Event) => setItem((event as CustomEvent<Projection | null>).detail);
    window.addEventListener("studio:projection", update);
    return () => window.removeEventListener("studio:projection", update);
  }, []);
  return <StudioProjection.Provider value={item}>{children}</StudioProjection.Provider>;
}

export default function DesktopApp() {
  const location = useLocation();
  const navigate = useNavigate();
  const audio = useAudioDirector();
  const { t, i18n } = useTranslation();
  const boot = useSpaceBootController();
  const [handoff, dispatchHandoff] = useReducer(
    reduceStartLobbyHandoff,
    INITIAL_START_LOBBY_HANDOFF_STATE,
  );
  const [spaceStarted, setSpaceStarted] = useState(false);
  const [returningToSpace, setReturningToSpace] = useState(false);
  const [departure, setDeparture] = useState<GalleryDeparture | null>(null);
  const [warm, setWarm] = useState(false);
  const [playerUploading, setPlayerUploading] = useState(false);
  const [atMachine, setAtMachine] = useState(false);
  const [galleryWork, setGalleryWork] = useState<string>();
  const [leavingMachine, setLeavingMachine] = useState(false);
  const [sound, setSound] = useState(() => audio.getVolume("bgm") > 0);
  const galleryVisitKey = useRef<string | null>(null);
  const returnAttemptRef = useRef(createSpaceReturnPointerLockAttemptCoordinator());
  const route = resolveDesktopRoute(location.pathname, location.hash);
  const inMachine = route.kind === "space" && route.target !== "gallery";
  const initialWork = "selection" in route ? route.selection
    : route.kind === "space" && route.target === "studio" ? galleryWork : undefined;
  const [previousRoom, setPreviousRoom] = useState(inMachine);
  if (previousRoom !== inMachine) {
    setPreviousRoom(inMachine);
    if (!inMachine) {
      setDeparture(null);
      setAtMachine(false);
      setGalleryWork(undefined);
      setLeavingMachine(false);
      setWarm(false);
    }
  }
  const language = normalizeSupportedLanguage(i18n.resolvedLanguage ?? i18n.language);
  const zh = language === "zh";
  const work = route.kind === "space" && route.target === "work"
    ? exhibitSummary(route.selection, language) : null;
  const page = route.kind === "not-found" ? t("route.notFound")
    : route.kind === "redirect" ? undefined
    : route.target === "profile" ? (zh ? "个人档案" : "Profile")
    : route.target === "directory" ? (zh ? "作品" : "Works")
    : route.target === "journal" ? (zh ? "开发日志" : "Dev Stories")
    : work?.title ?? (inMachine ? MACHINE_NAME : undefined);
  usePageTitle(language, page, work ? { id: work.exhibitId, description: work.subtitle } : undefined);
  const routePolicy = resolveSpaceRouteRuntimePolicy(route.kind === "space" ? "space" : "not-found");
  const firstVisitFromMachine = leavingMachine && handoff.phase !== "entered";
  const routeBlocked = routePolicy.routeBlocked || (inMachine && !firstVisitFromMachine);

  const entered = handoff.phase === "entered";
  const movingDuringArrival = handoff.phase === "interactive";
  const showingArrival = handoff.phase === "revealing" || movingDuringArrival;
  const assembling = handoff.phase === "preparing" || showingArrival;
  // Prepare both renderers on the covered frame. Only a live GPU upload
  // can defer the first shard draw, never a pending file or network request.
  const canDrawArrival = showingArrival || (handoff.phase === "preparing" && !playerUploading);
  const { fail, state: { attemptId } } = boot;
  const arrival = useMemo<GalleryArrival>(() => ({
    onFirstFrame() {
      dispatchHandoff({ type: "arrival-drawn" });
      return playGatewaySound("arrival", audio.channelVolume("sfx"));
    },
    onMovementReady() {
      dispatchHandoff({ type: "movement-ready" });
    },
    onLiveFrame() {
      dispatchHandoff({ type: "reveal-finished" });
    },
    onError(error) {
      fail(attemptId, error);
    },
  }), [audio, attemptId, fail]);
  const enteringSpace =
    handoff.phase === "disposing" ||
    handoff.phase === "booting" ||
    assembling;

  if (route.kind === "space" && !inMachine && returningToSpace) {
    setReturningToSpace(false);
  }

  useSpacePointerLockGuard(
    shouldGuardSpacePointerLock(entered, routeBlocked, returningToSpace, enteringSpace),
  );

  useEffect(() => {
    const onPointerLockFailed = (event: Event) => {
      const detail = (event as CustomEvent<SpacePointerLockFailureDetail>).detail;
      if (!detail || !returnAttemptRef.current.fail(detail.requestId)) return;
      setReturningToSpace(false);
    };
    window.addEventListener(SPACE_POINTER_LOCK_FAILED_EVENT, onPointerLockFailed);
    return () => window.removeEventListener(SPACE_POINTER_LOCK_FAILED_EVENT, onPointerLockFailed);
  }, []);

  useLayoutEffect(() => {
    if (route.kind === "space" && !inMachine) {
      returnAttemptRef.current.complete();
    }
  }, [route.kind, inMachine]);

  useLayoutEffect(() => {
    if (!spaceStarted) return;
    if (boot.state.phase === "running") {
      dispatchHandoff({ type: "boot-running" });
    } else if (boot.state.phase === "booting" && boot.state.deviceLossRecoveryUsed) {
      dispatchHandoff({ type: "renderer-restarting" });
    } else if (boot.state.phase === "failed") {
      dispatchHandoff({ type: "boot-failed" });
    }
  }, [boot.state.phase, boot.state.deviceLossRecoveryUsed, spaceStarted]);

  const onTrustedEnter = useCallback(() => {
    if (spaceStarted || route.kind !== "space" || handoff.phase !== "lobby") return;
    audio.unlock();
    flushSync(() => dispatchHandoff({ type: "trusted-enter" }));
    requestSpacePointerLock();
    // Fetch the gallery during the dive. The canvas and physics
    // still mount only after the title renderer has released its context.
    void loadSpaceHost().catch(() => { /* React.lazy reports an import error on mount. */ });
  }, [audio, handoff.phase, route.kind, spaceStarted]);

  const onLobbyDisposed = useCallback(() => {
    if (spaceStarted || handoff.phase !== "disposing") return;
    boot.start();
    setSpaceStarted(true);
    dispatchHandoff({ type: "lobby-disposed" });
    void audio.setZone("architecture");
  }, [audio, boot, handoff.phase, spaceStarted]);

  const retryBoot = useCallback(() => {
    if (handoff.phase !== "failed") return;
    boot.retry();
    dispatchHandoff({ type: "retry" });
  }, [boot, handoff.phase]);

  const warmMachine = useCallback(() => setWarm(true), []);
  // Only pop an entry created by the gallery's departure. A later direct
  // hash visit has its own history key, even within the same app session.
  useLayoutEffect(() => {
    if (inMachine && departure && !leavingMachine) galleryVisitKey.current = location.key;
  }, [departure, inMachine, leavingMachine, location.key]);
  const finishMachineVisit = useCallback(() => {
    if (galleryVisitKey.current === location.key) navigate(-1);
    else navigate(APP_ROUTE_PATHS.space, { replace: true });
  }, [location.key, navigate]);
  const onMachineHidden = useCallback(() => {
    if (entered) {
      setDeparture(createGalleryReturn());
    } else {
      // A direct STUDIO link has no gallery to resume. Its trusted SPACE
      // gesture has already requested input and started the gallery import.
      onLobbyDisposed();
      finishMachineVisit();
    }
  }, [entered, finishMachineVisit, onLobbyDisposed]);
  const finishGalleryShot = useCallback(() => {
    if (leavingMachine) {
      finishMachineVisit();
      if (sound) playGatewaySound("latch", audio.channelVolume("sfx") * .7, false);
    } else setDeparture(null);
  }, [audio, finishMachineVisit, leavingMachine, sound]);
  const showMachine = useCallback(() => setAtMachine(true), []);
  const enterMachine = useCallback((work?: string) => {
    if (inMachine) return;
    if (entered) {
      releaseSpacePointerLock();
      setDeparture(createRoomDeparture(Number(document.timeline.currentTime)));
    }
    setGalleryWork(work ? canonicalWorkId(work) : undefined);
    navigate({ pathname: location.pathname, search: location.search, hash: MACHINE_HASH });
  }, [entered, inMachine, location.pathname, location.search, navigate]);
  useEffect(() => {
    if (!entered || inMachine || route.kind !== "space") return;
    const transfer = (event: Event) => enterMachine((event as CustomEvent<string>).detail);
    window.addEventListener("space:to-studio", transfer);
    return () => window.removeEventListener("space:to-studio", transfer);
  }, [enterMachine, entered, inMachine, route.kind]);

  const navigateToSpace = useCallback(
    (options?: { fromEscape?: boolean; immediate?: boolean }) => {
      const returnAttempt = returnAttemptRef.current.begin(reserveSpacePointerLockRequestId);
      if (!returnAttempt.started) return;
      const pointerLockRequestId = returnAttempt.requestId;
      flushSync(() => setReturningToSpace(true));
      if (options?.fromEscape) {
        resumeSpaceFirstPersonAfterEscape(
          { entered, overlayOpen: false },
          pointerLockRequestId,
        );
      } else if (entered) {
        resumeSpaceFirstPersonWithCursorReturn(pointerLockRequestId);
      }
      // A failed direct link has no gallery session to resume. The SPACE
      // button still provides the trusted gesture needed for first entry.
      const firstEntry = !spaceStarted && !options?.fromEscape;
      if (inMachine && (firstEntry || (atMachine && !options?.immediate))) {
        setLeavingMachine(true);
        if (!entered) onTrustedEnter();
        return;
      }
      if (inMachine) finishMachineVisit();
      else navigate(APP_ROUTE_PATHS.space);
      if (route.kind === "space" && !inMachine) returnAttemptRef.current.complete();
    },
    [atMachine, entered, finishMachineVisit, inMachine, navigate, onTrustedEnter, route.kind, spaceStarted],
  );

  const machineVisible = inMachine && atMachine && !leavingMachine;
  const galleryVisible = !inMachine && spaceStarted && entered && route.kind === "space";
  const shouldMountMachine = inMachine || (warm && route.kind === "space" && handoff.phase !== "failed");

  return (
    <div
      id="space-pointer-lock-target"
      className="desktop-app"
      style={{
        ...SPACE_VISUAL_CSS_PROPERTIES,
        height: "100vh",
        width: "100vw",
        overflow: "hidden",
      }}
    >
      <SpaceRouteCoordinator routeBlocked={routeBlocked} started={spaceStarted} />
      {galleryVisible || machineVisible ? (
        <ProjectionBoundary>
          <Suspense fallback={null}>
            <DesktopTopBar
              inMachine={inMachine}
              onSpace={navigateToSpace}
              onMachine={() => enterMachine()}
              onIntent={warmMachine}
              bgmEnabled={sound}
              onSound={setSound}
            />
          </Suspense>
        </ProjectionBoundary>
      ) : null}

      <RoomDeparture.Provider value={inMachine ? departure : null}>
        <PersistentSpaceHostBoundary
          routeSurface={route.kind === "redirect"
            ? <Navigate replace to={{ pathname: route.pathname, search: location.search, hash: location.hash }} />
            : route.kind === "not-found" ? <NotFound /> : null}
          startedHost={
            spaceStarted ? (
              <Suspense fallback={null}>
                <SpaceHost
                  boot={boot}
                  arrival={canDrawArrival ? arrival : null}
                  movingDuringArrival={movingDuringArrival}
                  entered={entered}
                  routeBlocked={routeBlocked}
                />
              </Suspense>
            ) : null
          }
        />
      </RoomDeparture.Provider>

      {shouldMountMachine && (
        <MachineRoom
          open={inMachine}
          initialWork={initialWork}
          leaving={leavingMachine}
          departure={departure}
          onShotEnd={finishGalleryShot}
          onMachineHidden={onMachineHidden}
          onUpload={setPlayerUploading}
          onReady={showMachine}
          onExit={(options) => navigateToSpace({ ...options, immediate: true })}
          sound={sound}
        />
      )}

      {route.kind === "space" && !inMachine &&
      (handoff.phase === "lobby" || handoff.phase === "disposing") ? (
        <Suspense fallback={<div className="start-lobby" role="status" aria-live="polite" />}>
          <SpacePage
            disposing={handoff.phase === "disposing"}
            onTrustedEnter={onTrustedEnter}
            onGalleryCovered={warmMachine}
            onStudioCovered={enterMachine}
            onDisposed={onLobbyDisposed}
          />
        </Suspense>
      ) : null}

      {route.kind === "space" && !inMachine && (handoff.phase === "booting" ||
      handoff.phase === "failed" ||
      assembling) ? (
        <div
          className={`start-lobby-handoff__cover${showingArrival ? " start-lobby-handoff__cover--revealing" : ""}`}
          role={handoff.phase === "failed" ? "alert" : "status"}
          aria-live="polite"
          data-handoff-phase={handoff.phase}
        >
          {handoff.phase === "failed" && boot.state.phase === "failed" ? (
            <div className="start-lobby-handoff__failure">
              <p>{t("space.bootFailed")}</p>
              <button type="button" onClick={retryBoot}>{t("space.retry")}</button>
            </div>
          ) : !showingArrival ? (
            <div className="start-lobby-handoff__status">
              {t("space.loadingGallery")}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
