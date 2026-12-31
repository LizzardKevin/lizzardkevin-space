import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { voxnipWordmark } from "../content/voxnip";
import type { SupportedLanguage } from "../i18n/resolveInitialLanguage";
import { Screening } from "../media/Screening";
import { DemoClip } from "../media/DemoClip";
import { publicAssetUrl } from "../platform/publicAssets";
import { catalogue, type StudioItem } from "./studioCatalogue";
import type { ArchiveBookmarks } from "./ArchiveText";
import { usePrintView } from "./usePrintView";
import "./projectionReader.css";

const ArchiveText = lazy(() => import("./ArchiveText"));
type Archive = "profile" | "journal";
type ReaderProps = {
  work?: StudioItem;
  archive?: Archive;
  bookmarks: ArchiveBookmarks;
  anchor?: string;
  language: SupportedLanguage;
  dark: boolean;
  sound: boolean;
  onSelect: (next: string) => void;
};

export function ProjectionReader({ work, archive, anchor, bookmarks, language, dark, sound, onSelect }: ReaderProps) {
  if (work) return <WorkProjection key={work.id} work={work} language={language} dark={dark} sound={sound} onSelect={onSelect} />;
  if (!archive) return null;
  const zh = language === "zh";
  const names = { profile: zh ? "个人简介" : "Profile", journal: zh ? "开发日志" : "Dev Log" };
  return <section className="projection-reader" data-reader="archive" aria-label={zh ? "关于我" : "About"}>
    <nav className="projection-sections" aria-label={zh ? "关于我" : "About"}>
      {(["profile", "journal"] as const).map(section =>
        <button key={section} type="button" aria-current={section === archive ? "page" : undefined}
          onClick={() => { if (section !== archive) onSelect(section); }}><span>{names[section]}</span></button>)}
    </nav>
    <Suspense fallback={null}>
      <ArchiveText positions={bookmarks} section={archive} anchor={anchor} language={language} />
    </Suspense>
  </section>;
}

function WorkProjection({ work, language, dark, sound, onSelect }: Pick<ReaderProps, "language" | "dark" | "sound" | "onSelect"> & { work: StudioItem }) {
  const title = work.title[language];
  const zh = language === "zh";
  const copy = useRef<HTMLDivElement>(null);
  const progress = useRef(0);

  useLayoutEffect(() => {
    const el = copy.current!;
    el.scrollTop = progress.current * (el.scrollHeight - el.clientHeight);
  }, [language]);

  return <article className="projection-reader" data-reader="work" aria-label={title}>
    <Photographs work={work} language={language} dark={dark} onSelect={onSelect} />
    <div className="projection-copy" ref={copy} tabIndex={0} role="region" aria-label={title}
      onScroll={({ currentTarget: el }) => {
        const range = el.scrollHeight - el.clientHeight;
        if (range > 0) progress.current = Math.min(1, Math.max(0, el.scrollTop / range));
      }}>
      <h2 className="projection-title" data-measure={work.title[zh ? "en" : "zh"]}>
        <span>{title}</span>
      </h2>
      <div className="projection-credit">
        <span>{work.indexLabel[language]}</span>
        {work.id === "tool_voxnip" && <DemoClip zh={zh} />}
        {"film" in work && <Screening film={work.film} title={title} zh={zh} sound={sound} />}
      </div>
      <p>{zh ? work.note : work.noteEn}</p>
    </div>
  </article>;
}

function Photographs({ work, language, dark, onSelect }: Pick<ReaderProps, "language" | "dark" | "onSelect"> & { work: StudioItem }) {
  const reverse = work.medium === "vinyl" && catalogue.find(item =>
    item.medium === "vinyl" && item.number !== work.number && item.number.slice(0, -1) === work.number.slice(0, -1));
  const code = <span><i style={{ backgroundColor: work.color }} /><span className="projection-format">{work.code}</span></span>;
  const [frame, setFrame] = useState<number | "preview" | "pair">(() => {
    if (!("film" in work)) return 0;
    return matchMedia("(prefers-reduced-motion: reduce)").matches ? "pair" : "preview";
  });
  const showPair = useCallback(() => setFrame("pair"), []);
  const count = work.images.length;
  const zh = language === "zh";
  const logo = work.id === "tool_voxnip" && frame === 0;
  const turn = (step: number) => setFrame(current => {
    if (current === "preview") return "pair";
    if (current === "pair") return step < 0 ? 0 : count - 1;
    return (current + count + step) % count;
  });

  function action(step: number) {
    if (frame === "preview") return zh ? "跳过预览，查看角色图" : "Skip preview and show character art";
    if (frame === "pair") return step < 0 ? (zh ? "放大左图" : "Enlarge left portrait")
      : (zh ? "放大右图" : "Enlarge right portrait");
    return step < 0 ? (zh ? "上一张" : "Previous photo") : (zh ? "下一张" : "Next photo");
  }

  const { surface, zoomed, activate, toggle, events } = usePrintView(turn, frame !== "preview");
  const zoomAction = zoomed ? (zh ? "还原图片" : "Fit image") : (zh ? "放大图片" : "Zoom in");

  return <figure className="projection-photos"
    onKeyDown={event => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      activate(event.key === "ArrowRight" ? 1 : -1, false);
    }}>
    <div className="projection-frame" ref={surface} data-zoomed={zoomed}>
      {frame === "preview" && "film" in work &&
        <SilentPreview id={work.id} src={work.film.preview} onFinish={showPair} />}
      {typeof frame === "number"
        ? <img alt={work.title[language] + " " + (frame + 1)} draggable={false} decoding="async"
          src={logo ? voxnipWordmark(!dark) : publicAssetUrl(work.images[frame])} data-mark={logo || undefined} />
        : <div className="projection-pair" aria-hidden={frame === "preview"}>
          {work.images.map((image, i) => <div key={image}>
            <img alt={work.title[language] + " " + (i + 1)} draggable={false} src={publicAssetUrl(image)} />
          </div>)}
        </div>}
      {count > 1 && (frame === "preview" ? [1] : [-1, 1]).map(step =>
        <button key={step} type="button" aria-label={zoomed ? zoomAction : action(step)}
          {...events(step)} onClick={event => activate(step, event.detail !== 0)} />)}
    </div>
    <figcaption>
      {reverse ? <button type="button" className="projection-flip" onClick={() => onSelect(reverse.id)}
        aria-label={work.code + (zh ? "，翻面到" : ", flip to ") + reverse.title[language]}>
        {code}
        <svg width="15" height="15" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <path d="M2 6h13l-3-3m4 9H3l3 3" strokeLinejoin="round" />
        </svg>
      </button> : code}
      <span className="projection-steps" aria-hidden="true">
        {work.images.map((image, i) => <i key={image} data-active={frame === "pair" || frame === i} />)}
      </span>
      {frame === "preview" ? <span role="status">{zh ? "预览" : "Preview"}</span> :
        <button type="button" className="projection-magnify" {...toggle} aria-label={zoomAction}>
          <svg width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden="true"
            stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
            <circle cx="8" cy="8" r="6" /><path d="M12.5 12.5 18 18M5.5 8h5" />
            {!zoomed && <path d="M8 5.5v5" />}
          </svg>
          <span role="status" aria-atomic="true">{frame === "pair" ? "01 + 02" :
            String(frame + 1).padStart(2, "0") + " / " + String(count).padStart(2, "0")}</span>
        </button>}
    </figcaption>
  </figure>;
}

// Only the opened work mounts this clip. Keep the decoder and its position
// while the full screening owns playback, including across language changes.
function SilentPreview({ id, src, onFinish }: { id: string; src: string; onFinish: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const clip = video.current!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    let screening = false;
    let active = true;
    function sync() {
      if (reduce.matches) return onFinish();
      if (document.hidden || screening) return clip.pause();
      void clip.play().catch(error => {
        if (active && error.name !== "AbortError") onFinish();
      });
    }
    function screen(event: Event) {
      screening = (event as CustomEvent<boolean>).detail;
      sync();
    }
    clip.muted = clip.defaultMuted = true;
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("space:screening", screen);
    reduce.addEventListener("change", sync);
    // A StrictMode trial mount must not start a second video request.
    queueMicrotask(() => {
      if (!active) return;
      clip.src = publicAssetUrl(src);
      sync();
    });
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("space:screening", screen);
      reduce.removeEventListener("change", sync);
      clip.pause();
      clip.removeAttribute("src");
      clip.load();
    };
  }, [src, onFinish]);
  return <video ref={video} data-projection={id} muted playsInline preload="none" aria-hidden="true"
    onPlaying={event => { event.currentTarget.dataset.playing = ""; }} onEnded={onFinish} onError={onFinish} />;
}
