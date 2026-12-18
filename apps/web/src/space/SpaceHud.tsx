import { Crosshair } from "../components/Crosshair";
import { Toast } from "../components/Toast";
import { SpaceCursorOverlay } from "../cursor/SpaceCursorOverlay";
import { PlaybackBar } from "../media/PlaybackBar";
import { WebGPUUnavailable } from "../rendering/WebGPUUnavailable";
import { SpaceMovementDebugOverlay } from "../scenes/debug/SpaceMovementDebugOverlay";
import { useTranslation } from "react-i18next";
import { useLayoutEffect, useRef, type RefObject } from "react";
import type { Object3D } from "three";
import { bindFrameCaption } from "./frameCaption";
import type { ProjectorReadout } from "../scenes/projector/projectorSlides";
import { normalizeSupportedLanguage } from "../i18n/resolveInitialLanguage";
import { SpaceQuestHud } from "./quests/SpaceQuestHud";
import { SpaceMinimap } from "./minimap/SpaceMinimap";
import type { SpacePlayerPose } from "./spaceDailyResume";

type SpaceHudProps = {
  pastEntrance: boolean;
  aimObject?: Object3D;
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
  routeBlocked: boolean;
  exhibitHint: { exhibitId: string; title: string; subtitle: string } | null;
};

function FocusLabel({
  aimObject, exhibitHint, projectorHintVisible, projectorReadout, selectorHint, selectorBusy,
}: Pick<SpaceHudProps, "aimObject" | "exhibitHint" | "projectorHintVisible" | "projectorReadout" | "selectorHint" | "selectorBusy">) {
  const { t, i18n } = useTranslation();
  const language = normalizeSupportedLanguage(i18n.resolvedLanguage);
  const caption = projectorHintVisible ? projectorReadout?.caption : undefined;
  const turning = selectorHint && selectorBusy;
  const work = turning ? null : exhibitHint;
  const ref = useRef<HTMLDivElement>(null);
  const shown = !!work || projectorHintVisible;
  useLayoutEffect(() => {
    if (ref.current && aimObject) return bindFrameCaption(aimObject, ref.current);
  }, [aimObject, shown]);
  if (!shown) return null;

  // The turntable caption already contains the station letter and work title.
  const label = caption && [caption[language], caption.date].filter(Boolean).join(" · ");
  const title = selectorHint ? label : work?.title;
  return (
    <div ref={ref} className="space-exhibit-hint"
      data-photo={(projectorHintVisible && !selectorHint) || work?.exhibitId === "music_peekaboo_live" || undefined}
      data-openable={Boolean(work) || undefined} aria-live="polite" aria-atomic="true">
      {title && <span className="space-exhibit-hint__title">{title}</span>}
      {work?.subtitle && <span className="space-exhibit-hint__subtitle">{work.subtitle}</span>}
      {projectorHintVisible && (
        <div className="projector-readout">
          {!selectorHint && label && <span className="projector-readout__caption">{label}</span>}
          <div className="projector-controls-hint" data-disabled={turning || undefined}
            data-selector-hint={selectorHint || undefined}>
            <span>{t(selectorHint ? "space.selector.previous" : "space.projector.previous")}</span>
            <span>{t(selectorHint ? "space.selector.next" : "space.projector.next")}</span>
          </div>
        </div>
      )}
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
  pastEntrance,
  aimObject,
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
  routeBlocked,
  exhibitHint,
}: SpaceHudProps) {
  const { t } = useTranslation();
  // The plan and checklist stay with the visit, even when the pointer is released.
  const widgetsVisible = entered && !overlayOpen && !routeBlocked && !rendererFailed;
  return (
    <>
      <SpaceCursorOverlay
        enabled
        entered={entered}
        overlayOpen={overlayOpen}
      />
      <SpaceMovementDebugOverlay />
      <Toast message={toastMessage} durationMs={toastDurationMs} onDone={onToastDone} />
      <SpaceQuestHud visible={widgetsVisible && pastEntrance} />
      <SpaceMinimap poseRef={poseRef} visible={widgetsVisible && pastEntrance} />
      {pointerLocked ? (
        <Crosshair isHovering={isHovering} pulseNonce={crosshairPulseNonce} />
      ) : null}
      {pointerLocked && widgetsVisible && (
        <FocusLabel {...{ aimObject, exhibitHint, projectorHintVisible, projectorReadout, selectorHint, selectorBusy }} />
      )}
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
