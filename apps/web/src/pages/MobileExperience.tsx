import { useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { usePageLanguage } from "../i18n/usePageLanguage";
import { usePageTitle } from "../app/usePageTitle";
import { Studio, Icon, WorkIndex } from "../mobile/Studio";
import type { MobileRouteView } from "../mobile/mobileRouteView";

const systemTheme = "(prefers-color-scheme: dark)";
function initialDark() {
  try {
    const theme = localStorage.getItem("studioTheme");
    if (theme === "light" || theme === "dark") return theme === "dark";
  } catch { /* Respect the display preference without storage. */ }
  return matchMedia(systemTheme).matches;
}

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
  const visible = kind !== "works" && kind !== "not-found";
  const [visited, setVisited] = useState(visible);
  if (visible && !visited) setVisited(true);
  const [dark, setDark] = useState(initialDark);
  useLayoutEffect(() => {
    const media = matchMedia(systemTheme);
    const followSystem = () => {
      save("studioTheme", "system");
      setDark(media.matches);
    };
    media.addEventListener("change", followSystem);
    return () => media.removeEventListener("change", followSystem);
  }, []);
  const work = routeView.kind === "work" ? routeView.work : undefined;
  const archive = kind === "profile" || kind === "journal" ? kind : undefined;
  const heading = work ? work.title[language]
    : kind === "works" ? (zh ? "全部作品" : "All works")
    : kind === "profile" ? (zh ? "个人简介" : "Profile")
    : kind === "journal" ? (zh ? "开发日志" : "Dev Stories")
    : kind === "not-found" ? t("route.notFound") : "STUDIO";
  usePageTitle(language, heading, work ? { id: work.id, description: zh ? work.note : work.noteEn } : undefined);

  const reader = useRef<HTMLElement>(null);
  const indexPosition = useRef(0);
  useLayoutEffect(() => {
    if (kind === "works" && reader.current) reader.current.scrollTop = indexPosition.current;
  }, [kind]);

  function back() {
    if (state?.reading || state?.fromStudio) navigate(-1);
    else navigate("/", { replace: true });
  }
  const tools = <>
    <button onClick={() => { const next = zh ? "en" : "zh"; save("lang", next); void i18n.changeLanguage(next); }}
      aria-label={zh ? "切换到英文" : "Switch to Chinese"}>{zh ? "EN" : "中"}</button>
    <button className="studio-theme" aria-label={zh ? "深色模式" : "Dark mode"} aria-pressed={dark}
      onClick={() => {
        const next = !dark;
        save("studioTheme", next === matchMedia(systemTheme).matches ? "system" : next ? "dark" : "light");
        setDark(next);
      }}>
      <svg viewBox="0 0 20 20" width="19" height="19" aria-hidden="true">
        <circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="2" fill="none"/>
        <path d="M10 2a8 8 0 0 0 0 16Z" fill="currentColor"/>
      </svg>
    </button>
  </>;
  return <div className="mobile-studio" data-theme={dark ? "dark" : "light"} data-page={kind} lang={language}>
    {visited && <Studio visible={visible} language={language} dark={dark} tools={tools} onBack={back}
      work={work} archive={archive} anchor={"anchor" in routeView ? routeView.anchor : undefined} />}
    {!visible && <>
      <header className="studio-header">
        <button className="studio-back" aria-label={zh ? "返回" : "Back"} onClick={back}><Icon name="back" /></button>
        <Link to="/" className="studio-wordmark">STUDIO</Link>
        <div className="studio-tools">{tools}</div>
      </header>
      <main className="studio-reader" ref={reader} key={kind}
        onScroll={e => { if (kind === "works") indexPosition.current = e.currentTarget.scrollTop; }}>
        <div className="studio-page">
          <h1>{heading}</h1>
          {kind === "works" ? <WorkIndex language={language} /> : <div className="studio-links" data-route-not-found>
            <Link to="/works">{t("route.browseWorks")}<Icon name="arrow"/></Link>
            <Link to="/profile">{t("route.viewProfile")}<Icon name="arrow"/></Link>
          </div>}
        </div>
      </main>
    </>}
  </div>;
}
