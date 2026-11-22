import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { Link, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAudioDirector } from "../audio/useAudioDirector";
import {
  SPACE_POINTER_LOCK_FAILED_EVENT,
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

const SpaceHost = lazy(() => import("../space/SpaceHost"));
const SpacePage = lazy(() => import("../pages/SpacePage"));
const DesktopTopBar = lazy(() =>
  import("../desktop/DesktopTopBar").then((module) => ({ default: module.DesktopTopBar })),
);
const ArchiveHub = lazy(() => import("../pages/archive/ArchiveHub"));
const WorksIndexPage = lazy(() => import("../pages/works/WorksIndexPage"));
const WorkDetailPage = lazy(() => import("../pages/works/WorkDetailPage"));
const ParticleCalibratorPage = import.meta.env.DEV
  ? lazy(() => import("../pages/dev/ParticleCalibratorPage"))
  : null;

function DesktopRouteLoading() {
  return (
    <div
      className="app-route-layer app-route-message desktop-route-loading"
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
          <DesktopTopBar onNavigateToSpace={() => navigateToSpace()} />
        </Suspense>
      ) : null}

      <PersistentSpaceHostBoundary
        routeSurface={
          <Routes>
            <Route path="/" element={null} />
            <Route path={APP_ROUTE_PATHS.works} element={
              <Suspense fallback={<DesktopRouteLoading />}><WorksIndexPage /></Suspense>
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
                <Suspense fallback={<DesktopRouteLoading />}>
                  <ArchiveHub tab="profile" onNavigateToSpace={navigateToSpace} />
                </Suspense>
              }
            />
            <Route
              path="/devstories"
              element={
                <Suspense fallback={<DesktopRouteLoading />}>
                  <ArchiveHub tab="devstories" onNavigateToSpace={navigateToSpace} />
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
              <Link to={APP_ROUTE_PATHS.works}>{t("route.browseWorks")}</Link>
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
