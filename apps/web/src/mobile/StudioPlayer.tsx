import { lazy, Suspense, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import type { SupportedLanguage } from "../i18n/resolveInitialLanguage";
import { publicAssetUrl } from "../platform/publicAssets";
import { voxnipWordmark } from "../content/voxnip";
import { rememberRecords } from "../space/studioRecords";
import { studioUrl } from "../studioSource";
import { MobileCloudArt } from "./MobileCloudArt";
import type { StudioItem } from "./studioCatalogue";

const source = studioUrl(true);
const ArchiveText = lazy(() => import("./ArchiveText"));

export function StudioPlayer({ visible, language, dark, selection, work, archive, anchor, reading, sound, onSound, onDisplay, onLive }: {
  visible: boolean; language: SupportedLanguage; dark: boolean; selection: string; work?: StudioItem;
  archive?: "profile" | "journal"; anchor?: string; reading: boolean;
  sound: boolean; onSound: (value: boolean) => void; onDisplay: (id: string) => void; onLive: (value: boolean) => void;
}) {
  const iframe = useRef<HTMLIFrameElement>(null);
  const ticket = useRef(0);
  const [photo, setPhoto] = useState<{ work: string; index: number }>();
  const [painting, setPainting] = useState(true);
  const channel = useRef<MessagePort | null>(null);
  const [phase, setPhase] = useState<"loading" | "live" | "paper">("loading");
  const active = visible && !reading;
  const handleMessage = useEffectEvent(({ data }: MessageEvent) => {
    if (data.type === "failed") setPhase("paper");
    if (data.type === "ready" && data.ticket === ticket.current) {
      setPainting(false);
      setPhase("live");
    }
    if (data.type === "sound") onSound(data.enabled);
    if (data.type === "photo") setPhoto({ work: data.work, index: data.index });
    if (active && data.type === "display" && data.id !== selection) onDisplay(data.id);
  });
  const mounted = phase !== "paper";
  useLayoutEffect(() => {
    if (!mounted) return;
    const frame = iframe.current!;
    const paint = () => {
      if (!frame.clientWidth || !frame.clientHeight || !channel.current) return;
      ++ticket.current;
      setPainting(true);
      channel.current.postMessage({ type: "paint", ticket: ticket.current });
    };
    const size = new ResizeObserver(paint);
    size.observe(frame);
    const connect = (event: MessageEvent) => {
      if (event.origin !== "null" || event.source !== iframe.current?.contentWindow ||
          event.data !== "space:touch-studio" || !event.ports[0]) return;
      channel.current?.close();
      channel.current = event.ports[0];
      rememberRecords(channel.current);
      channel.current.onmessage = handleMessage;
      paint();
    };
    window.addEventListener("message", connect);
    return () => {
      size.disconnect();
      window.removeEventListener("message", connect);
      channel.current?.close();
      channel.current = null;
    };
  }, [mounted]);

  const live = phase === "live";
  useEffect(() => onLive(live), [live, onLive]);
  useEffect(() => {
    if (live) channel.current?.postMessage({ type: "view", active, zh: language === "zh", dark: dark && !selection });
  }, [live, active, language, dark, selection]);
  useEffect(() => {
    if (live) channel.current?.postMessage({ type: "sound", enabled: sound });
  }, [live, sound]);
  useEffect(() => {
    if (active && live) channel.current?.postMessage({ type: "display", id: selection });
  }, [active, selection, live]);

  return <div className="studio-stage" data-phase={live && painting ? "painting" : phase} data-reading={reading}>
    {mounted && <iframe ref={iframe} title="STUDIO" src={source} allow="autoplay" sandbox="allow-scripts allow-downloads"
      inert={!live || painting || !active} onLoad={() => { if (!channel.current) setPhase("paper"); }} />}
    {visible && work && (reading || !mounted)
      ? <PhotoSet key={work.id} work={work} language={language} dark={dark}
        start={photo?.work === work.id ? photo.index : 0} />
      : visible && archive && !mounted
      ? <Suspense fallback={null}><ArchiveText section={archive} anchor={anchor} language={language} /></Suspense>
      : <MobileCloudArt paused={live || !visible} />}
  </div>;
}

function PhotoSet({ work, language, start, dark }: {
  work: StudioItem; language: SupportedLanguage; start: number; dark: boolean;
}) {
  const rail = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    rail.current?.children[start]?.scrollIntoView({ behavior: "instant", block: "nearest", inline: "center" });
  }, [start]);
  const title = work.title[language];
  return <section className="studio-photos">
    <div ref={rail} tabIndex={0} aria-label={title}>
      {work.images.map((image, i) => <img key={image} draggable={false}
        src={work.id === "tool_voxnip" && i === 0 ? voxnipWordmark(!dark) : publicAssetUrl(image)}
        loading={i === start ? "eager" : "lazy"} decoding="async" alt={title + " " + (i + 1)} />)}
    </div>
    <p>{language === "zh" ? work.note : work.noteEn}</p>
  </section>;
}
