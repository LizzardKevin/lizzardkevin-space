import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { publicAssetUrl } from "../platform/publicAssets";
import { useAudioDirector } from "../audio/useAudioDirector";
import { useMediaLayer } from "./useMediaLayer";
import "./screening.css";

type Text = { zh: string; en: string };
type Film = { fps: number; parts: (Text & { src: string; cues: (Text & { frame: number })[] })[] };
type Props = { film: Film; title: string; zh: boolean; sound?: boolean; gallery?: boolean };

export function Screening({ film, title, zh, sound, gallery = false }: Props) {
  const audio = useAudioDirector();
  const layer = useMediaLayer("screening");
  const [index, setIndex] = useState(0);
  const describe = zh ? "观看实机" : "Watch gameplay";
  return <>
    <button type="button" className="screening-trigger" aria-label={describe + " · " + title}
      aria-haspopup="dialog" onClick={() => { setIndex(0); layer.show(); }}>
      <svg width="13" height="14" viewBox="0 0 13 14" aria-hidden="true"><path fill="currentColor" d="M1 1v12l11-6z"/></svg>
      <span>{zh ? "实机" : "Watch"}</span>
    </button>
    {layer.open && createPortal(<Player film={film} title={title} zh={zh} gallery={gallery} index={index} setIndex={setIndex}
      sound={sound ?? audio.channelVolume("bgm") > 0} close={layer.close} />, document.body)}
  </>;
}

function Player({ film, title, zh, sound, gallery, close, index, setIndex }: Props & {
  close: () => void; index: number; setIndex: (next: number) => void;
}) {
  const audio = useAudioDirector();
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [cue, setCue] = useState(0);
  const [failed, setFailed] = useState(false);
  const part = film.parts[index];
  const lang = zh ? "zh" : "en";

  useLayoutEffect(() => {
    const modal = dialog.current!;
    const clip = video.current!;
    const suspend = (open: boolean) => {
      if (gallery) audio.setFilmAudible(open);
      else window.dispatchEvent(new CustomEvent("space:screening", {detail:open}));
    };
    const pause = () => { if (document.hidden) clip.pause(); };
    suspend(true);
    modal.showModal();
    document.addEventListener("visibilitychange", pause);
    return () => {
      document.removeEventListener("visibilitychange", pause);
      clip.pause();
      clip.removeAttribute("src");
      clip.load();
      modal.close();
      suspend(false);
    };
  }, [audio, gallery]);

  useLayoutEffect(() => {
    const clip = video.current!;
    clip.src = publicAssetUrl(part.src);
    dialog.current!.querySelector('[aria-current]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
    void clip.play().catch(() => { /* Native controls also support manual playback. */ });
  }, [part]);

  const select = (next: number) => {
    setCue(0);
    setFailed(false);
    if (next === index) {
      const clip = video.current!;
      if (clip.error) clip.load();
      clip.currentTime = 0;
      void clip.play().catch(() => {});
    } else setIndex(next);
  };
  return <dialog ref={dialog} className="screening" aria-label={title}
    onKeyDown={e => e.stopPropagation()}
    onCancel={e => { e.preventDefault(); close(); }}
    onClick={e => { if (e.target === dialog.current) close(); }}>
    <header>
      <h2>{title}</h2>
      <span>{part.cues[cue]?.[lang]}</span>
      <button type="button" onClick={close} aria-label={zh ? "关闭影片" : "Close film"}>
        <svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true"><path d="m2 2 14 14M2 16 16 2" fill="none" stroke="currentColor" strokeWidth="1.8"/></svg>
      </button>
    </header>
    <video ref={video} playsInline controls muted={!sound} aria-label={part[lang]}
      onTimeUpdate={e => {
        const frame = Math.floor(e.currentTarget.currentTime * film.fps);
        setCue(Math.max(0, part.cues.findLastIndex(mark => mark.frame <= frame)));
      }}
      onError={e => { if (e.currentTarget.hasAttribute("src")) setFailed(true); }}
      onEnded={() => { if (!document.hidden && index + 1 < film.parts.length) select(index + 1); }} />
    {failed && <button type="button" className="screening-retry" onClick={() => select(index)}>{zh ? "重试播放" : "Retry"}</button>}
    <nav aria-label={zh ? "实机片段" : "Gameplay clips"}>
      {film.parts.map((chapter, i) => <button type="button" key={chapter.src}
        aria-current={index === i ? "true" : undefined} onClick={() => select(i)}>
        <small>{String(i + 1).padStart(2, "0")}</small>{chapter[lang]}
      </button>)}
    </nav>
  </dialog>;
}
