import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useAudioDirector } from "../../audio/useAudioDirector";
import type { SupportedLanguage } from "../../i18n/resolveInitialLanguage";
import { WorkReel } from "./WorkReel";
import "./concert-player.css";

const performances = [
  { title: "Just Awake", id: "BV1TLCzzmEH1" },
  { title: "Repaint", id: "BV1s3CdzsEFC" },
  { title: "Drown out the noise and Push through the trash", id: "BV12HEz6KESZ" },
] as const;

function FullPerformance({ track }: { track: typeof performances[number] }) {
  const audio = useAudioDirector();
  useEffect(() => {
    // The cross-origin player owns its sound until the viewer leaves it.
    audio.setFilmAudible(true);
    return () => audio.setFilmAudible(false);
  }, [audio]);
  return <iframe key={track.id} title={track.title + " · bilibili"}
    src={`https://player.bilibili.com/player.html?bvid=${track.id}&autoplay=0&danmaku=0`}
    allow="autoplay; fullscreen; picture-in-picture"
    referrerPolicy="strict-origin-when-cross-origin" />;
}

export function ConcertPlayer({ source, poster, title, language, mobile = false }: {
  source: string; poster?: string; title: string; language: SupportedLanguage; mobile?: boolean;
}) {
  const [selected, select] = useState(-1);
  const stage = useRef<HTMLDivElement>(null);
  const track = performances[selected];
  useLayoutEffect(() => {
    // Place the selected player immediately below the fixed mobile header.
    // The embedded touch controls miss taps when lower in the scroll pane.
    if (mobile && track) stage.current?.scrollIntoView({ block: "start" });
  }, [mobile, track]);
  const zh = language === "zh";
  return <div ref={stage} className={mobile ? "concert" : "concert work-reel"}>
    {track ? <FullPerformance track={track} /> :
      <WorkReel source={source} title={title} poster={poster} mobile={mobile} />}
    <div className="concert__program">
      <button type="button" aria-pressed={!track} onClick={() => select(-1)}>
        {zh ? "现场混剪" : "Highlights"} <time>01:20</time>
      </button>
      <span>{zh ? "完整现场" : "Full songs"} · bilibili</span>
    </div>
    {performances.map((item, i) => <div key={item.id} className="concert__track">
      <button type="button" aria-pressed={i === selected} onClick={() => {
        if (mobile && selected === i) stage.current?.scrollIntoView({ block: "start" });
        else select(i);
      }}>
        <span aria-hidden="true">{i === selected ? "▶" : "0" + (i + 1)}</span>{item.title}
      </button>
      <a href={`https://www.bilibili.com/video/${item.id}/`} target="_blank" rel="noopener noreferrer"
        aria-label={(zh ? "在哔哩哔哩打开 " : "Open on bilibili · ") + item.title}>↗</a>
    </div>)}
  </div>;
}
