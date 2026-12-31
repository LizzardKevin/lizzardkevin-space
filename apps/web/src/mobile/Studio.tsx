import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import type { SupportedLanguage as Language } from "../i18n/resolveInitialLanguage";
import { createView, fullFrame } from "./studioView";
import { StudioTilt } from "./StudioTilt";
import { StudioPlayer } from "./StudioPlayer";
import { StudioIntro } from "./StudioAtmosphere";
import { projectionPath } from "./mobileRouteView";
import type { StudioItem } from "./studioCatalogue";
import type { ArchiveBookmarks } from "./ArchiveText";
import { MediaDrawer } from "./MediaDrawer";
import { dissolve, type Target } from "./projectionDust";
import "./studio.css";
import "./reading.css";

const ProjectionReader = lazy(() => import("./ProjectionReader").then(m => ({ default: m.ProjectionReader })));
const paths = {
  back: "M20 12H4m7-7-7 7 7 7",
  arrow: "M5 19 19 5M6 5h13v13",
  mute: "M3 9h4l5-4v14l-5-4H3zM16 10l5 5m0-5-5 5",
  sound: "M3 9h4l5-4v14l-5-4H3zM16 9q3 3 0 6m3-9q6 6 0 12",
};
export function Icon({ name }: { name: keyof typeof paths }) {
  return <svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
    strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}

type Mode = "closed" | "open" | "peek";
type Archive = "profile" | "journal";
type Shelf = { key: string; mode: Mode; highlight: string };
type Point = { x: number; y: number };

export function Studio({ visible, directory, language, dark, tools, work, archive, anchor, onBack }: {
  visible: boolean; directory: boolean; language: Language; dark: boolean; tools: React.ReactNode;
  work?: StudioItem; archive?: Archive; anchor?: string; onBack: () => void;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const [sound, setSound] = useState<boolean | null>(true);
  const [ready, setReady] = useState(false);
  const [view] = useState(createView);
  const home = useRef<HTMLElement>(null);
  const ink = useRef<HTMLCanvasElement>(null);
  // Keep both reading positions while the visitor follows a work link.
  const bookmarks: ArchiveBookmarks = useRef(new Map());
  const anchors = useRef<Partial<Record<Archive,Point>>>({});
  const previous = useRef("");
  const departing = useRef("");
  const zh = language === "zh";
  const selection = work?.id ?? archive ?? "";
  const opened = !!selection;
  const [shelf, setShelf] = useState<Shelf>();
  const fromSwitch = !opened && location.state?.preview;
  const { mode, highlight }: Pick<Shelf, "mode" | "highlight"> = shelf?.key === location.key ? shelf : {
    mode: work ? "peek" : directory || fromSwitch ? "open" : "closed",
    highlight: fromSwitch || "",
  };

  function setMode(next: Mode) {
    if (directory && next === "closed") {
      navigate({ pathname: "/", search: location.search }, { replace: true });
    } else {
      setShelf({ key: location.key, mode: next, highlight: next === "open" ? highlight : "" });
    }
  }

  function exit(target?: Target) {
    if (!opened || !ink.current || !home.current || departing.current === selection) return;
    const source = home.current.querySelector<HTMLElement>(".projection-reader");
    if (!source) return;
    const dest = target ?? (archive ? anchors.current[archive] : undefined) ?? {
      x: innerWidth * (archive === "profile" ? .6 : archive === "journal" ? .79 : .5),
      y: innerHeight * (archive === "profile" ? .41 : archive === "journal" ? .72 : .95),
    };
    departing.current = selection;
    dissolve(ink.current, source, dest, dark);
  }
  function back() {
    exit();
    onBack();
  }
  function select(id: string) {
    if (!id) {
      if (opened) back();
      return;
    }
    const path = projectionPath(id);
    if (!path || id === selection) return;
    exit();
    if (id === "profile" || id === "journal") setShelf({ key:location.key, mode:"closed", highlight:"" });
    navigate({ pathname: path, search: location.search }, {
      replace: opened || directory || !!fromSwitch,
      state: { fromStudio: (!opened && !directory && !fromSwitch) || !!location.state?.fromStudio },
    });
  }
  function pick(id: string, direction: -1 | 1, origin: Point) {
    if (id === selection) { setMode("peek"); return; }
    if (opened) {
      exit({ direction, y: origin.y });
      navigate({ pathname: "/", search: location.search }, { replace: true, state: { preview: id, fromStudio: !!location.state?.fromStudio } });
    } else if (id === highlight) {
      select(id);
    } else {
      setShelf({ key: location.key, mode: "open", highlight: id });
    }
  }
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector("dialog[open]")) return;
      if (mode === "open") setMode(work ? "peek" : "closed");
      else if (opened) back();
    };
    const pop = (e: PopStateEvent) => {
      if (opened && !location.state?.mediaLayer && !e.state?.usr?.mediaLayer) exit();
    };
    window.addEventListener("popstate", pop, true);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("popstate", pop, true);
      window.removeEventListener("keydown", escape);
    };
  });
  const compact = !opened && mode === "open";
  useLayoutEffect(() => {
    const el = home.current!;
    return view.subscribe(hand => { el.toggleAttribute("data-close", (hand.zoom ?? 1) > 1.36); });
  }, [view]);
  useLayoutEffect(() => {
    // Keep the stage and iframe full-bleed. Only the cameras make room for
    // the tray, so a close-up can show more geometry right up to either edge.
    const el = home.current!;
    const tray = el.querySelector<HTMLElement>(".md-tray")!;
    let raf = 0;
    function reframe(animate: boolean) {
      cancelAnimationFrame(raf);
      if (!el.clientHeight) return;
      const wide = el.clientWidth > el.clientHeight;
      const close = Math.min(1, Math.max(0, ((view.hand.zoom ?? 1) - 1) / 2));
      const from = view.frame;
      const bottom = tray.offsetHeight;
      const to = compact ? {
        scale: (wide ? .70 : .82) + close * .11,
        y: -(wide ? .39 : .43) * bottom / el.clientHeight, bottom,
      } : fullFrame;
      if (from === to) return;
      if (!animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return view.setFrame(to);
      const start = performance.now();
      function tick(now: number) {
        const t = Math.max(0, (now - start) / 480);
        if (t >= 1) return view.setFrame(to);
        const k = (1 - t) ** 3 * (1 - 2 * t);
        view.setFrame({
          scale: to.scale + (from.scale - to.scale) * k,
          y: to.y + (from.y - to.y) * k,
          bottom: to.bottom + (from.bottom - to.bottom) * k,
        });
        raf = requestAnimationFrame(tick);
      }
      raf = requestAnimationFrame(tick);
    }
    const resize = () => reframe(false);
    reframe(true);
    window.addEventListener("resize", resize);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", resize); };
  }, [compact, view]);
  useLayoutEffect(() => {
    const el = home.current!;
    const prior = previous.current;
    previous.current = selection;
    departing.current = "";
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || !prior && !archive) return;
    const stage = el.querySelector<HTMLElement>(".studio-stage");
    if (!stage) return;
    if (archive || !selection && (prior === "journal" || prior === "profile")) {
      const entering = !!archive;
      const first = !prior ? 1 : .09;
      const frames = entering
        ? [{opacity:first,filter:prior?"blur(5px)":"blur(0px)"},{opacity:1,filter:"blur(0px)",offset:.34},
           {opacity:.95,filter:"blur(0px)",offset:.52},{opacity:.085,filter:"blur(6px)"}]
        : [{opacity:.085,filter:"blur(6px)"},{opacity:.65,filter:"blur(1px)",offset:.5},{opacity:1,filter:"blur(0px)"}];
      const anim = stage.animate(frames, {duration:entering?930:640,easing:"ease-in-out"});
      const changing = archive && (prior === "profile" || prior === "journal");
      const page = changing ? el.querySelector(".projection-copy")?.animate(
        [{opacity:0,transform:"translateY(12px)"},{opacity:0,offset:.46},{opacity:1,transform:"none"}],
        {duration:880,easing:"ease-out"}
      ) : undefined;
      return () => { anim.cancel(); page?.cancel(); };
    }
  }, [archive, selection]);

  return <section ref={home} className="studio-home" role="main" aria-label="STUDIO" hidden={!visible}
    data-open={opened} data-drawer={archive ? "closed" : mode} data-panel={archive ? "archive" : work ? "work" : "desk"}>
    <header className="studio-header">
      {opened ? <button className="studio-back" onClick={back} aria-label={zh ? "收起投影" : "Close projection"}>
        <Icon name="back" />STUDIO
      </button> : <div className="studio-brand">
        <h1>STUDIO</h1>
        <StudioTilt view={view} active={visible} zh={zh} />
      </div>}
      <div className="studio-tools">
        {tools}
        <button className="studio-sound" aria-pressed={sound === true} aria-label={zh ? "声音" : "Sound"}
          disabled={sound === null} onClick={() => setSound(!sound)}><Icon name={sound ? "sound" : "mute"} /></button>
        <button className="studio-about" aria-pressed={!!archive}
          onClick={() => archive ? back() : select("profile")}>{zh ? "关于我" : "About"}</button>
      </div>
    </header>
    <StudioPlayer view={view} visible={visible} selection={selection} highlight={highlight}
      language={language} dark={dark} sound={sound} onSound={setSound} onDisplay={select}
      onReady={setReady} onSource={(id, point) => { anchors.current[id] = point; }} />
    {opened && <div key={archive ? "archive" : selection} className="studio-projection" data-archive={!!archive}>
      <Suspense fallback={null}>
        <ProjectionReader bookmarks={bookmarks} work={work} archive={archive} anchor={anchor} language={language}
          dark={dark} sound={sound !== false} onSelect={select} />
      </Suspense>
    </div>}
    <canvas ref={ink} className="studio-projection-flight" aria-hidden="true" />
    <div className="studio-tray-host" inert={!!archive} aria-hidden={!!archive}>
      <MediaDrawer mode={archive ? "closed" : mode} current={work?.id ?? ""} highlight={highlight}
        language={language} onMode={setMode} onPick={pick} />
    </div>
    <StudioIntro ready={ready || opened} language={language} />
  </section>;
}
