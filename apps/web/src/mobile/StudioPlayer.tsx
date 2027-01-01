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
  const [attempt, setAttempt] = useState(0);
  const [transfer, setTransfer] = useState({ loaded: 0, total: 0 });
  const [delayed, setDelayed] = useState(false);
  const [seenPreview, setSeenPreview] = useState(false);
  const [holdingPreview, setHoldingPreview] = useState(false);
  // On a cold visit the full assembly otherwise competes with the first
  // interactive model for the same connection. Deep links go straight in.
  const [firstFrame, setFirstFrame] = useState(Boolean(selection || !visible));
  const channel = useRef<MessagePort | null>(null);
  const [phase, setPhase] = useState<"loading" | "live" | "paper">("loading");
  const active = visible;
  const live = phase === "live";
  if (selection && !firstFrame) setFirstFrame(true);
  const mounted = phase !== "paper" && firstFrame;
  const preview = visible && (!live || holdingPreview) && (!selection || seenPreview);
  const fail = useEffectEvent(() => {
    ++ticket.current;
    setPhase("paper");
  });
  const handleMessage = useEffectEvent(({ data }: MessageEvent) => {
    if (data.type === "failed") fail();
    if (data.type === "transfer" && data.loaded > 0) {
      setTransfer({ loaded: data.loaded, total: data.total });
      setDelayed(false);
    }
    if (data.type === "ready" && data.ticket === ticket.current) {
      setDelayed(false);
      setPhase("live");
    }
    if (data.type === "hand") view.setHand(data.hand);
    if (data.type === "sound") onSound(data.enabled);
    if (data.type === "source") onSource(data.id, data.point);
    if (active && data.type === "display" && data.id !== selection) onDisplay(data.id);
  });
  const needsPaint = useEffectEvent(() => !live);
  const initialView = useEffectEvent(() => {
    channel.current?.postMessage({ type: "view", active, zh: language === "zh", dark });
  });
  useLayoutEffect(() => {
    if (!mounted) return;
    const frame = iframe.current!;
    const paint = () => {
      // After the first draw the renderer owns resizes, including Safari's
      // moving toolbars. Never place an inert poster over a running scene.
      if (!needsPaint() || !frame.clientWidth || !frame.clientHeight || !channel.current) return;
      ++ticket.current;
      channel.current.postMessage({ type: "paint", ticket: ticket.current });
    };
    const connected = watchStudioConnection(frame, () => fail());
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
      const port = channel.current;
      port.onmessage = event => {
        if (port === channel.current) handleMessage(event);
      };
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
  }, [mounted, view, attempt]);

  // An older build discarded even a healthy transfer at 45 s. Only offer
  // a retry on a stall, keeping the current request and controls alive.
  useEffect(() => {
    if (!active || phase !== "loading") return;
    const deadline = window.setTimeout(() => setDelayed(true), 45000);
    return () => window.clearTimeout(deadline);
  }, [active, phase, transfer, attempt]);
  function retry() {
    ++ticket.current;
    setAttempt(n => n + 1);
    setDelayed(false);
    setTransfer({loaded: 0, total: 0});
    setFirstFrame(true);
    setPhase("loading");
  }
  useEffect(() => {
    if (seenPreview || live) onReady(true);
  }, [seenPreview, live, onReady]);
  useEffect(() => {
    // If the preview mesh stalls independently, the angle sheet can keep
    // responding while we let the main player start without that mesh.
    if (firstFrame || !seenPreview) return;
    const timer = setTimeout(() => setFirstFrame(true), 4000);
    return () => clearTimeout(timer);
  }, [firstFrame, seenPreview]);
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
  return <div className="studio-stage" data-phase={live && preview ? "painting" : phase} inert={!!selection}>
    {preview && <Turntable view={view} highlight={highlight} dark={dark} onSelect={onDisplay} onHold={setHoldingPreview}
      active={!selection && !live && phase === "loading"}
      transfer={phase === "paper" ? -1 : transfer.total ? Math.min(1, transfer.loaded / transfer.total) : 0}
      onVisible={setSeenPreview} onFirstFrame={setFirstFrame} language={language} />}
    {preview && !selection && (phase === "paper" || delayed) &&
      <button type="button" className="studio-view-mode" onClick={retry}>
        {language === "zh" ? "重新载入 3D" : "Retry 3D"}
      </button>}
    {preview && phase === "paper" && seenPreview && <img className="studio-poster" src={dark ? darkDesk : lightDesk}
      alt={language === "zh" ? "STUDIO 机箱与唱片架" : "STUDIO player and record rack"}
      aria-hidden="true" decoding="async" draggable={false} />}
    {mounted && <iframe key={attempt} ref={iframe} title="STUDIO" src={source} allow="autoplay" sandbox="allow-scripts allow-downloads"
      inert={!live || preview || !active || !!selection} />}
  </div>;
}
