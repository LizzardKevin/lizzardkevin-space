import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import type { SupportedLanguage } from "../i18n/resolveInitialLanguage";
import { rememberRecords } from "../space/studioRecords";
import { studioUrl, watchStudioConnection } from "../studioSource";
import lightDesk from "./studio-light.webp";
import darkDesk from "./studio-dark.webp";
import { Turntable } from "./Turntable";
import type { StudioView } from "./studioView";

const source = studioUrl(true);

export function StudioPlayer({ view, visible, language, dark, selection, highlight, sound, onSound, onDisplay, onReady, onSource }: {
  view: StudioView; visible: boolean; language: SupportedLanguage; dark: boolean; selection: string; highlight: string;
  sound: boolean | null; onSound: (value: boolean | null) => void; onDisplay: (id: string) => void;
  onReady: (ready: boolean) => void;
  onSource: (id: "profile" | "journal", point: { x: number; y: number }) => void;
}) {
  const iframe = useRef<HTMLIFrameElement>(null);
  const ticket = useRef(0);
  const [painting, setPainting] = useState(true);
  const [holdingPreview, setHoldingPreview] = useState(false);
  // On a cold visit the full assembly otherwise competes with the first
  // interactive model for the same connection. Deep links go straight in.
  const [firstFrame, setFirstFrame] = useState(Boolean(selection || !visible));
  const channel = useRef<MessagePort | null>(null);
  const [phase, setPhase] = useState<"loading" | "live" | "paper">("loading");
  const active = visible;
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
    if (data.type === "source") onSource(data.id, data.point);
    if (active && data.type === "display" && data.id !== selection) onDisplay(data.id);
  });
  const loading = phase !== "paper";
  const mounted = loading && (firstFrame || Boolean(selection));
  const initialView = useEffectEvent(() => {
    channel.current?.postMessage({ type: "view", active, zh: language === "zh", dark });
  });
  useLayoutEffect(() => {
    if (!mounted) return;
    const frame = iframe.current!;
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
      channel.current?.close();
      channel.current = event.ports[0];
      rememberRecords(channel.current);
      channel.current.postMessage({ type: "angles", hand: view.hand, tilt: view.tilt, frame: view.frame });
      channel.current.onmessage = handleMessage;
      initialView();
      paint();
    };
    window.addEventListener("message", connect);
    const screening = (e: Event) => channel.current?.postMessage({ type:"screening", open:(e as CustomEvent<boolean>).detail });
    const ink = (e: Event) => channel.current?.postMessage({ type: "ink", frame: (e as CustomEvent<number[]>).detail });
    window.addEventListener("studio-ink", ink);
    window.addEventListener("space:screening", screening);
    return () => {
      window.removeEventListener("studio-ink", ink);
      window.removeEventListener("space:screening", screening);
      connected();
      size.disconnect();
      window.removeEventListener("message", connect);
      channel.current?.close();
      channel.current = null;
    };
  }, [mounted, view]);

  const live = phase === "live";
  // A stalled download or GPU fence must still leave the shelf usable.
  useEffect(() => {
    if (!active || !loading || (live && !painting)) return;
    const deadline = window.setTimeout(() => setPhase("paper"), 45000);
    return () => window.clearTimeout(deadline);
  }, [active, loading, live, painting]);
  useEffect(() => {
    if (firstFrame || live || phase === "paper") onReady(true);
  }, [firstFrame, live, phase, onReady]);
  useEffect(() => {
    if (!mounted || !active) return;
    return view.subscribe((hand, tilt, framingOnly) => {
      if (framingOnly) channel.current?.postMessage({ type: "frame", frame: view.frame });
      else if (!selection) channel.current?.postMessage({ type: "angles", hand, tilt, frame: view.frame });
    });
  }, [mounted, active, selection, view]);
  useEffect(() => {
    if (mounted) initialView();
  }, [mounted, active, language, dark]);
  useEffect(() => {
    if (live && sound !== null) channel.current?.postMessage({ type: "sound", enabled: sound });
  }, [live, sound]);
  useEffect(() => {
    if (active && live) channel.current?.postMessage({ type: "display", id: selection, preview: highlight });
  }, [active, selection, highlight, live]);

  // Replacing the canvas during a touch loses the captured finger. Keep
  // forwarding its angles to the ready machine until release or cancellation.
  const preview = visible && !selection && (!live || holdingPreview);
  return <div className="studio-stage" data-phase={live && (painting || preview) ? "painting" : phase} inert={!!selection}>
    {preview && <Turntable view={view} highlight={highlight} dark={dark} onSelect={onDisplay} onHold={setHoldingPreview}
      loading={loading} onFirstFrame={setFirstFrame} language={language} />}
    {(!selection || live) && <img className="studio-poster" src={dark ? darkDesk : lightDesk}
      alt={language === "zh" ? "STUDIO 机箱与唱片架" : "STUDIO player and record rack"}
      aria-hidden="true" fetchPriority="high" draggable={false} />}
    {mounted && <iframe ref={iframe} title="STUDIO" src={source} allow="autoplay" sandbox="allow-scripts allow-downloads"
      inert={!live || painting || preview || !active || !!selection} />}
  </div>;
}
