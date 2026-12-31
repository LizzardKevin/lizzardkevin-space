import { useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { usePageLanguage } from "../i18n/usePageLanguage";
import { usePageTitle } from "../app/usePageTitle";
import { useLanguagePixels } from "../mobile/languagePixels";
import { changeStudioTheme } from "../mobile/StudioAtmosphere";
import { Studio, Icon } from "../mobile/Studio";
import type { MobileRouteView } from "../mobile/mobileRouteView";

const systemTheme = "(prefers-color-scheme: dark)";
function initialDark() { return matchMedia(systemTheme).matches; }

function save(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* Preferences remain in this session. */ }
}

export function MobileExperience({ routeView }: { routeView: MobileRouteView }) {
  const { i18n, t } = useTranslation();
  const language = usePageLanguage();
  const zh = language === "zh";
  const navigate = useNavigate();
  const { state } = useLocation();
  const { kind } = routeView;
  const visible = kind !== "not-found";
  const root = useRef<HTMLDivElement>(null);
  const [dark, setDark] = useState(initialDark);
  const switchInk = useLanguagePixels(root);
  useLayoutEffect(() => {
    const media = matchMedia(systemTheme);
    const followSystem = () => {
      setDark(media.matches);
    };
    media.addEventListener("change", followSystem);
    return () => media.removeEventListener("change", followSystem);
  }, []);
  useLayoutEffect(() => {
    const tag = document.querySelector('meta[name="theme-color"]');
    tag?.setAttribute("content", dark ? "#272829" : "#ededea");
  }, [dark]);
  const work = routeView.kind === "work" ? routeView.work : undefined;
  const archive = kind === "profile" || kind === "journal" ? kind : undefined;
  const heading = work ? work.title[language]
    : kind === "works" ? (zh ? "全部作品" : "All works")
    : kind === "profile" ? (zh ? "个人简介" : "Profile")
    : kind === "journal" ? (zh ? "开发日志" : "Dev Stories")
    : kind === "not-found" ? t("route.notFound") : "STUDIO";
  usePageTitle(language, heading, work ? { id: work.id, description: zh ? work.note : work.noteEn } : undefined);

  function back() {
    if (state?.reading || state?.fromStudio) navigate(-1);
    else navigate("/", { replace: true });
  }
  const tools = <>
    <button className="studio-language" onClick={() => switchInk(() => {
      const next = zh ? "en" : "zh";
      save("lang", next);
      void i18n.changeLanguage(next);
    })}
      aria-label={zh ? "切换到英文" : "Switch to Chinese"}><span>{zh ? "EN" : "中"}</span></button>
    <button className="studio-theme" aria-label={zh ? "深色模式" : "Dark mode"} aria-pressed={dark}
      onClick={event => {
        const box = event.currentTarget.getBoundingClientRect();
        const x = event.detail ? event.clientX : box.left + box.width / 2;
        const y = event.detail ? event.clientY : box.top + box.height / 2;
        changeStudioTheme(root.current!, x, y, !dark, () => setDark(!dark));
      }}>
      <svg viewBox="0 0 20 20" width="19" height="19" aria-hidden="true">
        <circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="2" fill="none"/>
        <path d="M10 2a8 8 0 0 0 0 16Z" fill="currentColor"/>
      </svg>
    </button>
  </>;
  return <div ref={root} className="mobile-studio" data-theme={dark ? "dark" : "light"} data-page={kind} lang={language}
    onPointerDownCapture={event => { event.currentTarget.dataset.input = event.pointerType; }}
    onKeyDownCapture={event => { if (event.key === "Tab") delete event.currentTarget.dataset.input; }}>
    {visible && <Studio visible={visible} directory={kind === "works"} language={language} dark={dark} tools={tools} onBack={back}
      work={work} archive={archive} anchor={"anchor" in routeView ? routeView.anchor : undefined} />}
    {!visible && <>
      <header className="studio-header">
        <button className="studio-back" aria-label={zh ? "返回" : "Back"} onClick={back}><Icon name="back" /></button>
        <Link to="/" className="studio-wordmark">STUDIO</Link>
        <div className="studio-tools">{tools}</div>
      </header>
      <main className="studio-reader">
        <div className="studio-page">
          <h1>{heading}</h1>
          <div className="studio-links" data-route-not-found>
            <Link to="/works"><span>{t("route.browseWorks")}</span><Icon name="arrow"/></Link>
            <Link to="/profile"><span>{t("route.viewProfile")}</span><Icon name="arrow"/></Link>
          </div>
        </div>
      </main>
    </>}
  </div>;
}
