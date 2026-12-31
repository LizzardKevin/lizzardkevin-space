import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { isSpacePointerLockActive, resolveSpacePointerLockTarget } from "../space/spacePointerLockTarget";
import { releaseSpacePointerLock, resumeSpaceFirstPersonWithCursorReturn } from "../space/requestSpacePointerLock";
import { MotionSettings } from "./MotionSettings";
import { useSpaceVisualSettings } from "../space/spaceVisualSettings";
import { SPACE_ONBOARDING_REPLAY_EVENT } from "../scenes/onboarding/spaceOnboardingConfig";
import { useAudioDirector } from "../audio/useAudioDirector";
import { DEFAULT_VOLUMES } from "../audio/audioConfig";
import { storeBgmMuted } from "../audio/bgmPreference";
import { SmokeMark } from "./SmokeMark";
import { MACHINE_NAME } from "../space/roomMotion";
import { WorkDirectory } from "../desktop/WorkDirectory";
import { StudioLens } from "../desktop/StudioLens";

type SupportedLanguage = "zh" | "en";

function normalizeLanguage(language: string | undefined): SupportedLanguage {
  return language?.toLowerCase().startsWith("zh") ? "zh" : "en";
}

function writeStoredLanguage(language: SupportedLanguage) {
  try {
    localStorage.setItem("lang", language);
  } catch {
    // Language persistence should never block the visible language switch.
  }
}

function TopButton({
  label,
  onClick,
  current,
  onIntent,
}: {
  label: string;
  onClick: () => void;
  current: boolean;
  onIntent?: () => void;
}) {
  return (
    <button type="button" onClick={current ? undefined : onClick} className="topbar__button"
      aria-current={current ? "page" : undefined} aria-disabled={current} tabIndex={current ? -1 : 0}
      onPointerEnter={!current ? onIntent : undefined} onFocus={!current ? onIntent : undefined}>
      <span className="topbar__buttonLabel">
        {label}<SmokeMark text={label} />
      </span>
    </button>
  );
}

export function TopBar({
  inMachine, onMachine, onSpace, onIntent, bgmEnabled, onSound,
}: {
  inMachine: boolean;
  onMachine: () => void;
  onSpace: () => void;
  onIntent: () => void;
  bgmEnabled: boolean;
  onSound: (enabled: boolean) => void;
}) {
  const { i18n, t } = useTranslation();
  const audio = useAudioDirector();
  function changeBgmEnabled(enabled: boolean) {
    audio.setVolume("bgm", enabled ? DEFAULT_VOLUMES.bgm : 0);
    storeBgmMuted(!enabled);
    onSound(enabled);
  }
  const { settings, setQualityPreset, setMotionBlurEnabled } = useSpaceVisualSettings();
  const [activeLanguage, setActiveLanguage] = useState<SupportedLanguage>(() =>
    normalizeLanguage(i18n.resolvedLanguage ?? i18n.language),
  );
  const [isChangingLanguage, setIsChangingLanguage] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [motionOpen, setMotionOpen] = useState(false);
  const motionButtonRef = useRef<HTMLButtonElement>(null);
  const settingsRef = useRef<HTMLDivElement>(null);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);

  const resumeGallery = useCallback(() => {
    setSettingsOpen(false);
    resumeSpaceFirstPersonWithCursorReturn();
  }, []);

  useEffect(() => {
    if (inMachine) return;
    const toggleMotion = (event: KeyboardEvent) => {
      if (event.key !== "F2" || event.repeat || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (document.querySelector(".work-volume, dialog[open], [data-ark-lightbox]")) return;
      event.preventDefault();
      if (settingsOpen && motionOpen) {
        resumeGallery();
      } else {
        releaseSpacePointerLock();
        setMotionOpen(true);
        setSettingsOpen(true);
      }
    };
    window.addEventListener("keydown", toggleMotion);
    return () => window.removeEventListener("keydown", toggleMotion);
  }, [settingsOpen, motionOpen, resumeGallery, inMachine]);

  useLayoutEffect(() => {
    if (settingsOpen && motionOpen) motionButtonRef.current?.focus({ preventScroll: true });
  }, [settingsOpen, motionOpen]);

  useEffect(() => {
    if (!settingsOpen) return;
    const closeOnFirstPerson = () => {
      if (isSpacePointerLockActive(resolveSpacePointerLockTarget())) {
        setSettingsOpen(false);
      }
    };
    const closeOutside = (event: Event) => {
      if (event.target instanceof Node && !settingsRef.current?.contains(event.target)) setSettingsOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setSettingsOpen(false);
      settingsButtonRef.current?.focus();
    };
    document.addEventListener("pointerlockchange", closeOnFirstPerson);
    document.addEventListener("keydown", closeOnEscape);
    document.addEventListener("focusin", closeOutside);
    document.addEventListener("pointerdown", closeOutside, true);
    return () => {
      document.removeEventListener("pointerlockchange", closeOnFirstPerson);
      document.removeEventListener("keydown", closeOnEscape);
      document.removeEventListener("focusin", closeOutside);
      document.removeEventListener("pointerdown", closeOutside, true);
    };
  }, [settingsOpen]);

  useEffect(() => {
    const syncLanguage = (language: string) => {
      const next = normalizeLanguage(language);
      setActiveLanguage(next);
      document.documentElement.lang = next;
    };

    syncLanguage(i18n.resolvedLanguage ?? i18n.language);
    i18n.on("languageChanged", syncLanguage);
    return () => {
      i18n.off("languageChanged", syncLanguage);
    };
  }, [i18n]);

  const changeLanguage = useCallback(
    async (next: SupportedLanguage) => {
      if (isChangingLanguage || next === activeLanguage) return;
      setIsChangingLanguage(true);
      try {
        await i18n.changeLanguage(next);
        writeStoredLanguage(next);
        document.documentElement.lang = next;
        setActiveLanguage(next);
      } finally {
        setIsChangingLanguage(false);
      }
    },
    [activeLanguage, i18n, isChangingLanguage],
  );

  const settingsLabel = t("settings.label");
  const languageLabel = t("settings.language");
  const qualityLabel = t("settings.quality");
  const fullLabel = t("settings.qualityFull");
  const simplifiedLabel = t("settings.qualitySimplified");
  const motionBlurLabel = t("settings.motionBlur");
  const motionBlurOnLabel = t("settings.motionBlurOn");
  const motionBlurOffLabel = t("settings.motionBlurOff");

  return (
    <div className="topbar">
      <WorkDirectory key={String(inMachine)} studio={inMachine} zh={activeLanguage === "zh"} />
      <div className="topbar__cluster">
        <TopButton label={t("nav.space")} current={!inMachine} onClick={onSpace} />
        <TopButton label={MACHINE_NAME} current={inMachine} onClick={onMachine} onIntent={onIntent} />
      </div>

      <div ref={settingsRef} className="topbar__settings" data-open={settingsOpen}>
        <button
          type="button"
          ref={settingsButtonRef}
          aria-expanded={settingsOpen}
          aria-label={settingsLabel}
          onClick={() => setSettingsOpen((open) => !open)}
          className="topbar__settingsButton"
        >
          <span className="topbar__settingsIcon" aria-hidden="true">
            <SmokeMark icon="sliders" />
          </span>
        </button>

        <div
          className="topbar__settingsPanel"
          data-motion={motionOpen}
          role="dialog"
          aria-label={motionOpen ? t("settings.motion.label") : settingsLabel}
          aria-hidden={!settingsOpen}
          inert={!settingsOpen}
        >
          {!inMachine && <div className="motion-menu">
            <button
              ref={motionButtonRef}
              type="button"
              className="topbar__replayControls"
              aria-expanded={motionOpen}
              aria-keyshortcuts="F2"
              onClick={() => setMotionOpen(open => !open)}
            >
              {motionOpen ? "‹ " + settingsLabel : t("settings.motion.label")}
              {!motionOpen && <kbd>F2</kbd>}
            </button>
            {motionOpen && (
              <button type="button" className="topbar__replayControls" onClick={resumeGallery}>
                {t("settings.motion.resume")} <kbd>F2</kbd>
              </button>
            )}
          </div>}
          {motionOpen ? <MotionSettings visible={settingsOpen} /> : (
            <>
              <div className="topbar__settingsRow">
                <span>{languageLabel}</span>
                <div className="topbar__settingsSegment" role="group" aria-label={languageLabel}>
                  <button
                    type="button"
                    aria-pressed={activeLanguage === "en"}
                    aria-disabled={isChangingLanguage}
                    onClick={() => void changeLanguage("en")}
                  >
                    EN
                  </button>
                  <button
                    type="button"
                    aria-pressed={activeLanguage === "zh"}
                    aria-disabled={isChangingLanguage}
                    onClick={() => void changeLanguage("zh")}
                  >
                    中
                  </button>
                </div>
              </div>

              {inMachine && <StudioLens zh={activeLanguage === "zh"} />}
              <button
                type="button"
                className="topbar__replayControls"
                onClick={() => {
                  setSettingsOpen(false);
                  settingsButtonRef.current?.focus();
                  window.dispatchEvent(new Event(SPACE_ONBOARDING_REPLAY_EVENT));
                }}
              >
                {t("settings.replayControls")}
              </button>
              <div className="topbar__settingsRow">
                <span>{qualityLabel}</span>
                <div className="topbar__settingsSegment" role="group" aria-label={qualityLabel}>
                  <button
                    type="button"
                    aria-pressed={settings.qualityPreset === "full"}
                    onClick={() => setQualityPreset("full")}
                  >
                    {fullLabel}
                  </button>
                  <button
                    type="button"
                    aria-pressed={settings.qualityPreset === "simplified"}
                    onClick={() => setQualityPreset("simplified")}
                  >
                    {simplifiedLabel}
                  </button>
                </div>
              </div>

              <div className="topbar__settingsRow">
                <span>{motionBlurLabel}</span>
                <div className="topbar__settingsSegment" role="group" aria-label={motionBlurLabel}>
                  <button
                    type="button"
                    aria-pressed={settings.motionBlur}
                    onClick={() => setMotionBlurEnabled(true)}
                  >
                    {motionBlurOnLabel}
                  </button>
                  <button
                    type="button"
                    aria-pressed={!settings.motionBlur}
                    onClick={() => setMotionBlurEnabled(false)}
                  >
                    {motionBlurOffLabel}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
      <button
        type="button"
        className="topbar__music"
        aria-label={t("settings.backgroundMusic")}
        title={t("settings.backgroundMusic")}
        aria-pressed={bgmEnabled}
        onClick={() => changeBgmEnabled(!bgmEnabled)}
      >
        <span className="topbar__musicIcon" aria-hidden="true">
          <SmokeMark icon={bgmEnabled ? "sound" : "silent"} />
        </span>
      </button>
    </div>
  );
}
