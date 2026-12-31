import { lazy, Suspense, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { APP_ROUTE_PATHS, workRoute } from "../app/routeConfig";
import { resolveDesktopRoute } from "./desktopRoute";
import { exhibitSummary } from "../space/exhibitContentSummary";
import { releaseSpacePointerLock } from "../space/requestSpacePointerLock";
import collection from "../space/volume/collection.json";
import { DemoClip } from "./DemoClip";
import { Screening } from "../media/Screening";
import { ProjectLink } from "./ProjectLink";
import { StudioProjection, type Projection } from "./studioProjection";
import { exhibitIndexLabels } from "../generated/exhibitLabels.generated";
import "./workDirectory.css";

const Zoom = lazy(() => import("../space/volume/WorkZoom"));
const entries = Object.entries(collection);

export function WorkDirectory({ studio, zh }: { studio: boolean; zh: boolean }) {
  const location = useLocation();
  const navigate = useNavigate();
  const route = resolveDesktopRoute(location.pathname, location.hash);
  const fromDirectory = studio && route.kind === "space" && route.target === "directory";
  const menu = useRef<HTMLDialogElement>(null);
  const [expanded, setExpanded] = useState(fromDirectory);
  const directoryKey = fromDirectory ? location.key : null;
  const [visit, setVisit] = useState(directoryKey);
  if (visit !== directoryKey) {
    setVisit(directoryKey);
    setExpanded(fromDirectory);
  }
  const highlighted = useRef<string | null>(null);
  const keyboard = useRef(false);
  function selectWork(id: string) {
    // Public links follow the selection without adding history entries.
    // In-room visits keep their original #studio return key. Selecting an
    // already addressed work must also reopen it after a manual dismissal.
    if (studio && route.kind === "space" && route.target !== "studio" &&
        (!("selection" in route) || route.selection !== id)) {
      navigate(id === "profile" ? APP_ROUTE_PATHS.profile : workRoute(id), { replace: true });
      return;
    }
    window.dispatchEvent(new CustomEvent("space:select-work", { detail: id }));
  }
  function preview(id: string | null) {
    if (!studio || highlighted.current === id) return;
    highlighted.current = id;
    window.dispatchEvent(new CustomEvent("space:preview-work", { detail: id }));
  }
  function dismiss() {
    preview(null);
    setExpanded(false);
  }
  const [locked, setLocked] = useState(() => !!document.pointerLockElement);
  const projection = useContext(StudioProjection);
  const shown = projection && Object.hasOwn(collection, projection.id) ? projection : null;
  const selection = shown && collection[shown.id];
  const film = selection && "film" in selection ? selection.film : undefined;
  const [zoom, setZoom] = useState<Projection | null>(null);
  const lang = zh ? "zh" : "en";
  const heading = zh ? "作品目录" : "Works";
  const name = (id: string) => exhibitSummary(id, lang)!.title;

  useEffect(() => {
    if (!zoom || !film) return;
    window.dispatchEvent(new CustomEvent("space:screening", {detail:true}));
    return () => { window.dispatchEvent(new CustomEvent("space:screening", {detail:false})); };
  }, [zoom, film]);

  useLayoutEffect(() => {
    const dialog = menu.current!;
    if (!expanded) {
      dialog.close();
      return;
    }
    releaseSpacePointerLock();
    dialog.showModal();
  }, [expanded]);

  useEffect(() => {
    if (!studio || !expanded) return;
    const change = (open: boolean) => window.dispatchEvent(new CustomEvent("space:directory", {detail:open}));
    change(true);
    return () => { change(false); };
  }, [studio, expanded]);

  useEffect(() => {
    const update = () => setLocked(!!document.pointerLockElement);
    const clear = () => {
      highlighted.current = null;
      setExpanded(false);
      if (studio) window.dispatchEvent(new CustomEvent("space:preview-work", { detail: null }));
    };
    document.addEventListener("pointerlockchange", update);
    window.addEventListener("blur", clear);
    return () => {
      document.removeEventListener("pointerlockchange", update);
      window.removeEventListener("blur", clear);
      if (studio && highlighted.current) window.dispatchEvent(new CustomEvent("space:preview-work", {detail:null}));
    };
  }, [studio]);

  return <>
    <div className="work-directory">
      {locked && <span className="work-directory__hint"><kbd>Esc</kbd> {zh ? "显示鼠标" : "Free cursor"}</span>}
      {studio && <button type="button" onClick={() => selectWork("profile")}>{zh ? "个人简介" : "Profile"}</button>}
      <button type="button" aria-haspopup="dialog" aria-controls="works-menu" aria-expanded={expanded} onClick={event => {
        if (expanded) return dismiss();
        keyboard.current = event.detail === 0;
        setExpanded(true);
      }}>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M0 3h2m3 0h11M0 8h2m3 0h11M0 13h2m3 0h11" stroke="currentColor" strokeWidth="1.6"/>
        </svg>
        {heading}
      </button>
    </div>
    {studio && shown && <div className="studio-enlarge">
      <button type="button" onClick={() => setZoom(shown)}>
        <span>{name(shown.id)}</span>
        <span>{film ? zh ? "图集" : "Stills" : zh ? "放大图片" : "Enlarge image"} ↗</span>
      </button>
      {film && <Screening film={film} title={name(shown.id)} zh={zh} />}
      {shown.id === "tool_voxnip" && <DemoClip zh={zh} />}
      <ProjectLink id={shown.id} zh={zh} />
    </div>}
    <dialog id="works-menu" className="work-list" ref={menu} aria-label={heading} onCancel={dismiss}
      onPointerLeave={() => preview(null)} onClick={e => { if (e.target === e.currentTarget) dismiss(); }}
      onKeyDown={e => {
        e.stopPropagation();
        keyboard.current = true;
        const rows = e.currentTarget.querySelectorAll<HTMLButtonElement>("button");
        const i = Array.from(rows).indexOf(document.activeElement as HTMLButtonElement);
        const next = e.key === "Home" ? 0 : e.key === "End" ? rows.length - 1 :
          e.key === "ArrowDown" ? (i + 1) % rows.length :
          e.key === "ArrowUp" ? (i + rows.length - 1) % rows.length : -1;
        if (next < 0) return;
        e.preventDefault();
        rows[next].focus();
      }}>
        {entries.map(([id, work], i) => (
          <button key={id} type="button" className="work-list__row" aria-current={shown?.id === id || undefined}
            style={{ "--index": i } as CSSProperties}
            aria-description={id === "tool_voxnip" ? (zh ? "语音截图批注 · 24 秒演示" : "Voice annotations · 24 s demo")
              : exhibitIndexLabels[id as keyof typeof exhibitIndexLabels][lang]}
            onPointerEnter={e => {
              keyboard.current = false;
              if (e.pointerType !== "touch") preview(id);
            }}
            onFocus={() => { if (keyboard.current) preview(id); }}
            onClick={() => {
              dismiss();
              selectWork(id);
            }}>
            <span>
              <small>{work.medium === "vinyl" ? "LP" : work.medium.toUpperCase()} {work.number}</small>
              {name(id)}
            </span>
          </button>
        ))}
    </dialog>
    {zoom && <Suspense fallback={null}><Zoom photos={collection[zoom.id].images} index={zoom.index} title={name(zoom.id)}
      language={lang} onClose={() => setZoom(null)} /></Suspense>}
  </>;
}
