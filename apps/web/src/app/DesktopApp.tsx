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
import { usePageTitle } from "./usePageTitle";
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
import type { TopBarPlate, TopBarTab } from "../components/TopBar";

const loadSpaceHost = () => import("../space/SpaceHost");
const SpaceHost = lazy(loadSpaceHost);
const SpacePage = lazy(() => import("../pages/SpacePage"));
const DesktopTopBar = lazy(() =>
  import("../desktop/DesktopTopBar").then((module) => ({ default: module.DesktopTopBar })),
);
const ArchiveHub = lazy(() => import("../pages/archive/ArchiveHub"));
const WorksIndex = lazy(() => import("../pages/works/WorksIndex"));
const WorkDetailPage = lazy(() => import("../pages/works/WorkDetailPage"));
const ParticleCalibratorPage = import.meta.env.DEV
  ? lazy(() => import("../pages/dev/ParticleCalibratorPage"))
  : null;

type ArchivePath = (typeof APP_ROUTE_PATHS)[TopBarTab];

type TopBarDestination = ArchivePath | "/";

type TopBarTransition = {
  path: TopBarDestination;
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
  const { t, i18n } = useTranslation();
  const boot = useSpaceBootController();
  const [handoff, dispatchHandoff] = useReducer(
    reduceStartLobbyHandoff,
    INITIAL_START_LOBBY_HANDOFF_STATE,
  );
  const [spaceStarted, setSpaceStarted] = useState(false);
  const [returningToSpace, setReturningToSpace] = useState(false);
  const [topBarTransition, setTopBarTransition] = useState<TopBarTransition | null>(null);
  const [previousPathname, setPreviousPathname] = useState(location.pathname);
  const returnAttemptRef = useRef(createSpaceReturnPointerLockAttemptCoordinator());
  const route = resolveAppRoute(location.pathname);
  const zh = i18n.resolvedLanguage === "zh";
  usePageTitle(route.kind === "profile" ? (zh ? "个人档案" : "Profile")
    : route.kind === "works" ? (zh ? "作品" : "Works")
    : route.kind === "devstories" ? (zh ? "开发日志" : "Dev Stories")
    : route.kind === "not-found" ? t("route.notFound") : undefined);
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
  const fromArchive = previousPathname === "/profile" || previousPathname === "/devstories" || previousPathname === "/works";
  if (pathnameChanged) setPreviousPathname(location.pathname);

  if (pathnameChanged && entered && fromArchive && route.kind === "space") {
    setTopBarTransition({ phase: "return-cover" });
  } else if (topBarTransition && "path" in topBarTransition) {
    const atOrigin = location.key === topBarTransition.sourceKey;
    const atDestination = location.pathname === topBarTransition.path;
    const interrupted = topBarTransition.phase === "expanding"
      ? !atOrigin
      : !atDestination && (!atOrigin || topBarTransition.phase === "revealing");
    if (interrupted) setTopBarTransition(null);
  } else if (topBarTransition && route.kind !== "space") {
    setTopBarTransition(null);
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
      dispatchHandoff({ type: "boot-running" });
    } else if (boot.state.phase === "failed") {
      dispatchHandoff({ type: "boot-failed" });
    }
  }, [boot.state.phase, spaceStarted]);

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
    // Fetch the gallery during the photographic fade. The canvas and physics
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

  const openTopBarDestination = (path: TopBarDestination, plate: TopBarPlate) => {
    if (topBarTransition) return;
    releaseSpacePointerLock();
    setTopBarTransition({ path, sourceKey: location.key, plate, phase: "expanding" });
  };

  const revealTopBarDestination = useCallback((path: TopBarDestination) => {
    setTopBarTransition((transition) => transition?.phase === "covered" && transition.path === path
      ? { ...transition, phase: "revealing" }
      : transition);
  }, []);

  const revealLobby = useCallback(() => revealTopBarDestination("/"), [revealTopBarDestination]);

  const recedeToTopBar = useCallback((plate: TopBarPlate) => {
    setTopBarTransition((transition) => transition?.phase === "return-cover"
      ? { phase: "receding", plate }
      : transition);
  }, []);

  const resetToLobby = () => {
    boot.reset();
    setSpaceStarted(false);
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

  const lobbyTransition = topBarTransition && "path" in topBarTransition && topBarTransition.path === "/";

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
      {spaceStarted && entered && route.kind === "space" ? (
        <Suspense fallback={null}>
          <DesktopTopBar
            onOpenArchive={openTopBarDestination}
            onReturnToLobby={(plate) => openTopBarDestination("/", plate)}
            onPlateReady={topBarTransition?.phase === "return-cover" ? recedeToTopBar : undefined}
          />
        </Suspense>
      ) : null}

      <PersistentSpaceHostBoundary
        routeSurface={
          <Routes>
            <Route path="/" element={null} />
            <Route path="/works" element={
              <Suspense fallback={<DesktopRouteLoading />}>
                <WorksIndex onNavigateToSpace={navigateToSpace} />
                <ArchiveCommit path="/works" onReady={revealTopBarDestination} />
              </Suspense>
            } />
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
                  <ArchiveCommit path="/profile" onReady={revealTopBarDestination} />
                </Suspense>
              }
            />
            <Route
              path="/devstories"
              element={
                <Suspense fallback={<DesktopRouteLoading archive />}>
                  <ArchiveHub tab="devstories" onNavigateToSpace={navigateToSpace} />
                  <ArchiveCommit path="/devstories" onReady={revealTopBarDestination} />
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
            <Suspense fallback={null}>
              <SpaceHost
                boot={boot}
                entered={entered}
                onNavigateToWork={(exhibitId) => navigate(workRoute(exhibitId))}
                routeBlocked={routeBlocked}
              />
            </Suspense>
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
            replayIntro={Boolean(lobbyTransition)}
            onReady={lobbyTransition ? revealLobby : undefined}
          />
        </Suspense>
      ) : null}

      {topBarTransition ? (
        <div
          className="desktop-archive-transition"
          data-phase={topBarTransition.phase}
          data-destination={lobbyTransition ? "lobby" : "archive"}
          aria-hidden="true"
          style={"plate" in topBarTransition ? {
            "--archive-left": topBarTransition.plate.left + "px",
            "--archive-top": topBarTransition.plate.top + "px",
            "--archive-right": topBarTransition.plate.right + "px",
            "--archive-bottom": topBarTransition.plate.bottom + "px",
          } as CSSProperties : undefined}
          onAnimationEnd={(event) => {
            if (event.target !== event.currentTarget) return;
            if (topBarTransition.phase === "expanding" && event.animationName === "desktopArchiveCover") {
              setTopBarTransition({ ...topBarTransition, phase: "covered" });
              if (topBarTransition.path === "/") resetToLobby();
              else navigate(topBarTransition.path);
            } else if (
              (topBarTransition.phase === "revealing" && event.animationName === "desktopArchiveReveal") ||
              (topBarTransition.phase === "receding" && event.animationName === "desktopArchiveCover")
            ) {
              setTopBarTransition(null);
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
