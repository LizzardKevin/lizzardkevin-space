import { lazy, Suspense, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import type { SupportedLanguage } from "../i18n/resolveInitialLanguage";
import { publicAssetUrl } from "../platform/publicAssets";
import { voxnipWordmark } from "../content/voxnip";
import { rememberRecords } from "../space/studioRecords";
import { acceptProjection } from "../media/projectionFrames";
import { studioUrl, watchStudioConnection } from "../studioSource";
import lightDesk from "./studio-light.webp";
import darkDesk from "./studio-dark.webp";
import { Turntable } from "./Turntable";
import type { StudioView } from "./studioView";
import type { StudioItem } from "./studioCatalogue";

const source = studioUrl(true);
const ArchiveText = lazy(() => import("./ArchiveText"));

export function StudioPlayer({ view, visible, language, dark, selection, work, archive, anchor, reading, sound, onSound, onDisplay, onLive }: {
  view: StudioView; visible: boolean; language: SupportedLanguage; dark: boolean; selection: string; work?: StudioItem;
  archive?: "profile" | "journal"; anchor?: string; reading: boolean;
  sound: boolean | null; onSound: (value: boolean | null) => void; onDisplay: (id: string) => void; onLive: (value: boolean) => void;
}) {
  const iframe = useRef<HTMLIFrameElement>(null);
  const ticket = useRef(0);
  const [photo, setPhoto] = useState<{ work: string; index: number }>();
  const [painting, setPainting] = useState(true);
  const [holdingPreview, setHoldingPreview] = useState(false);
  const channel = useRef<MessagePort | null>(null);
  const [phase, setPhase] = useState<"loading" | "live" | "paper">("loading");
  const active = visible && !reading;
  const handleMessage = useEffectEvent(({ data }: MessageEvent) => {
    if (data.type === "failed") {
      ++ticket.current;
      setPhase("paper");
    }
    if (data.type === "ready" && data.ticket === ticket.current) {
      setPainting(false);
      setPhase("live");
    }
    if (data.type === "hand") view.setHand(data.hand);
    if (data.type === "sound") onSound(data.enabled);
    if (data.type === "photo") setPhoto({ work: data.work, index: data.index });
    if (active && data.type === "display" && data.id !== selection) onDisplay(data.id);
  });
  const mounted = phase !== "paper";
  useLayoutEffect(() => {
    if (!mounted) return;
    const frame = iframe.current!;
    let stopFilm: (() => void) | undefined;
    const paint = () => {
      if (!frame.clientWidth || !frame.clientHeight || !channel.current) return;
      ++ticket.current;
      setPainting(true);
      channel.current.postMessage({ type: "paint", ticket: ticket.current });
    };
    const connected = watchStudioConnection(frame, () => setPhase("paper"));
    const size = new ResizeObserver(paint);
    size.observe(frame);
    const connect = (event: MessageEvent) => {
      if (event.origin !== "null" || event.source !== iframe.current?.contentWindow ||
          event.data !== "space:touch-studio" || !event.ports[0]) return;
      connected();
      stopFilm?.();
      channel.current?.close();
      channel.current = event.ports[0];
      stopFilm = acceptProjection(channel.current);
      rememberRecords(channel.current);
      channel.current.onmessage = handleMessage;
      paint();
    };
    window.addEventListener("message", connect);
    const screening = (e: Event) => channel.current?.postMessage({ type:"screening", open:(e as CustomEvent<boolean>).detail });
    window.addEventListener("space:screening", screening);
    return () => {
      window.removeEventListener("space:screening", screening);
      connected();
      stopFilm?.();
      size.disconnect();
      window.removeEventListener("message", connect);
      channel.current?.close();
      channel.current = null;
    };
  }, [mounted]);

  const live = phase === "live";
  // A stalled download or GPU fence must still leave the shelf usable.
  useEffect(() => {
    if (!active || !mounted || (live && !painting)) return;
    const deadline = window.setTimeout(() => setPhase("paper"), 45000);
    return () => window.clearTimeout(deadline);
  }, [active, mounted, live, painting]);
  useEffect(() => onLive(live), [live, onLive]);
  useEffect(() => {
    if (!live || !active || selection) return;
    return view.subscribe((hand, tilt) => channel.current?.postMessage({ type: "angles", hand, tilt }));
  }, [live, active, selection, view]);
  useEffect(() => {
    if (live) channel.current?.postMessage({ type: "view", active, zh: language === "zh", dark: dark && !selection });
  }, [live, active, language, dark, selection]);
  useEffect(() => {
    if (live && sound !== null) channel.current?.postMessage({ type: "sound", enabled: sound });
  }, [live, sound]);
  useEffect(() => {
    if (active && live) channel.current?.postMessage({ type: "display", id: selection });
  }, [active, selection, live]);

  // Replacing the canvas during a touch loses the captured finger. Keep
  // forwarding its angles to the ready machine until release or cancellation.
  const preview = visible && !selection && (!live || holdingPreview);
  return <div className="studio-stage" data-phase={live && (painting || preview) ? "painting" : phase} data-reading={reading}>
    {preview && <Turntable view={view} dark={dark} onSelect={onDisplay} onHold={setHoldingPreview}
      loading={mounted} language={language} />}
    {!reading && (!selection || live) && <img className="studio-poster" src={dark ? darkDesk : lightDesk}
      alt={language === "zh" ? "STUDIO 机箱与唱片架" : "STUDIO player and record rack"}
      aria-hidden="true" fetchPriority="high" draggable={false} />}
    {mounted && <iframe ref={iframe} title="STUDIO" src={source} allow="autoplay" sandbox="allow-scripts allow-downloads"
      inert={!live || painting || preview || !active} />}
    {visible && work && (reading || !live)
      ? <PhotoSet key={work.id} work={work} language={language} dark={dark}
        start={photo?.work === work.id ? photo.index : 0} />
      : visible && archive && !live
      ? <Suspense fallback={null}><ArchiveText section={archive} anchor={anchor} language={language} /></Suspense>
      : null}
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
