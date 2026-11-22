import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { flushSync } from "react-dom";
import { Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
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
import { resolveSpaceRouteRuntimePolicy, type SpaceRouteKind } from "../space/routeRuntimePolicy";
import { NotFound, ProfileAliasRoute, SpaceAliasRoute } from "./appRoutes";
import { APP_ROUTE_PATHS, resolveAppRoute, workRoute } from "./routeConfig";
import { useSpaceBootController } from "../boot/useSpaceBootController";
import { lightweightDesktopRoutePrefetch } from "../desktop/lightweightRoutePrefetch";
import {
  INITIAL_START_LOBBY_HANDOFF_STATE,
  reduceStartLobbyHandoff,
} from "../lobby/startLobbyHandoff";
import { SPACE_VISUAL_CSS_PROPERTIES } from "../space/spaceVisualTokens";
import { createSpaceReturnPointerLockAttemptCoordinator } from "../space/spaceReturnPointerLockAttempt";
import type { TopBarPlate } from "../components/TopBar";

const SpaceHost = lazy(() => import("../space/SpaceHost"));
const SpacePage = lazy(() => import("../pages/SpacePage"));
const DesktopTopBar = lazy(() =>
  import("../desktop/DesktopTopBar").then((module) => ({ default: module.DesktopTopBar })),
);
const ArchiveHub = lazy(() => import("../pages/archive/ArchiveHub"));
const WorkDetailPage = lazy(() => import("../pages/works/WorkDetailPage"));
const ParticleCalibratorPage = import.meta.env.DEV
  ? lazy(() => import("../pages/dev/ParticleCalibratorPage"))
  : null;

type ArchivePath = "/profile" | "/devstories";

type ArchiveTransition = {
  path: ArchivePath;
  sourceKey: string;
  plate: TopBarPlate;
  phase: "expanding" | "covered" | "revealing";
} | { phase: "return-cover" } | { phase: "receding"; plate: TopBarPlate };

function ArchiveCommit({ path, onReady }: { path: ArchivePath; onReady: (path: ArchivePath) => void }) {
  // Commits with the archive content, inside its Suspense boundary.
  useLayoutEffect(() => onReady(path), [path, onReady]);
  return null;
}

function DesktopRouteLoading({ archive = false }: { archive?: boolean }) {
  return (
    <div
      className={"app-route-layer app-route-message desktop-route-loading" + (archive ? " desktop-route-loading--archive" : "")}
      role="status"
      aria-live="polite"
    >
      <span className="desktop-route-loading__indicator" aria-hidden="true" />
    </div>
  );
}

export default function DesktopApp() {
  const location = useLocation();
  const navigate = useNavigate();
  const audio = useAudioDirector();
  const { t } = useTranslation();
  const boot = useSpaceBootController();
  const [handoff, dispatchHandoff] = useReducer(
    reduceStartLobbyHandoff,
    INITIAL_START_LOBBY_HANDOFF_STATE,
  );
  const [spaceStarted, setSpaceStarted] = useState(false);
  const [minWhiteElapsed, setMinWhiteElapsed] = useState(false);
  const [returningToSpace, setReturningToSpace] = useState(false);
  const [archiveTransition, setArchiveTransition] = useState<ArchiveTransition | null>(null);
  const [previousPathname, setPreviousPathname] = useState(location.pathname);
  const returnAttemptRef = useRef(createSpaceReturnPointerLockAttemptCoordinator());
  const route = resolveAppRoute(location.pathname);
  const policyRoute: SpaceRouteKind =
    route.kind === "space-alias"
      ? "space"
      : route.kind === "profile-alias"
        ? "profile"
        : route.kind;
  const routePolicy = resolveSpaceRouteRuntimePolicy(policyRoute);
  const routeBlocked = routePolicy.routeBlocked;

  useEffect(() => {
    lightweightDesktopRoutePrefetch.update({
      attemptId: boot.state.attemptId,
      phase: boot.state.phase,
    });
    return () => lightweightDesktopRoutePrefetch.cancel();
  }, [boot.state.attemptId, boot.state.phase]);

  const entered = handoff.phase === "entered";
  const enteringSpace =
    handoff.phase === "disposing" ||
    handoff.phase === "booting" ||
    handoff.phase === "revealing";

  if (route.kind === "space" && returningToSpace) {
    setReturningToSpace(false);
  }

  const pathnameChanged = location.pathname !== previousPathname;
  const fromArchive = previousPathname === "/profile" || previousPathname === "/devstories";
  if (pathnameChanged) setPreviousPathname(location.pathname);

  if (pathnameChanged && entered && fromArchive && route.kind === "space") {
    setArchiveTransition({ phase: "return-cover" });
  } else if (archiveTransition && "path" in archiveTransition) {
    const atOrigin = location.key === archiveTransition.sourceKey;
    const atDestination = location.pathname === archiveTransition.path;
    const interrupted = atOrigin
      ? archiveTransition.phase === "revealing"
      : !atDestination || archiveTransition.phase === "expanding";
    if (interrupted) setArchiveTransition(null);
  } else if (archiveTransition && route.kind !== "space") {
    setArchiveTransition(null);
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
    if (route.kind === "space") {
      returnAttemptRef.current.complete();
    }
  }, [route.kind]);

  useEffect(() => {
    if (!spaceStarted) return;
    if (boot.state.phase === "running") {
      if (minWhiteElapsed) {
        dispatchHandoff({ type: "boot-running" });
      }
    } else if (boot.state.phase === "failed") {
      dispatchHandoff({ type: "boot-failed" });
    }
  }, [boot.state.phase, spaceStarted, minWhiteElapsed]);

  useEffect(() => {
    if (handoff.phase !== "revealing") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      dispatchHandoff({ type: "reveal-finished" });
    }
  }, [handoff.phase]);

  const onTrustedEnter = useCallback(() => {
    if (spaceStarted || route.kind !== "space" || handoff.phase !== "lobby") return;
    audio.unlock();
    flushSync(() => dispatchHandoff({ type: "trusted-enter" }));
    requestSpacePointerLock();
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

  const openArchive = (path: ArchivePath, plate: TopBarPlate) => {
    if (archiveTransition) return;
    releaseSpacePointerLock();
    setArchiveTransition({ path, sourceKey: location.key, plate, phase: "expanding" });
  };

  const revealArchive = useCallback((path: ArchivePath) => {
    setArchiveTransition((transition) => transition?.phase === "covered" && transition.path === path
      ? { ...transition, phase: "revealing" }
      : transition);
  }, []);

  const recedeToTopBar = useCallback((plate: TopBarPlate) => {
    setArchiveTransition((transition) => transition?.phase === "return-cover"
      ? { phase: "receding", plate }
      : transition);
  }, []);

  const returnToLobby = () => {
    if (archiveTransition) return;
    void audio.setZone("lobby");
    boot.reset();
    setSpaceStarted(false);
    setMinWhiteElapsed(false);
    dispatchHandoff({ type: "return-to-lobby" });
  };

  const navigateToSpace = useCallback(
    (options?: { fromEscape?: boolean }) => {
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
      navigate(APP_ROUTE_PATHS.space);
      if (route.kind === "space") returnAttemptRef.current.complete();
    },
    [entered, navigate, route.kind],
  );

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
      {spaceStarted && entered && route.kind === "space" ? (
        <Suspense fallback={null}>
          <DesktopTopBar
            onOpenArchive={openArchive}
            onReturnToLobby={returnToLobby}
            onPlateReady={archiveTransition?.phase === "return-cover" ? recedeToTopBar : undefined}
          />
        </Suspense>
      ) : null}

      <PersistentSpaceHostBoundary
        routeSurface={
          <Routes>
            <Route path="/" element={null} />
            <Route
              path="/works/:exhibitId"
              element={
                <Suspense fallback={<DesktopRouteLoading />}>
                  <WorkDetailPage onNavigateToSpace={navigateToSpace} />
                </Suspense>
              }
            />
            <Route
              path="/profile"
              element={
                <Suspense fallback={<DesktopRouteLoading archive />}>
                  <ArchiveHub tab="profile" onNavigateToSpace={navigateToSpace} />
                  <ArchiveCommit path="/profile" onReady={revealArchive} />
                </Suspense>
              }
            />
            <Route
              path="/devstories"
              element={
                <Suspense fallback={<DesktopRouteLoading archive />}>
                  <ArchiveHub tab="devstories" onNavigateToSpace={navigateToSpace} />
                  <ArchiveCommit path="/devstories" onReady={revealArchive} />
                </Suspense>
              }
            />
            {ParticleCalibratorPage ? (
              <Route
                path="/dev/particle-calibrator"
                element={
                  <Suspense fallback={<DesktopRouteLoading />}>
                    <ParticleCalibratorPage />
                  </Suspense>
                }
              />
            ) : null}
            <Route path="/space" element={<SpaceAliasRoute />} />
            <Route path="/lizzardkevin" element={<ProfileAliasRoute />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        }
        startedHost={
          spaceStarted ? (
            <SpaceHost
              boot={boot}
              entered={entered}
              onNavigateToWork={(exhibitId) => navigate(workRoute(exhibitId))}
              pauseMainAudio={routePolicy.pauseMainAudio}
              routeBlocked={routeBlocked}
            />
          ) : null
        }
      />

      {route.kind === "space" &&
      (handoff.phase === "lobby" || handoff.phase === "disposing") ? (
        <Suspense fallback={<div className="start-lobby" role="status" aria-live="polite" />}>
          <SpacePage
            disposing={handoff.phase === "disposing"}
            onTrustedEnter={onTrustedEnter}
            onDisposed={onLobbyDisposed}
          />
        </Suspense>
      ) : null}

      {archiveTransition ? (
        <div
          className="desktop-archive-transition"
          data-phase={archiveTransition.phase}
          aria-hidden="true"
          style={"plate" in archiveTransition ? {
            "--archive-left": archiveTransition.plate.left + "px",
            "--archive-top": archiveTransition.plate.top + "px",
            "--archive-right": archiveTransition.plate.right + "px",
            "--archive-bottom": archiveTransition.plate.bottom + "px",
          } as CSSProperties : undefined}
          onAnimationEnd={(event) => {
            if (event.target !== event.currentTarget) return;
            if (archiveTransition.phase === "expanding" && event.animationName === "desktopArchiveCover") {
              setArchiveTransition({ ...archiveTransition, phase: "covered" });
              navigate(archiveTransition.path);
            } else if (
              (archiveTransition.phase === "revealing" && event.animationName === "desktopArchiveReveal") ||
              (archiveTransition.phase === "receding" && event.animationName === "desktopArchiveCover")
            ) {
              setArchiveTransition(null);
            }
          }}
        />
      ) : null}

      {route.kind === "space" && (handoff.phase === "booting" ||
      handoff.phase === "failed" ||
      handoff.phase === "revealing") ? (
        <div
          className={`start-lobby-handoff__cover${handoff.phase === "revealing" ? " start-lobby-handoff__cover--revealing" : ""}`}
          role={handoff.phase === "failed" ? "alert" : "status"}
          aria-live="polite"
          data-handoff-phase={handoff.phase}
          onAnimationEnd={(event) => {
            if (event.target !== event.currentTarget) return;
            if (event.animationName === "startLobbyMinWhite") {
              setMinWhiteElapsed(true);
              return;
            }
            if (event.animationName === "startLobbyExposureOut" && handoff.phase === "revealing") {
              dispatchHandoff({ type: "reveal-finished" });
            }
          }}
        >
          {handoff.phase === "failed" && boot.state.phase === "failed" ? (
            <div className="start-lobby-handoff__failure">
              <p>{t("space.bootFailed")}</p>
              <button type="button" onClick={retryBoot}>{t("space.retry")}</button>
            </div>
          ) : (
            <div className="start-lobby-handoff__status">
              <span className="start-lobby-handoff__mark" aria-hidden="true" />
              <span>{t(boot.state.phase === "running" ? "space.readyToEnter" : "space.loadingGallery")}</span>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
