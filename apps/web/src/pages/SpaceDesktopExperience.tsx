import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { WorkVolume } from "../space/volume/WorkVolume";
import { displayWork, type DisplayWork } from "../space/volume/cloudData";
import { flushSync } from "react-dom";
import type { ExhibitTarget, WorkExhibitTarget } from "../exhibits/exhibitTarget";
import { loadManifest } from "../exhibits/manifest";
import type { ExhibitManifestItem } from "../exhibits/manifest";
import type { ProjectorReadout, ProjectorSlideCommand, ProjectorSlideDirection } from "../scenes/projector/projectorSlides";
import { useTranslation } from "react-i18next";
import { usePageLanguage } from "../i18n/usePageLanguage";
import { useSearchParams } from "react-router-dom";
import { SpaceCanvasHost } from "../space/SpaceCanvasHost";
import { SpaceHud } from "../space/SpaceHud";
import { useAudioDirector } from "../audio/useAudioDirector";
import { generatedExhibitLabels } from "../generated/exhibitLabels.generated";
import { STORYBOOK_EXHIBIT_ID, STORYBOOK_INITIAL_PAGE, STORYBOOK_PAGE_COUNT, STORYBOOK_PAGE_EVENT } from "../storybook/storybookAssets";
import {
  SELECTOR_EXHIBIT_IDS, exhibitSelector, canOpenExhibit, targetsTurntable, SELECTOR_SLOT_NAMES, selectorOpeningOccupied,
} from "../scenes/gallery/exhibitSelectorMotion";

import { SPACE_POINTER_LOCK_FAILED_EVENT } from "../space/requestSpacePointerLock";
import { isPermanentPointerLockFailure } from "../space/pointerLockFailure";
import {
  clearSpaceDailyResume,
  readSpaceDailyResume,
  shouldSaveSpaceDailyResume,
  writeSpaceDailyResume,
  type SpacePlayerPose,
} from "../space/spaceDailyResume";
import { clearSpaceSessionPose, readSpaceSessionResume, writeSpaceSessionPose } from "../space/spaceSessionPose";
import { SPACE_ONBOARDING_REPLAY_EVENT, type SpaceOnboardingStepId } from "../scenes/onboarding/spaceOnboardingConfig";
import { flushSpacePoseOnPageHide } from "../space/spacePosePageHide";
import { spaceExplorationStore } from "../space/quests/spaceQuests";
import { exhibitSummary } from "../space/exhibitContentSummary";
import type { SpaceBootController } from "../boot/useSpaceBootController";
import type { GalleryArrival } from "../lobby/galleryPassageMotion";

/** 探索提示的 pose 事件节流:≤10Hz,不进 React state。 */
const SPACE_EXPLORATION_POSE_INTERVAL_MS = 100;

const SPACE_DAILY_RESUME_SAVE_INTERVAL_MS = 1000;
const SPACE_DAILY_RESUME_RESET_PARAM = "resetSpaceOnboarding";
const SPACE_DEBUG_FOCUS_PARAM = "debugFocus";

type SpacePointerLockFailedEvent = CustomEvent<{
  message: string;
  permanent?: boolean;
}>;

type SpaceToastKey = "space.pointerLockFailed" | "space.exhibitLoading" | "space.manifestMissing" | "space.selector.occupied";
type SpaceToastState = {
  key: SpaceToastKey;
  values?: Record<string, string>;
};

function readInitialResume(params: URLSearchParams) {
  if (params.get(SPACE_DAILY_RESUME_RESET_PARAM) === "1") {
    clearSpaceDailyResume();
    clearSpaceSessionPose();
    return { dailyResumePose: null, sessionResume: null };
  }
  return { dailyResumePose: readSpaceDailyResume(), sessionResume: readSpaceSessionResume() };
}

function readDevFocusExhibitId(params: URLSearchParams) {
  if (!import.meta.env.DEV) return null;
  return params.get(SPACE_DEBUG_FOCUS_PARAM);
}

export function SpaceDesktopExperience({
  boot,
  arrival,
  movingDuringArrival,
  entered,
  overlay,
  loadExhibits,
  onCanvasReady,
  routeBlocked,
}: {
  boot: SpaceBootController;
  arrival: GalleryArrival | null;
  movingDuringArrival: boolean;
  entered: boolean;
  overlay: { isOverlayOpen: boolean };
  loadExhibits: boolean;
  onCanvasReady?: () => void;
  routeBlocked: boolean;
}) {
  const {
    state: bootState,
    retry: retryBoot,
    manifestResolved,
    fail: failBoot,
  } = boot;
  const attemptId = bootState.attemptId;
  const [volume, setVolume] = useState<DisplayWork | null>(null);
  if (routeBlocked && volume) setVolume(null);
  const [exhibitTarget, setExhibitTarget] = useState<ExhibitTarget | null>(null);
  const { t } = useTranslation();
  const language = usePageLanguage();
  const audio = useAudioDirector();
  const [manifestResult, setManifestResult] = useState<{
    attemptId: number;
    exhibits: ExhibitManifestItem[];
  } | null>(null);
  const manifest = manifestResult?.attemptId === attemptId ? manifestResult.exhibits : null;
  const [toast, setToast] = useState<SpaceToastState | null>(null);
  const [crosshairPulseNonce, setCrosshairPulseNonce] = useState(0);
  const [projectorSlideCommand, setProjectorSlideCommand] =
    useState<ProjectorSlideCommand | null>(null);
  const [projectorReadout, setProjectorReadout] = useState<ProjectorReadout | null>(null);
  const selector = useSyncExternalStore(exhibitSelector.subscribe, exhibitSelector.getSnapshot, exhibitSelector.getSnapshot);
  const [pointerLocked, setPointerLocked] = useState(false);
  const [pointerLockUnavailable, setPointerLockUnavailable] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const [{ dailyResumePose, sessionResume }] = useState(() => readInitialResume(searchParams));
  const initialResumePose = sessionResume?.pose ?? dailyResumePose;
  const [pastEntrance, setPastEntrance] = useState(() => (initialResumePose?.position[2] ?? -Infinity) >= -21.784);
  const [devFocusExhibitId] = useState<string | null>(() => readDevFocusExhibitId(searchParams));
  const [onboardingStep, setOnboardingStep] = useState<SpaceOnboardingStepId>(
    sessionResume?.onboardingStep ?? (dailyResumePose === null ? "move" : "complete"),
  );
  const [guideRevision, setGuideRevision] = useState(0);
  const stepRef = useRef(onboardingStep);
  const onboardingCompleted = onboardingStep === "complete";
  const lastExplorationPoseAtRef = useRef(0);
  const latestSpacePoseRef = useRef<SpacePlayerPose | null>(initialResumePose);
  const lastDailyResumeSaveAtRef = useRef(0);
  const lastSessionPoseSaveAtRef = useRef(0);
  const projectorSlideCommandNonceRef = useRef(0);
  const devFocusOpenedRef = useRef(false);
  const changeOnboardingStep = useCallback((step: SpaceOnboardingStepId) => {
    stepRef.current = step;
    setOnboardingStep(step);
    if (latestSpacePoseRef.current) writeSpaceSessionPose(undefined, latestSpacePoseRef.current, step);
  }, []);
  useEffect(() => {
    const replay = () => {
      changeOnboardingStep("move");
      setGuideRevision(revision => revision + 1);
    };
    window.addEventListener(SPACE_ONBOARDING_REPLAY_EVENT, replay);
    return () => window.removeEventListener(SPACE_ONBOARDING_REPLAY_EVENT, replay);
  }, [changeOnboardingStep]);
  useEffect(() => {
    if (searchParams.get(SPACE_DAILY_RESUME_RESET_PARAM) !== "1") return;
    const next = new URLSearchParams(searchParams);
    next.delete(SPACE_DAILY_RESUME_RESET_PARAM);
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    const onPointerLockFailed = (event: Event) => {
      const detail = (event as SpacePointerLockFailedEvent).detail;
      const message = detail?.message ?? "";
      const permanent = detail?.permanent ?? isPermanentPointerLockFailure(message);
      if (!permanent) return;
      setPointerLockUnavailable(true);
      setToast({ key: "space.pointerLockFailed" });
    };
    window.addEventListener(SPACE_POINTER_LOCK_FAILED_EVENT, onPointerLockFailed);
    return () => window.removeEventListener(SPACE_POINTER_LOCK_FAILED_EVENT, onPointerLockFailed);
  }, []);

  useEffect(() => {
    const update = () => setPointerLocked(document.pointerLockElement !== null);
    update();
    document.addEventListener("pointerlockchange", update);
    return () => document.removeEventListener("pointerlockchange", update);
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadManifest()
      .then((m) => {
        if (cancelled) return;
        setManifestResult({ attemptId, exhibits: m.exhibits });
        manifestResolved(
          attemptId,
          m.exhibits.filter((exhibit) => exhibit.scene).map((exhibit) => exhibit.exhibitId),
        );
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setManifestResult({ attemptId, exhibits: [] });
        failBoot(attemptId, error);
      });
    return () => {
      cancelled = true;
    };
  }, [attemptId, failBoot, manifestResolved]);

  useEffect(() => {
    if (!entered || routeBlocked || !devFocusExhibitId || manifest === null || devFocusOpenedRef.current) return;
    const found = manifest.find((item) => item.exhibitId === devFocusExhibitId);
    if (!found) return;
    const timer = window.setTimeout(() => {
      devFocusOpenedRef.current = true;
      setVolume(displayWork(found.exhibitId));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [devFocusExhibitId, manifest, entered, routeBlocked]);

  useEffect(() => {
    if (!entered || routeBlocked || volume || !manifest) return;
    const select = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      if (!manifest.some(work => work.exhibitId === id)) return;
      setExhibitTarget(null);
      setVolume(displayWork(id));
      spaceExplorationStore.dispatch({ type: "work-opened", exhibitId: id }, Date.now());
    };
    window.addEventListener("space:select-work", select);
    return () => window.removeEventListener("space:select-work", select);
  }, [entered, routeBlocked, volume, manifest]);

  const dailyResumeSavingEnabled = shouldSaveSpaceDailyResume({
    onboardingCompleted,
    restoredFromDailyResume: dailyResumePose !== null,
  });
  const canSaveDailyResume = entered && dailyResumeSavingEnabled;

  // Activate before first paint, including a fresh onboarding walk.
  const prevEnteredRef = useRef(false);
  const hasEnteredOnceRef = useRef(false);
  useLayoutEffect(() => {
    if (entered && !prevEnteredRef.current) {
      spaceExplorationStore.enterGallery({ restart: hasEnteredOnceRef.current });
      hasEnteredOnceRef.current = true;
    }
    prevEnteredRef.current = entered;
  }, [entered]);

  // 静止任务的外部重置:失焦 / 打开 Overlay / 解除控制
  useEffect(() => {
    const reset = () => spaceExplorationStore.dispatch({ type: "stillness-reset" }, Date.now());
    window.addEventListener("blur", reset);
    return () => window.removeEventListener("blur", reset);
  }, []);

  useEffect(() => {
    if (overlay.isOverlayOpen || !pointerLocked) {
      spaceExplorationStore.dispatch({ type: "stillness-reset" }, Date.now());
    }
  }, [overlay.isOverlayOpen, pointerLocked]);

  // 展品注视目标(仅展品,不含投影仪)
  useEffect(() => {
    spaceExplorationStore.dispatch(
      {
        type: "work-targeted",
        exhibitId:
          exhibitTarget?.interactionKind === "exhibit" ? exhibitTarget.exhibitId : null,
      },
      Date.now(),
    );
  }, [exhibitTarget]);

  const exhibitHintForTarget = exhibitTarget?.interactionKind === "exhibit"
    ? exhibitSummary(exhibitTarget.exhibitId, language)
    : null;

  const handleSpacePoseSample = useCallback(
    (pose: SpacePlayerPose) => {
      latestSpacePoseRef.current = pose;
      if (!pastEntrance && pose.position[2] >= -21.784) setPastEntrance(true);
      const nowMs = Date.now();
      if (nowMs - lastExplorationPoseAtRef.current >= SPACE_EXPLORATION_POSE_INTERVAL_MS) {
        lastExplorationPoseAtRef.current = nowMs;
        spaceExplorationStore.dispatch(
          {
            type: "pose-sampled",
            position: pose.position,
            yawRad: pose.yawRad,
            pitchRad: pose.pitchRad,
          },
          nowMs,
        );
      }
      if (nowMs - lastSessionPoseSaveAtRef.current >= SPACE_DAILY_RESUME_SAVE_INTERVAL_MS) {
        writeSpaceSessionPose(undefined, pose, stepRef.current);
        lastSessionPoseSaveAtRef.current = nowMs;
      }
      if (!canSaveDailyResume) return;
      if (nowMs - lastDailyResumeSaveAtRef.current < SPACE_DAILY_RESUME_SAVE_INTERVAL_MS) return;
      writeSpaceDailyResume(undefined, pose, new Date(nowMs));
      lastDailyResumeSaveAtRef.current = nowMs;
    },
    [canSaveDailyResume, pastEntrance],
  );

  useEffect(() => {
    if (!canSaveDailyResume || !latestSpacePoseRef.current) return;
    const nowMs = Date.now();
    writeSpaceDailyResume(undefined, latestSpacePoseRef.current, new Date(nowMs));
    lastDailyResumeSaveAtRef.current = nowMs;
  }, [canSaveDailyResume]);

  useEffect(() => {
    const saveBeforePageHide = () => {
      flushSpacePoseOnPageHide({
        dailyResumeEnabled: dailyResumeSavingEnabled,
        pose: latestSpacePoseRef.current,
        writeDaily: (pose) => writeSpaceDailyResume(undefined, pose),
        writeSession: (pose) => writeSpaceSessionPose(undefined, pose, stepRef.current),
      });
    };
    window.addEventListener("pagehide", saveBeforePageHide);
    return () => window.removeEventListener("pagehide", saveBeforePageHide);
  }, [dailyResumeSavingEnabled]);

  const handleFocusExhibit = useCallback(
    (target: WorkExhibitTarget) => {
      if (volume || !canOpenExhibit(target, exhibitSelector.getSnapshot())) return;
      const id = target.exhibitId;
      if (manifest === null) {
        setToast({ key: "space.exhibitLoading" });
        return;
      }
      const found = manifest.find((e) => e.exhibitId === id);
      if (!found) {
        setToast({ key: "space.manifestMissing", values: { id } });
        return;
      }
      flushSync(() => {
        setExhibitTarget(null);
        setVolume(displayWork(id, target.object.userData.animatedSurface === true));
      });
      spaceExplorationStore.dispatch({ type: "work-opened", exhibitId: found.exhibitId }, Date.now());
    },
    [manifest, volume],
  );

  const isHovering = exhibitTarget !== null;
  const canControl = !volume && !routeBlocked && !overlay.isOverlayOpen && !pointerLockUnavailable;
  const controlsEnabled = entered && canControl;
  const pointerControlsEnabled = (entered || movingDuringArrival) && canControl;
  // Mount the guide with the covered scene. Only a controlled frame can count a step.
  const onboardingEnabled = (entered || !!arrival) && canControl && !onboardingCompleted;
  const projectorHintVisible =
    pointerLocked &&
    controlsEnabled &&
    !onboardingEnabled &&
    exhibitTarget?.interactionKind === "projector";
  const storybookHintVisible = pointerLocked && controlsEnabled && !onboardingEnabled &&
    exhibitTarget?.interactionKind === "exhibit" && exhibitTarget.exhibitId === STORYBOOK_EXHIBIT_ID;
  const selectorTargeted = targetsTurntable(exhibitTarget);
  const slotExhibitId = SELECTOR_EXHIBIT_IDS[selector.slot];
  const slotLabel = generatedExhibitLabels[slotExhibitId];
  const slotTitle = exhibitHintForTarget?.exhibitId === slotExhibitId ? exhibitHintForTarget.title : undefined;
  const selectorHintVisible = pointerLocked && controlsEnabled && !onboardingEnabled && selectorTargeted;
  const [storybookPage, setStorybookPage] = useState(STORYBOOK_INITIAL_PAGE);
  useEffect(() => {
    const onPage = (event: Event) => {
      const index = (event as CustomEvent<number>).detail;
      if (Number.isInteger(index) && index >= 0 && index < STORYBOOK_PAGE_COUNT) setStorybookPage(index);
    };
    window.addEventListener(STORYBOOK_PAGE_EVENT, onPage);
    return () => window.removeEventListener(STORYBOOK_PAGE_EVENT, onPage);
  }, []);

  const requestProjectorSlide = useCallback((direction: ProjectorSlideDirection) => {
    setProjectorSlideCommand({
      nonce: ++projectorSlideCommandNonceRef.current,
      direction,
    });
  }, []);

  useEffect(() => {
    if (!selectorHintVisible) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const direction = event.code === "KeyE" ? 1 : event.code === "KeyQ" ? -1 : 0;
      if (!direction || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      if (exhibitSelector.getSnapshot().busy) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (event.defaultPrevented) return;
      event.preventDefault();
      if (selectorOpeningOccupied(latestSpacePoseRef.current?.position ?? null)) {
        setToast({ key: "space.selector.occupied" });
        return;
      }
      if (exhibitSelector.request(direction)) {
        audio.playExhibitCue({ kind: "selector", slot: exhibitSelector.getSnapshot().target });
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [audio, selectorHintVisible]);

  useEffect(() => {
    if (!projectorHintVisible) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.code === "KeyE") {
        event.preventDefault();
        requestProjectorSlide("next");
      }
      if (event.code === "KeyQ") {
        event.preventDefault();
        requestProjectorSlide("previous");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [projectorHintVisible, requestProjectorSlide]);

  const handleEmptyClick = useCallback(() => {
    if (!controlsEnabled) return;
    setCrosshairPulseNonce((n) => n + 1);
  }, [controlsEnabled]);

  const dismissToast = useCallback(() => {
    setToast(current => current === toast ? null : current);
  }, [toast]);
  const toastMessage = toast ? (toast.values ? t(toast.key, toast.values) : t(toast.key)) : null;

  return (
    <>
      <SpaceCanvasHost
        boot={boot}
        paused={routeBlocked || !!volume}
        initialPose={initialResumePose}
        latestPoseRef={latestSpacePoseRef}
        onCanvasReady={onCanvasReady}
        session={{
          arrival,
          exhibitTarget,
          onTargetChange: setExhibitTarget,
          loadExhibits,
          exhibits: manifest,
          pointerControlsEnabled,
          controlsEnabled,
          focusEnabled: controlsEnabled && pointerLocked,
          projectorCommand: projectorSlideCommand,
          onProjectorReadout: setProjectorReadout,
          onFocusExhibit: handleFocusExhibit,
          onEmptyClick: handleEmptyClick,
          onboardingEnabled,
          onPoseSample: handleSpacePoseSample,
          onboardingRun: { revision: guideRevision, step: onboardingStep, canPractice: pointerControlsEnabled && pointerLocked, onStepChange: changeOnboardingStep },
        }}
        renderSurfaces={({ error, loading }) => (
          <>
            <SpaceHud
              pastEntrance={pastEntrance}
              aimObject={exhibitTarget?.object}
              entered={entered}
              overlayOpen={overlay.isOverlayOpen || !!volume}
              pointerLocked={pointerControlsEnabled && pointerLocked}
              isHovering={isHovering}
              crosshairPulseNonce={crosshairPulseNonce}
              projectorHintVisible={projectorHintVisible || storybookHintVisible || selectorHintVisible}
              projectorReadout={selectorHintVisible ? {
                caption: selector.busy
                  ? { en: `${SELECTOR_SLOT_NAMES[selector.slot]} → ${SELECTOR_SLOT_NAMES[selector.target]}`, zh: `${SELECTOR_SLOT_NAMES[selector.slot]} → ${SELECTOR_SLOT_NAMES[selector.target]}` }
                  : {
                      en: `${SELECTOR_SLOT_NAMES[selector.slot]} · ${slotTitle ?? slotLabel.en}`,
                      zh: `${SELECTOR_SLOT_NAMES[selector.slot]} · ${slotTitle ?? slotLabel.zh}`,
                    },
              } : storybookHintVisible ? { caption: { en: `${storybookPage + 1} / ${STORYBOOK_PAGE_COUNT}`, zh: `${storybookPage + 1} / ${STORYBOOK_PAGE_COUNT}` } } : projectorReadout}
              selectorHint={selectorHintVisible}
              selectorBusy={selector.busy}
              toastMessage={toastMessage}
              toastDurationMs={toast?.key === "space.pointerLockFailed" ? 5200 : 2200}
              onToastDone={dismissToast}
              rendererFailed={error !== null}
              rendererLoading={loading}
              poseRef={latestSpacePoseRef}
              routeBlocked={routeBlocked}
              exhibitHint={exhibitHintForTarget}
              loadedItems={
                bootState.items.loaded + bootState.items.failed + bootState.items.deferred
              }
              totalItems={bootState.phase === "booting" ? bootState.items.total : 0}
              bootFailed={bootState.phase === "failed"}
              bootError={bootState.error}
              onRetryBoot={retryBoot}
            />
          </>
        )}
      />
      {volume && <WorkVolume work={volume} language={language} onClose={() => setVolume(null)} />}
    </>
  );
}
