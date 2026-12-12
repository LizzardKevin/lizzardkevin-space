import { Crosshair } from "../components/Crosshair";
import { Toast } from "../components/Toast";
import { SpaceCursorOverlay } from "../cursor/SpaceCursorOverlay";
import { PlaybackBar } from "../media/PlaybackBar";
import { WebGPUUnavailable } from "../rendering/WebGPUUnavailable";
import { SpaceMovementDebugOverlay } from "../scenes/debug/SpaceMovementDebugOverlay";
import { useTranslation } from "react-i18next";
import type { RefObject } from "react";
import type { ProjectorReadout } from "../scenes/projector/projectorSlides";
import { normalizeSupportedLanguage } from "../i18n/resolveInitialLanguage";
import { SpaceQuestHud } from "./quests/SpaceQuestHud";
import { SpaceMinimap } from "./minimap/SpaceMinimap";
import type { SpacePlayerPose } from "./spaceDailyResume";

type SpaceHudProps = {
  entered: boolean;
  overlayOpen: boolean;
  pointerLocked: boolean;
  isHovering: boolean;
  crosshairPulseNonce: number;
  projectorHintVisible: boolean;
  projectorReadout: ProjectorReadout | null;
  selectorHint: boolean;
  selectorBusy: boolean;
  toastMessage: string | null;
  toastDurationMs: number;
  onToastDone: () => void;
  rendererFailed: boolean;
  rendererLoading: boolean;
  loadedItems: number;
  totalItems: number;
  bootFailed: boolean;
  bootError: string | null;
  onRetryBoot: () => void;
  poseRef: RefObject<SpacePlayerPose | null>;
  onboardingCompleted: boolean;
  routeBlocked: boolean;
  exhibitHint: { exhibitId: string; title: string; subtitle: string } | null;
};

function ProjectorControlsHint({ visible, readout, selector, disabled }: { visible: boolean; readout: ProjectorReadout | null; selector: boolean; disabled: boolean }) {
  const { t, i18n } = useTranslation();
  const language = normalizeSupportedLanguage(i18n.resolvedLanguage);
  const caption = readout?.caption;
  if (!visible) return null;
  return (
    <div className="projector-readout">
      {caption ? (
        <p className="projector-readout__caption" aria-live="polite">
          {[caption[language], caption.date].filter(Boolean).join(" · ")}
        </p>
      ) : null}
      <div className="projector-controls-hint" data-disabled={disabled || undefined} data-selector-hint={selector || undefined} aria-hidden>
        <span>{t(selector ? "space.selector.previous" : "space.projector.previous")}</span>
        <span>{t(selector ? "space.selector.next" : "space.projector.next")}</span>
      </div>
    </div>
  );
}

function SpaceBootFailure({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="space-boot-failure" role="alert">
      <div className="space-boot-failure__content">
        <p>{error ?? t("space.rendererUnavailableBody")}</p>
        <button type="button" onClick={onRetry}>{t("space.retry")}</button>
      </div>
    </div>
  );
}

export function SpaceHud({
  entered,
  overlayOpen,
  pointerLocked,
  isHovering,
  crosshairPulseNonce,
  projectorHintVisible,
  projectorReadout,
  selectorHint,
  selectorBusy,
  toastMessage,
  toastDurationMs,
  onToastDone,
  rendererFailed,
  rendererLoading,
  loadedItems,
  totalItems,
  bootFailed,
  bootError,
  onRetryBoot,
  poseRef,
  onboardingCompleted,
  routeBlocked,
  exhibitHint,
}: SpaceHudProps) {
  const { t } = useTranslation();
  // Keep the route guide and visit checklist together while the visitor pauses.
  const widgetsVisible =
    entered &&
    !pointerLocked &&
    !overlayOpen &&
    onboardingCompleted &&
    !routeBlocked &&
    !rendererFailed;
  return (
    <>
      <SpaceCursorOverlay
        enabled
        entered={entered}
        overlayOpen={overlayOpen}
      />
      <SpaceMovementDebugOverlay />
      <Toast message={toastMessage} durationMs={toastDurationMs} onDone={onToastDone} />
      <ProjectorControlsHint visible={projectorHintVisible} readout={projectorReadout} selector={selectorHint} disabled={selectorHint && selectorBusy} />
      <SpaceQuestHud visible={widgetsVisible} />
      <SpaceMinimap poseRef={poseRef} visible={widgetsVisible} />
      {pointerLocked ? (
        <Crosshair isHovering={isHovering} pulseNonce={crosshairPulseNonce} />
      ) : null}
      {pointerLocked && exhibitHint ? (
        <div className="space-exhibit-hint" key={exhibitHint.exhibitId}>
          <span className="space-exhibit-hint__title">{exhibitHint.title}</span>
          {exhibitHint.subtitle ? (
            <span className="space-exhibit-hint__subtitle">{exhibitHint.subtitle}</span>
          ) : null}
        </div>
      ) : null}
      <PlaybackBar />
      {rendererFailed ? <WebGPUUnavailable /> : null}
      {rendererLoading ? (
        <div
          className="space-renderer-loading"
          role="status"
        >
          <span>
            {t("space.loading")}
            <span className="space-renderer-loading-indicator" aria-hidden>•••</span>
          </span>
          {totalItems > 0 ? <span>{loadedItems}/{totalItems}</span> : null}
        </div>
      ) : null}
      {bootFailed ? <SpaceBootFailure error={bootError} onRetry={onRetryBoot} /> : null}
    </>
  );
}
