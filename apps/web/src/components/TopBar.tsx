import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { isSpacePointerLockActive, resolveSpacePointerLockTarget } from "../space/spacePointerLockTarget";
import { useSpaceVisualSettings } from "../space/spaceVisualSettings";
import { SPACE_ONBOARDING_REPLAY_EVENT } from "../scenes/onboarding/spaceOnboardingConfig";
import { useAudioDirector } from "../audio/useAudioDirector";
import { DEFAULT_VOLUMES } from "../audio/audioConfig";
import { storeBgmMuted } from "../audio/bgmPreference";

type SupportedLanguage = "zh" | "en";

export type TopBarTab = "profile" | "works" | "devStories";
export type TopBarPlate = Pick<DOMRectReadOnly, "left" | "top" | "right" | "bottom">;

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
  spaceWordOrigin = false,
}: {
  label: string;
  onClick: () => void;
  spaceWordOrigin?: boolean;
}) {
  return (
    <button type="button" onClick={onClick} className="topbar__button">
      <span className="topbar__buttonLabel" data-space-word-origin={spaceWordOrigin ? "true" : undefined}>
        {label}
      </span>
    </button>
  );
}

export function TopBar({
  onOpenTab,
  onReturnToLobby,
  onPlateReady,
}: {
  onOpenTab: (tab: TopBarTab, plate: TopBarPlate) => void;
  onReturnToLobby: (plate: TopBarPlate) => void;
  onPlateReady?: (plate: TopBarPlate) => void;
}) {
  const { i18n, t } = useTranslation();
  const audio = useAudioDirector();
  const [bgmEnabled, setBgmEnabled] = useState(() => audio.getVolume("bgm") > 0);
  function changeBgmEnabled(enabled: boolean) {
    audio.setVolume("bgm", enabled ? DEFAULT_VOLUMES.bgm : 0);
    storeBgmMuted(!enabled);
    setBgmEnabled(enabled);
  }
  const { settings, setQualityPreset, setMotionBlurEnabled } = useSpaceVisualSettings();
  const [activeLanguage, setActiveLanguage] = useState<SupportedLanguage>(() =>
    normalizeLanguage(i18n.resolvedLanguage ?? i18n.language),
  );
  const [isChangingLanguage, setIsChangingLanguage] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const clusterRef = useRef<HTMLDivElement>(null);
  const settingsRef = useRef<HTMLDivElement>(null);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const plate = clusterRef.current?.getBoundingClientRect();
    if (plate) onPlateReady?.(plate);
  }, [onPlateReady]);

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

  function activateNav(tab: TopBarTab | "space") {
    const plate = clusterRef.current?.getBoundingClientRect();
    if (!plate) return;
    if (tab === "space") onReturnToLobby(plate);
    else onOpenTab(tab, plate);
  }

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
      <div ref={clusterRef} className="topbar__cluster">
        <TopButton label={t("nav.space")} onClick={() => activateNav("space")} spaceWordOrigin />
        <TopButton label={t("nav.works")} onClick={() => activateNav("works")} />
        <TopButton label={t("nav.lizzardkevin")} onClick={() => activateNav("profile")} />
        <TopButton label={t("nav.devStories")} onClick={() => activateNav("devStories")} />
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
            <i />
            <i />
            <i />
          </span>
        </button>

        <div
          className="topbar__settingsPanel"
          role="dialog"
          aria-label={settingsLabel}
          aria-hidden={!settingsOpen}
          inert={!settingsOpen}
        >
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
        <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true" fill="none"
          stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round">
          <path d="M4 9h4l5-5v16l-5-5H4z" />
          {bgmEnabled ? <path d="M16 8a6.4 6.4 0 0 1 0 8m3-11a11 11 0 0 1 0 14"/> : <path d="m17 10 5 5m0-5-5 5"/>}
        </svg>
      </button>
    </div>
  );
}
