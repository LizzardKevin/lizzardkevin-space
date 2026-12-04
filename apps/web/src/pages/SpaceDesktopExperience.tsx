import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import type { ExhibitTarget } from "../exhibits/exhibitTarget";
import { loadManifest } from "../exhibits/manifest";
import type { ExhibitManifestItem } from "../exhibits/manifest";
import type { ProjectorReadout, ProjectorSlideCommand, ProjectorSlideDirection } from "../scenes/projector/projectorSlides";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { SpaceCanvasHost } from "../space/SpaceCanvasHost";
import { SpaceHud } from "../space/SpaceHud";
import { useAudioDirector } from "../audio/useAudioDirector";
import { generatedExhibitLabels } from "../generated/exhibitLabels.generated";
import { STORYBOOK_EXHIBIT_ID, STORYBOOK_INITIAL_PAGE, STORYBOOK_PAGE_COUNT, STORYBOOK_PAGE_EVENT } from "../storybook/storybookAssets";
import {
  SELECTOR_EXHIBIT_IDS, exhibitSelector, isSelectorExhibitActive, selectorExhibitSlot, SELECTOR_SLOT_NAMES, selectorOpeningOccupied,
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
import {
  fetchExhibitContentSummary,
  pickExhibitLocalizedText,
} from "../space/exhibitContentSummary";
import type { SpaceBootController } from "../boot/useSpaceBootController";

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
  entered,
  overlay,
  loadExhibits,
  onNavigateToWork,
  onCanvasReady,
  routeBlocked,
}: {
  boot: SpaceBootController;
  entered: boolean;
  overlay: { isOverlayOpen: boolean };
  loadExhibits: boolean;
  onNavigateToWork: (exhibitId: string) => void;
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
  const [exhibitTarget, setExhibitTarget] = useState<ExhibitTarget | null>(null);
  const { t, i18n } = useTranslation();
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
    if (!devFocusExhibitId || manifest === null || devFocusOpenedRef.current) return;
    const found = manifest.find((item) => item.exhibitId === devFocusExhibitId);
    if (!found) return;
    devFocusOpenedRef.current = true;
    const timer = window.setTimeout(() => {
      onNavigateToWork(found.exhibitId);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [devFocusExhibitId, manifest, onNavigateToWork]);

  const dailyResumeSavingEnabled = shouldSaveSpaceDailyResume({
    onboardingCompleted,
    restoredFromDailyResume: dailyResumePose !== null,
  });
  const canSaveDailyResume = entered && dailyResumeSavingEnabled;

  // 探索提示:新手引导完成 → armed;从 Lobby 重新进入 → 重置待重抽
  useEffect(() => {
    if (onboardingCompleted) spaceExplorationStore.notifyOnboardingCompleted();
  }, [onboardingCompleted]);

  const prevEnteredRef = useRef(entered);
  const hasEnteredOnceRef = useRef(false);
  useEffect(() => {
    if (entered && !prevEnteredRef.current) {
      // 仅“从 Lobby 返回后再进”才算会话重开;页面加载后的首次进入不打断恢复状态。
      if (hasEnteredOnceRef.current) spaceExplorationStore.notifySessionRestart();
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

  // 悬停展品的 title/subtitle:按需拉 content.json;目标丢失/更换在渲染期过滤
  const [exhibitHint, setExhibitHint] = useState<{
    exhibitId: string;
    title: string;
    subtitle: string;
  } | null>(null);
  useEffect(() => {
    const target = exhibitTarget?.interactionKind === "exhibit" ? exhibitTarget : null;
    if (!target) return;
    let cancelled = false;
    const language = i18n.resolvedLanguage ?? i18n.language;
    fetchExhibitContentSummary(target.exhibitId).then((summary) => {
      if (cancelled || !summary) return;
      setExhibitHint({
        exhibitId: target.exhibitId,
        title: pickExhibitLocalizedText(summary.title, language),
        subtitle: pickExhibitLocalizedText(summary.subtitle, language),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [exhibitTarget, i18n.resolvedLanguage, i18n.language]);
  const exhibitHintForTarget =
    exhibitHint &&
    exhibitTarget?.interactionKind === "exhibit" &&
    exhibitHint.exhibitId === exhibitTarget.exhibitId
      ? exhibitHint
      : null;

  const handleSpacePoseSample = useCallback(
    (pose: SpacePlayerPose) => {
      latestSpacePoseRef.current = pose;
      const nowMs = Date.now();
      if (nowMs - lastExplorationPoseAtRef.current >= SPACE_EXPLORATION_POSE_INTERVAL_MS) {
        lastExplorationPoseAtRef.current = nowMs;
        spaceExplorationStore.maybeActivateAt(pose.position);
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
    [canSaveDailyResume],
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
    (id: string) => {
      if (!isSelectorExhibitActive(id, exhibitSelector.getSnapshot())) return;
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
      });
      spaceExplorationStore.dispatch({ type: "work-opened", exhibitId: found.exhibitId }, Date.now());
      onNavigateToWork(found.exhibitId);
      if (document.pointerLockElement) {
        document.exitPointerLock();
      }
    },
    [manifest, onNavigateToWork],
  );

  const isHovering = exhibitTarget !== null;
  const spaceSurfaceVisible = entered && !routeBlocked && !overlay.isOverlayOpen;
  const controlsEnabled =
    spaceSurfaceVisible && !pointerLockUnavailable;
  const pointerControlsEnabled = controlsEnabled;
  const onboardingEnabled =
    controlsEnabled && !onboardingCompleted;
  const projectorHintVisible =
    pointerLocked &&
    controlsEnabled &&
    !onboardingEnabled &&
    exhibitTarget?.interactionKind === "projector";
  const storybookHintVisible = pointerLocked && controlsEnabled && !onboardingEnabled &&
    exhibitTarget?.interactionKind === "exhibit" && exhibitTarget.exhibitId === STORYBOOK_EXHIBIT_ID;
  const selectorTargeted = exhibitTarget?.interactionKind === "selector" ||
    (exhibitTarget?.interactionKind === "exhibit" && selectorExhibitSlot(exhibitTarget.exhibitId) >= 0);
  const slotExhibitId = SELECTOR_EXHIBIT_IDS[selector.slot];
  const slotLabel = slotExhibitId ? generatedExhibitLabels[slotExhibitId] : null;
  const selectorHintVisible = pointerLocked && controlsEnabled && !onboardingEnabled && (selector.busy || selectorTargeted);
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
    if (!pointerLocked || !controlsEnabled || onboardingEnabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const direction = event.code === "KeyE" ? 1 : event.code === "KeyQ" ? -1 : 0;
      if (!direction || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      if (exhibitSelector.getSnapshot().busy) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (!selectorTargeted || event.defaultPrevented) return;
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
  }, [audio, pointerLocked, controlsEnabled, onboardingEnabled, selectorTargeted]);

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

  const toastMessage = toast ? (toast.values ? t(toast.key, toast.values) : t(toast.key)) : null;

  return (
    <>
      <SpaceCanvasHost
        boot={boot}
        paused={routeBlocked}
        initialPose={initialResumePose}
        latestPoseRef={latestSpacePoseRef}
        onCanvasReady={onCanvasReady}
        session={{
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
          onboardingRun: { revision: guideRevision, step: onboardingStep, canPractice: pointerLocked, onStepChange: changeOnboardingStep },
        }}
        renderSurfaces={({ error, loading }) => (
          <>
            <SpaceHud
              entered={entered}
              overlayOpen={overlay.isOverlayOpen}
              pointerLocked={pointerLocked}
              isHovering={isHovering}
              crosshairPulseNonce={crosshairPulseNonce}
              projectorHintVisible={projectorHintVisible || storybookHintVisible || selectorHintVisible}
              projectorReadout={selectorHintVisible ? {
                caption: selector.busy
                  ? { en: `${SELECTOR_SLOT_NAMES[selector.slot]} → ${SELECTOR_SLOT_NAMES[selector.target]}`, zh: `${SELECTOR_SLOT_NAMES[selector.slot]} → ${SELECTOR_SLOT_NAMES[selector.target]}` }
                  : slotLabel
                    ? { en: `${SELECTOR_SLOT_NAMES[selector.slot]} · ${slotLabel.en}`, zh: `${SELECTOR_SLOT_NAMES[selector.slot]} · ${slotLabel.zh}` }
                    : { en: `${SELECTOR_SLOT_NAMES[selector.slot]} · ${t("space.selector.pending")}`, zh: `${SELECTOR_SLOT_NAMES[selector.slot]} · ${t("space.selector.pending")}` },
              } : storybookHintVisible ? { caption: { en: `${storybookPage + 1} / ${STORYBOOK_PAGE_COUNT}`, zh: `${storybookPage + 1} / ${STORYBOOK_PAGE_COUNT}` } } : projectorReadout}
              selectorHint={selectorHintVisible}
              selectorBusy={selector.busy}
              toastMessage={toastMessage}
              toastDurationMs={toast?.key === "space.pointerLockFailed" ? 5200 : 2200}
              onToastDone={() => setToast(null)}
              rendererFailed={error !== null}
              rendererLoading={loading}
              poseRef={latestSpacePoseRef}
              onboardingCompleted={onboardingCompleted}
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
    </>
  );
}
