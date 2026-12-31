import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { useNavigationType } from "react-router-dom";
import { MACHINE_NAME, WHITE_MS, type GalleryDeparture } from "../space/roomMotion";
import { usePageLanguage } from "../i18n/usePageLanguage";
import { useAudioDirector } from "../audio/useAudioDirector";
import { playGatewaySound } from "../lobby/gatewaySound";
import { rememberRecords } from "../space/studioRecords";
import { acceptProjection } from "../media/projectionFrames";
import { readStudioLens } from "./workLens";
import { studioUrl, watchStudioConnection } from "../studioSource";
import "./machineRoom.css";

const playerUrl = studioUrl(false);
type Phase = "preparing" | "staged" | "active" | "outside" | "failed";

export function MachineRoom({ open, initialWork, onSelection, leaving, departure, sound, onShotEnd, onMachineHidden, onUpload, onReady, onExit }: {
  open: boolean;
  initialWork?: string;
  onSelection: (id: string | null) => void;
  leaving: boolean;
  departure: GalleryDeparture | null;
  sound: boolean;
  onShotEnd: () => void;
  onMachineHidden: () => void;
  onUpload: (uploading: boolean) => void;
  onReady: () => void;
  onExit: (options?: { fromEscape?: boolean }) => void;
}) {
  const zh = usePageLanguage() === "zh";
  const audio = useAudioDirector();
  const surface = useRef<HTMLDivElement>(null);
  const player = useRef<HTMLIFrameElement>(null);
  const [status, setStatus] = useState<{ revision: string; phase: Phase } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [crossed, setCrossed] = useState(false);
  const session = useRef<MessagePort | null>(null);
  const revision = String(attempt);
  const phase = status?.revision === revision ? status.phase : "preparing";
  const frameFailed = phase === "failed";
  const navigation = useNavigationType();
  const selection = useRef<string | null | undefined>(undefined);
  const selected = useEffectEvent((id: string | null) => {
    if (!open || leaving || phase !== "active" || selection.current === id) return;
    selection.current = id;
    onSelection(id);
  });

  useLayoutEffect(() => {
    if (frameFailed) return;
    let stopFilm: (() => void) | undefined;
    const connected = watchStudioConnection(player.current!, () => setStatus({ revision, phase: "failed" }));
    function bind(event: MessageEvent) {
      if (event.source !== player.current?.contentWindow || event.origin !== "null" ||
          event.data !== "space:machine-frame" || !event.ports[0]) return;
      window.removeEventListener("message", bind);
      connected();
      const port = session.current = event.ports[0];
      stopFilm = acceptProjection(port);
      rememberRecords(port);
      port.onmessage = ({ data }) => {
        if (data?.type === "selection") {
          selected(data.id);
          return;
        }
        if (data?.type === "projection") {
          window.dispatchEvent(new CustomEvent("studio:projection", { detail: data.item }));
          return;
        }
        if (data === "uploading") setStatus({ revision, phase: "preparing" });
        // A draw queued before context loss can still report readiness on the next frame.
        if (data === "failed") {
          port.onmessage = null;
          setStatus({ revision, phase: "failed" });
          return;
        }
        if (data === "staged" || data === "outside") setStatus({ revision, phase: data });
        if (data === "active") {
          setStatus({ revision, phase: "active" });
          onReady();
        }
      };
    }
    window.addEventListener("message", bind);
    return () => {
      connected();
      stopFilm?.();
      window.removeEventListener("message", bind);
      if (session.current) session.current.onmessage = null;
      session.current?.close();
      session.current = null;
    };
  }, [onReady, revision, frameFailed]);

  const uploading = !open && status?.revision === revision && status.phase === "preparing";
  // A new player or browser traversal can request a different work. Echoing
  // the player's own address replacements would replay an in-flight flip.
  useEffect(() => {
    if (!open || leaving || phase !== "active") {
      selection.current = undefined;
      return;
    }
    if (selection.current !== undefined && navigation !== "POP") return;
    const id = initialWork ?? null;
    if (id !== (selection.current ?? null)) session.current?.postMessage({ type: "select", id });
    selection.current = id;
  }, [open, leaving, phase, initialWork, navigation]);
  useEffect(() => {
    if (!open || leaving || phase !== "active") return;
    const lens = (e: Event) => session.current?.postMessage({ type: "work-lens", lens: (e as CustomEvent).detail });
    session.current?.postMessage({ type: "work-lens", lens: readStudioLens() });
    const select = (e: Event) => session.current?.postMessage({ type: "select", id: (e as CustomEvent<string>).detail });
    const preview = (e: Event) => session.current?.postMessage({ type: "preview", id: (e as CustomEvent<string | null>).detail });
    const directory = (e: Event) => session.current?.postMessage({ type: "directory", open: (e as CustomEvent<boolean>).detail });
    const screening = (e: Event) => session.current?.postMessage({ type: "screening", open: (e as CustomEvent<boolean>).detail });
    window.addEventListener("space:select-work", select);
    window.addEventListener("space:preview-work", preview);
    window.addEventListener("space:directory", directory);
    window.addEventListener("space:screening", screening);
    window.addEventListener("space:work-lens", lens);
    return () => {
      window.removeEventListener("space:select-work", select);
      window.removeEventListener("space:preview-work", preview);
      window.removeEventListener("space:directory", directory);
      window.removeEventListener("space:screening", screening);
      window.removeEventListener("space:work-lens", lens);
    };
  }, [open, leaving, phase]);
  useEffect(() => {
    if (!uploading) return;
    onUpload(true);
    return () => onUpload(false);
  }, [uploading, onUpload]);
  useEffect(() => {
    if (phase === "active") session.current?.postMessage({ sound, zh });
  }, [phase, sound, zh]);
  useEffect(() => {
    if (leaving && phase === "active") session.current?.postMessage("withdraw");
  }, [leaving, phase]);
  useEffect(() => {
    if (leaving && !departure && (phase === "outside" || phase === "failed")) onMachineHidden();
  }, [leaving, departure, phase, onMachineHidden]);
  useEffect(() => {
    if (!open || !audio.isUnlocked()) return;
    // The gallery's context is suspended while the player owns the room.
    if (phase === "staged" || (leaving && phase === "active")) {
      return playGatewaySound("transfer", audio.channelVolume("sfx"), false);
    }
    if (phase === "active") return playGatewaySound("latch", audio.channelVolume("sfx"), false);
  }, [open, phase, leaving, audio]);
  useEffect(() => {
    if (!open) return;
    audio.setFilmAudible(true);
    return () => audio.setFilmAudible(false);
  }, [audio, open]);
  useLayoutEffect(() => {
    if (open && departure && !leaving && (phase === "staged" || phase === "failed")) {
      departure.launch(Number(document.timeline.currentTime));
    }
  }, [departure, leaving, open, phase]);
  useLayoutEffect(() => {
    if (!open || departure === null) return;
    const el = surface.current!;
    let frame = 0;
    const advance = (now: number) => {
      const sample = departure.sample(now);
      el.style.setProperty("--wash", String(sample.exposure));
      if (!sample.complete) frame = requestAnimationFrame(advance);
      else onShotEnd();
    };
    advance(Number(document.timeline.currentTime));
    return () => cancelAnimationFrame(frame);
  }, [open, departure, onShotEnd]);

  useEffect(() => {
    if (!open || departure !== null) return;
    const timer = window.setTimeout(() => setCrossed(true), WHITE_MS);
    return () => window.clearTimeout(timer);
  }, [open, departure]);
  useEffect(() => {
    if (!crossed || phase !== "staged") return;
    session.current?.postMessage("enter");
  }, [crossed, phase]);

  useEffect(() => {
    if (!open || leaving) return;
    function cancel(e: KeyboardEvent) {
      if (e.key !== "Escape" || e.defaultPrevented || e.repeat || e.isComposing) return;
      if (phase !== "active") {
        onExit({ fromEscape: true });
        return;
      }
      // Directory choices and direct links can leave focus in this document.
      // The player already handles Escape when the canvas has focus.
      if (!selection.current || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      session.current?.postMessage({ type: "select", id: null });
    }
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  }, [open, leaving, phase, onExit]);

  const stage = !open ? "warm"
    : leaving ? (departure ? "returning" : phase === "active" ? "withdrawing" : "outside")
    : departure ? "dive"
    : phase === "staged" && crossed ? "entering" : phase;
  return (
    <div className="machine-room" ref={surface} data-stage={stage} aria-hidden={!open}>
      {!frameFailed && <iframe
        key={revision}
        ref={player}
        title={MACHINE_NAME}
        allow="autoplay"
        sandbox="allow-scripts allow-downloads allow-popups allow-popups-to-escape-sandbox"
        src={playerUrl}
        hidden={phase === "outside" || ((!open || !!departure) && status?.revision === revision && status.phase === "staged")}
        inert={stage !== "active"}
        tabIndex={stage === "active" ? 0 : -1}
      />}
      {stage === "preparing" && <span className="machine-room__wait" role="status">
        {zh ? "加载中" : "Loading"}
      </span>}
      {stage === "failed" && <div className="machine-room__failure" role="alert">
        <span>{zh ? "机箱未能载入" : "The player could not load"}</span>
        <button type="button" onClick={() => {
          setStatus(null);
          setAttempt(n => n + 1);
        }}>{zh ? "重试" : "Retry"}</button>
        <button type="button" onClick={() => onExit()}>SPACE</button>
      </div>}
    </div>
  );
}
