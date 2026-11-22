import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSpaceVisualSettings } from "../space/spaceVisualSettings";

type SupportedLanguage = "zh" | "en";

export type TopBarTab = "lizzardkevin" | "devStories";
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
}: {
  onOpenTab: (tab: TopBarTab, plate: TopBarPlate) => void;
  onReturnToLobby: () => void;
}) {
  const { i18n, t } = useTranslation();
  const { settings, setQualityPreset } = useSpaceVisualSettings();
  const [activeLanguage, setActiveLanguage] = useState<SupportedLanguage>(() =>
    normalizeLanguage(i18n.resolvedLanguage ?? i18n.language),
  );
  const [isChangingLanguage, setIsChangingLanguage] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const clusterRef = useRef<HTMLDivElement>(null);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const settingsPanelRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const panel = settingsPanelRef.current;
    const trigger = settingsButtonRef.current;
    if (!settingsOpen || !panel || !trigger) return;
    const from = trigger.getBoundingClientRect();
    const to = panel.getBoundingClientRect();
    panel.style.setProperty("--settings-start-x", from.left - to.left + "px");
    panel.style.setProperty("--settings-start-y", from.top - to.top + "px");
    panel.style.setProperty("--settings-start-scale-x", String(from.width / to.width));
    panel.style.setProperty("--settings-start-scale-y", String(from.height / to.height));
  }, [settingsOpen]);

  function openArchive(tab: TopBarTab) {
    const plate = clusterRef.current?.getBoundingClientRect();
    if (plate) onOpenTab(tab, plate);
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

  return (
    <div className="topbar">
      <div ref={clusterRef} className="topbar__cluster">
        <TopButton label={t("nav.lizzardkevin")} onClick={() => openArchive("lizzardkevin")} />
        <TopButton label={t("nav.space")} onClick={onReturnToLobby} spaceWordOrigin />
        <TopButton label={t("nav.devStories")} onClick={() => openArchive("devStories")} />
      </div>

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

      {settingsOpen ? (
        <div ref={settingsPanelRef} className="topbar__settingsPanel" role="dialog" aria-label={settingsLabel}>
          <div className="topbar__settingsRow">
            <span>{languageLabel}</span>
            <div className="topbar__settingsSegment" role="group" aria-label={languageLabel}>
              <button
                type="button"
                aria-pressed={activeLanguage === "en"}
                disabled={isChangingLanguage}
                onClick={() => void changeLanguage("en")}
              >
                EN
              </button>
              <button
                type="button"
                aria-pressed={activeLanguage === "zh"}
                disabled={isChangingLanguage}
                onClick={() => void changeLanguage("zh")}
              >
                中
              </button>
            </div>
          </div>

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

        </div>
      ) : null}
    </div>
  );
}
