import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { StudioTilt } from "./StudioTilt";
import { createView } from "./studioView";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { workRoute } from "../app/routeConfig";
import { workCover } from "../content/workCover";
import type { SupportedLanguage as Language } from "../i18n/resolveInitialLanguage";
import { projectionPath } from "./mobileRouteView";
import { catalogue, neighbour, type StudioItem } from "./studioCatalogue";
import { StudioPlayer } from "./StudioPlayer";
import { Screening } from "../media/Screening";
import "./studio.css";
import "./reading.css";

const paths = {
  back: "M20 12H4m7-7-7 7 7 7",
  next: "M9 5l7 7-7 7",
  prev: "M15 5l-7 7 7 7",
  arrow: "M5 19 19 5M6 5h13v13",
  list: "M3 5h2m4 0h12M3 12h2m4 0h12M3 19h2m4 0h12",
  mute: "M3 9h4l5-4v14l-5-4H3zM16 10l5 5m0-5-5 5",
  sound: "M3 9h4l5-4v14l-5-4H3zM16 9q3 3 0 6m3-9q6 6 0 12",
};
export function Icon({ name }: { name: keyof typeof paths }) {
  return <svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
    strokeWidth="2.1" strokeLinecap="square" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}

export function Studio({ visible, language, dark, tools, work, archive, anchor, onBack }: {
  visible: boolean; language: Language; dark: boolean; tools: React.ReactNode;
  work?: StudioItem; archive?: "profile" | "journal"; anchor?: string; onBack: () => void;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const [sound, setSound] = useState<boolean | null>(true);
  const [live, setLive] = useState(false);
  const [view] = useState(createView);
  const zh = language === "zh";
  const selection = work?.id ?? archive ?? "";
  const opened = !!selection;
  const reading = !!work && !!location.state?.reading;
  const nextArchive = archive === "profile" ? "journal" : "profile";
  const profile = zh ? "个人简介" : "Profile";
  const journal = zh ? "开发日志" : "Dev Stories";

  function select(id: string) {
    if (!id) {
      if (opened) onBack();
      return;
    }
    const path = projectionPath(id);
    if (!path || id === selection) return;
    // Change discs within one history entry. A shared link has no in-app
    // predecessor, so closing it returns to the shelf rather than leaving.
    navigate({ pathname: path, search: location.search },
      { replace: opened, state: { fromStudio: !opened || !!location.state?.fromStudio } });
  }
  useEffect(() => {
    if (!opened || !visible) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector("dialog[open]")) onBack();
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [opened, visible, onBack]);

  return <section className="studio-home" role="main" aria-label="STUDIO" hidden={!visible} data-open={opened}
    data-ink={opened && live && !reading}>
    <header className="studio-header">
      {opened ? <button className="studio-back" onClick={onBack} aria-label={reading
        ? (zh ? "返回投影" : "Back to projection") : (zh ? "收起投影" : "Close projection")}>
        <Icon name="back" />STUDIO
      </button> : <h1>STUDIO</h1>}
      <div className="studio-tools">
        <StudioTilt view={view} active={visible && !opened} zh={zh} />
        {live && !reading && sound !== null && <button aria-pressed={sound} aria-label={zh ? "声音" : "Sound"} onClick={() => setSound(!sound)}>
          <Icon name={sound ? "sound" : "mute"} />
        </button>}
        {tools}
        {!archive && <Link to="/profile" state={{ fromStudio: true }} className="studio-about">{zh ? "关于我" : "About"}</Link>}
      </div>
    </header>
    <StudioPlayer view={view} visible={visible} selection={selection} work={work} archive={archive} anchor={anchor}
      reading={reading} dark={dark} language={language}
      sound={sound} onSound={setSound} onLive={setLive} onDisplay={select} />
    <RecordShelf language={language} onSelect={select} selection={selection} />
    {opened && <nav className="studio-playhead" aria-label={zh ? "全息投影" : "Projection"}>
      {work && !reading && <button onClick={() => select(neighbour(selection, -1))} aria-label={zh ? "上一件" : "Previous work"}><Icon name="prev" /></button>}
      {work && <button className="studio-selection" aria-live="polite" disabled={!live && !reading} onClick={() => {
        if (reading) onBack();
        else navigate({ pathname: location.pathname, search: location.search, hash: location.hash },
          { state: { ...location.state, reading: true } });
      }}>
        <span>{work.code}</span>
        <strong>{work.title[language]}</strong>
        {(live || reading) && <span>{reading ? (zh ? "返回" : "Back") : (zh ? "详情" : "View")} <Icon name="arrow" /></span>}
      </button>}
      {archive && <button className="studio-selection" onClick={() => select(nextArchive)}>
        <strong>{archive === "profile" ? profile : journal}</strong>
        <span>{nextArchive === "journal" ? journal : profile} <Icon name="arrow" /></span>
      </button>}
      {work && "film" in work && <Screening film={work.film} title={work.title[language]} zh={zh} sound={sound !== false} />}
      {work && !reading && <button onClick={() => select(neighbour(selection, 1))} aria-label={zh ? "下一件" : "Next work"}><Icon name="next" /></button>}
    </nav>}
  </section>;
}

function RecordShelf({ language, onSelect, selection }: {
  language: Language; onSelect: (id: string) => void; selection: string;
}) {
  const rack = useRef<HTMLDivElement>(null);
  const last = useRef("");
  useLayoutEffect(() => {
    const el = rack.current!;
    const wide = matchMedia("(orientation: landscape) and (min-width: 540px)");
    const restore = () => {
      const item = el.querySelector<HTMLElement>('[data-project="' + last.current + '"]');
      item?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
    };
    if (selection) last.current = selection;
    else restore();
    wide.addEventListener("change", restore);
    return () => wide.removeEventListener("change", restore);
  }, [selection]);
  const zh = language === "zh";
  return <section className="studio-rack">
    <header>
      <h2>{zh ? "选片" : "Shelf"}</h2>
      <Link to="/works" state={{ fromStudio: true }}><Icon name="list" />{zh ? "全部作品" : "All works"} <span>{catalogue.length}</span></Link>
    </header>
    <div className="studio-sleeves" ref={rack} onScroll={e => {
      const el = e.currentTarget;
      if (!el.clientWidth || selection) return;
      const area = el.getBoundingClientRect();
      const first = Array.from(el.children).find(button => {
        const bounds = button.getBoundingClientRect();
        return bounds.left + bounds.width / 2 > area.left && bounds.top + bounds.height / 2 > area.top;
      });
      if (first instanceof HTMLElement) last.current = first.dataset.project!;
    }}>
      {catalogue.map(item => <button key={item.id} data-project={item.id}
        onClick={() => onSelect(item.id)}>
        <Sleeve item={item} />
        <strong>{item.title[language]}</strong>
        <span>{item.indexLabel[language]}</span>
      </button>)}
    </div>
  </section>;
}

function Sleeve({ item }: { item: StudioItem }) {
  return <span className="studio-case" data-medium={item.medium} style={{ "--sleeve": item.color } as CSSProperties}>
    <span className="studio-media" aria-hidden="true" />
    <span className="studio-cover">
      <img src={workCover(item.id)} alt="" loading="lazy" draggable={false} />
      <span>{item.code}</span>
    </span>
  </span>;
}

export function WorkIndex({ language }: { language: Language }) {
  return <nav className="studio-index" aria-label={language === "zh" ? "全部作品" : "All works"}>
    {catalogue.map(item =>
      <Link key={item.id} to={workRoute(item.id)} state={{ fromStudio: true }}>
        <img alt="" loading="lazy" src={workCover(item.id)} />
        <span>
          <strong>{item.title[language]}</strong>
          <span>{item.indexLabel[language]}</span>
        </span>
        <span className="studio-number" style={{ "--sleeve": item.color } as CSSProperties}>
          <svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor" aria-hidden="true"><path d="M1 0l8 5-8 5z" /></svg>
          {item.code}
        </span>
      </Link>)}
  </nav>;
}
