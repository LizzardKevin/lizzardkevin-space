import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { useAudioDirector } from "../../audio/useAudioDirector";
import { playGatewaySound } from "../../lobby/gatewaySound";
import { onOuterMargin } from "./framing";
import { flushSync } from "react-dom";
import { documentTitle } from "../../app/sitePreview";
import { loadExhibitContentPartial } from "../../exhibits/exhibitContent";
import { DemoClip } from "../../desktop/DemoClip";
import { Screening } from "../../media/Screening";
import { ProjectLink } from "../../desktop/ProjectLink";
import { normalizeSupportedLanguage } from "../../i18n/resolveInitialLanguage";
import { publicAssetUrl } from "../../platform/publicAssets";
import { exhibitSummary } from "../exhibitContentSummary";
import { resumeSpaceFirstPersonAfterEscape, resumeSpaceFirstPersonWithCursorReturn } from "../requestSpacePointerLock";
import { useSpacePointerLockGuard } from "../useSpacePointerLockGuard";
import type { DisplayWork } from "./cloudData";
import type { CloudStage } from "./cloudStage";
import collection from "./collection.json";
import "./volume.css";

const Zoom = lazy(() => import("./WorkZoom"));
const media = {
  zh: { vinyl: "彩胶", usb: "U 盘", sd: "SD 卡" },
  en: { vinyl: "Vinyl", usb: "USB", sd: "SD" },
};
type Work = { images: string[]; note: string; noteEn: string; medium: keyof typeof media.en; number: string };
const catalogue: Record<string, Work> = collection as Record<string, Work>;

let lastCredit: { id: string; language: string; value: Promise<string> } | undefined;
function loadCredit(id: string, language: "en" | "zh") {
  if (lastCredit?.id === id && lastCredit.language === language) return lastCredit.value;
  const value = loadExhibitContentPartial(id, language).then(content => {
    if (!content && lastCredit?.value === value) lastCredit = undefined;
    return (content?.metadata ?? []).filter(field => ["Year", "Role", "年份", "角色"].includes(field.label))
      .map(field => field.value).join(" · ");
  });
  lastCredit = { id, language, value };
  return value;
}

export function WorkVolume({ work, language, onClose }: {
  work: DisplayWork; language: string; onClose: () => void;
}) {
  const lang = normalizeSupportedLanguage(language);
  const zh = lang === "zh";
  const title = exhibitSummary(work.id, lang)!.title;
  const item = catalogue[work.id];
  const selection = collection[work.id as keyof typeof collection];
  const medium = media[lang][item.medium];
  const note = zh ? item.note : item.noteEn;
  const [credit, setCredit] = useState("");
  const [index, setIndex] = useState(0);
  const [reading, setReading] = useState(false);
  const [zoom, setZoom] = useState<HTMLImageElement | null>(null);
  const [closing, setClosing] = useState(false);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const footer = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const shadow = useRef<HTMLDivElement>(null);
  const plate = useRef<HTMLImageElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const stage = useRef<CloudStage | null>(null);
  const edge = useRef<{ id: number; x: number; y: number; start: number } | null>(null);
  const audio = useAudioDirector();
  const cue = useCallback((kind: "focus" | "fold" | "print" | "release") => {
    playGatewaySound(kind, audio.channelVolume("sfx"), false);
  }, [audio]);
  useSpacePointerLockGuard(!closing);
  useEffect(() => {
    let current = true;
    void loadCredit(work.id, lang).then(value => {
      if (current) setCredit(value);
    });
    return () => { current = false; };
  }, [work.id, lang]);

  useLayoutEffect(() => {
    const previous = document.title;
    document.title = documentTitle(title);
    canvas.current?.focus({ preventScroll: true });
    return () => { document.title = previous; };
  }, [title]);

  const select = useCallback((next: number) => {
    const i = (next + item.images.length) % item.images.length;
    cue("print");
    setIndex(i);
    setReading(true);
    stage.current?.project(strip.current!.querySelectorAll("img")[i], true);
  }, [item, cue]);

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    void import("./cloudStage").then(async ({ createCloudStage }) => {
      if (signal.aborted) return;
      const result = await createCloudStage(
        canvas.current!, plate.current!, shadow.current!, footer.current!, work, signal, select,
      );
      if (signal.aborted) return;
      stage.current = result;
      cue("focus");
      setStatus("ready");
    }).catch(error => {
      if (signal.aborted) return;
      console.error("SPACE", error);
      setStatus("failed");
      setReading(true);
    });
    return () => { controller.abort(); stage.current = null; };
  }, [work, select, cue]);

  const collapse = useCallback(() => {
    cue("fold");
    setReading(false);
    stage.current?.project(null, false);
    canvas.current?.focus({ preventScroll: true });
  }, [cue]);
  const close = useCallback((escape: boolean) => {
    if (closing) return;
    cue("release");
    flushSync(() => setClosing(true));
    if (escape) resumeSpaceFirstPersonAfterEscape({ entered: true, overlayOpen: false });
    else resumeSpaceFirstPersonWithCursorReturn();
  }, [closing, cue]);

  function blankMargin(e: PointerEvent<HTMLElement>) {
    if (e.target !== e.currentTarget && e.target !== canvas.current) return false;
    const { clientX: x, clientY: y } = e;
    return onOuterMargin(x, y, innerWidth, innerHeight) &&
      (reading || stage.current?.outsideModel(x, y));
  }

  function cancelTap() { edge.current = null; }
  function trackTap(e: PointerEvent<HTMLElement>) {
    const tap = edge.current;
    if (tap && (tap.id !== e.pointerId || Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 5)) cancelTap();
  }

  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.altKey || e.ctrlKey || e.metaKey || closing || zoom || document.querySelector("dialog[open]")) return;
      if (e.key === "Escape") {
        e.preventDefault();
        if (e.repeat) return;
        if (reading && status === "ready") collapse();
        else close(true);
      } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        const delta = e.key === "ArrowRight" ? 1 : -1;
        if (reading) select(index + delta);
        else stage.current?.rotate(delta * .16, 0);
      } else if (!reading && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
        e.preventDefault();
        stage.current?.rotate(0, e.key === "ArrowDown" ? .12 : -.12);
      } else if (e.key === "Enter" && e.target === canvas.current && !e.repeat && status === "ready") {
        select(index);
      }
    }
    window.addEventListener("keydown", key);
    window.addEventListener("blur", cancelTap);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("blur", cancelTap);
    };
  }, [reading, closing, close, collapse, status, index, select, zoom]);

  const source = publicAssetUrl(item.images[index]);
  const back = zh ? "返回模型" : "Back to model";
  return (
    <section className="work-volume" data-state={status} data-reading={reading} data-closing={closing}
      data-display="hologram" data-cursor-tone="light"
      role="dialog" aria-modal="true" aria-label={title}
      onPointerDown={e => {
        edge.current = e.isPrimary && e.button === 0 && blankMargin(e)
          ? { id: e.pointerId, x: e.clientX, y: e.clientY, start: e.timeStamp } : null;
      }}
      onPointerMove={trackTap} onPointerLeave={cancelTap} onPointerCancel={cancelTap} onLostPointerCapture={cancelTap}
      onPointerUp={e => {
        trackTap(e);
        const tap = edge.current;
        cancelTap();
        if (tap && e.timeStamp - tap.start < 360 && blankMargin(e)) close(false);
      }}
      onAnimationEnd={e => { if (closing && e.animationName === "volume-out") onClose(); }}>
      <div className="work-volume__shadow" ref={shadow} />
      <canvas ref={canvas} tabIndex={0} data-cursor="drag-model" aria-label={zh ? "拖动或用方向键旋转，回车看照片" : "Drag or use arrows to rotate. Enter opens photos."} />
      <button className="work-volume__exit" type="button" onClick={() => close(false)}>
        <svg width="28" height="16" viewBox="0 0 28 16" aria-hidden="true">
          <path d="M8 2 2 8l6 6M2 8h25" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>SPACE
      </button>
      <div className="work-volume__spread" aria-hidden={!reading}>
        <button type="button" disabled={!reading} aria-label={zh ? "放大图片" : "Enlarge image"}
          onClick={() => setZoom(plate.current)} onWheel={event => { if (event.deltaY < 0) setZoom(plate.current); }}>
          <img ref={plate} src={source} alt={title} data-mark={source.endsWith(".svg") || undefined}
            onLoad={e => { if (reading) stage.current?.project(e.currentTarget, true); }} />
          <svg className="work-volume__zoom" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <path d="M2 7V2h5m4 0h5v5M2 11v5h5m4 0h5v-5" fill="none" stroke="currentColor" strokeWidth="1.6"/>
          </svg>
        </button>
        <div className="work-volume__text">
          <div className="work-volume__note" tabIndex={reading ? 0 : -1}>
            {credit && <small>{credit}</small>}{note}
          </div>
          <div className="work-volume__actions">
            {status !== "failed" && <button type="button" tabIndex={reading ? 0 : -1} onClick={collapse}>↶&emsp;{back}</button>}
            {reading && work.id === "tool_voxnip" && <DemoClip zh={zh} />}
          </div>
        </div>
      </div>
      <footer ref={footer}>
        <h1>{reading && status === "ready"
          ? <button type="button" aria-label={title + " · " + back} onClick={collapse}>{title}</button>
          : title}</h1>
        <div className="work-volume__strip" ref={strip}>
          {item.images.map((src, i) => (
            <button type="button" key={src} aria-pressed={reading && index === i}
              aria-label={zh ? `照片 ${i + 1}` : `Photo ${i + 1}`}
              disabled={status === "loading"}
              onPointerEnter={e => { if (!reading) stage.current?.project(e.currentTarget.querySelector("img"), false); }}
              onPointerLeave={() => { if (!reading) stage.current?.project(null, false); }}
              onClick={() => reading && index === i && status === "ready" ? collapse() : select(i)}>
              <img src={publicAssetUrl(src)} alt="" draggable={false} data-mark={src.endsWith(".svg") || undefined} />
            </button>
          ))}
        </div>
      </footer>
      {"film" in selection && <Screening film={selection.film} title={title} zh={zh} gallery />}
      <ProjectLink id={work.id} zh={zh} />
      <button className="work-volume__medium" type="button" aria-label={zh ? "在 STUDIO 装入" + medium + item.number : "Load " + medium + " " + item.number + " in STUDIO"}
        onClick={() => window.dispatchEvent(new CustomEvent("space:to-studio", { detail: work.id }))}>
        STUDIO&emsp;{medium} {item.number} ↗
      </button>
      {zoom && <Suspense fallback={null}><Zoom photos={item.images} index={index} title={title} source={zoom}
        language={lang} onClose={() => setZoom(null)} /></Suspense>}
    </section>
  );
}
