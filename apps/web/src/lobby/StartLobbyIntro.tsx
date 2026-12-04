import { useEffect, useRef, useState, type RefObject } from "react";
import {
  START_LOBBY_INTRO_SETTLE_HOLD_MS,
  START_LOBBY_INTRO_TOTAL_MS,
  sampleLobbyIntroDefocus,
  resolveLobbyIntroWipe,
  type LobbyShatterClock,
} from "./startLobbyIntroShatter.ts";

const INTRO_FONT_GRACE_MS = 900;
const INTRO_EXIT_FALLBACK_MS = 900;

/** StartLobby 的 R3F store 的最小结构:intro 只需要每帧 invalidate。 */
export type StartLobbyIntroStore = Readonly<{
  getState(): { invalidate(): void };
}>;

export type StartLobbyIntroProps = {
  /** 字体与字块几何均已就位，可从第一帧播放。 */
  ready: boolean;
  /** 共享组装时钟（秒），终态显示完整字形。 */
  clockRef: RefObject<LobbyShatterClock>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  storeRef: RefObject<StartLobbyIntroStore | null>;
  onSettled(): void;
  onExited(): void;
};

export function StartLobbyIntro({ ready, clockRef, canvasRef, storeRef, onSettled, onExited }: StartLobbyIntroProps) {
  const wipeRef = useRef<HTMLDivElement>(null);
  const [fontDelayed, setFontDelayed] = useState(false);
  const settledRef = useRef(false);
  const callbacksRef = useRef({ onSettled, onExited });
  const controlsRef = useRef<{ setReady(): void } | null>(null);

  useEffect(() => {
    callbacksRef.current = { onSettled, onExited };
  }, [onSettled, onExited]);

  useEffect(() => {
    const wipeElement = wipeRef.current;
    if (!wipeElement) return undefined;
    const wipe: HTMLDivElement = wipeElement;

    let destroyed = false;
    let started = false;
    let rafId: number | null = null;
    let startAtMs: number | null = null;
    let hiddenAtMs: number | null = null;
    let exitTimerId: number | null = null;
    let fallbackTimerId: number | null = null;
    const clock = clockRef.current;
    const typeCanvas = canvasRef.current;
    const initialBlurPx = Math.min(11, Math.max(4, Math.min(window.innerWidth, window.innerHeight) * 0.011));
    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");

    function invalidateScene() {
      storeRef.current?.getState().invalidate();
    }

    function paintWipe(elapsedMs: number) {
      const state = resolveLobbyIntroWipe(elapsedMs);
      wipe.style.opacity = String(state.opacity);
    }

    // 推进字块组装与白场渐隐时钟，按需重绘标题。
    function paintScene(elapsedMs: number) {
      clock.value = elapsedMs / 1000;
      const blurPx = initialBlurPx * sampleLobbyIntroDefocus(elapsedMs);
      if (typeCanvas) typeCanvas.style.filter = blurPx >= 0.1 ? `blur(${blurPx.toFixed(2)}px)` : "";
      invalidateScene();
      paintWipe(elapsedMs);
    }

    function settle() {
      if (settledRef.current) return;
      settledRef.current = true;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (fallbackTimerId !== null) {
        window.clearTimeout(fallbackTimerId);
        fallbackTimerId = null;
      }
      paintScene(START_LOBBY_INTRO_TOTAL_MS);
      callbacksRef.current.onSettled();
      exitTimerId = window.setTimeout(() => callbacksRef.current.onExited(), INTRO_EXIT_FALLBACK_MS);
    }

    function onAnimationFrame(nowMs: number) {
      rafId = null;
      if (destroyed || startAtMs === null) return;
      const elapsedMs = nowMs - startAtMs;
      if (elapsedMs >= START_LOBBY_INTRO_TOTAL_MS + START_LOBBY_INTRO_SETTLE_HOLD_MS) {
        settle();
        return;
      }
      paintScene(elapsedMs);
      rafId = requestAnimationFrame(onAnimationFrame);
    }

    function start() {
      if (destroyed || started || settledRef.current) return;
      started = true;
      if (fallbackTimerId !== null) {
        window.clearTimeout(fallbackTimerId);
        fallbackTimerId = null;
      }
      startAtMs = performance.now();
      paintScene(0);
      if (document.hidden) hiddenAtMs = startAtMs;
      else rafId = requestAnimationFrame(onAnimationFrame);
    }

    function onVisibilityChange() {
      if (destroyed || startAtMs === null || settledRef.current) return;
      if (document.visibilityState === "hidden") {
        hiddenAtMs = performance.now();
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
      } else if (hiddenAtMs !== null) {
        startAtMs += performance.now() - hiddenAtMs;
        hiddenAtMs = null;
        rafId ??= requestAnimationFrame(onAnimationFrame);
      }
    }

    function onMotionPreferenceChange(event: MediaQueryListEvent) {
      if (event.matches) settle();
    }

    controlsRef.current = { setReady: start };
    fallbackTimerId = window.setTimeout(() => setFontDelayed(true), INTRO_FONT_GRACE_MS);

    paintScene(0);

    window.addEventListener("pointerdown", settle, { capture: true });
    document.addEventListener("visibilitychange", onVisibilityChange);
    motionPreference.addEventListener("change", onMotionPreferenceChange);

    return () => {
      destroyed = true;
      typeCanvas?.style.removeProperty("filter");
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (exitTimerId !== null) window.clearTimeout(exitTimerId);
      if (fallbackTimerId !== null) window.clearTimeout(fallbackTimerId);
      window.removeEventListener("pointerdown", settle, { capture: true });
      document.removeEventListener("visibilitychange", onVisibilityChange);
      motionPreference.removeEventListener("change", onMotionPreferenceChange);
      controlsRef.current = null;
    };
  }, [canvasRef, clockRef, storeRef]);

  useEffect(() => {
    if (ready) controlsRef.current?.setReady();
  }, [ready]);

  return (
    <div
      className="start-lobby__intro"
      data-font-delayed={fontDelayed || undefined}
      aria-hidden="true"
      onTransitionEnd={(event) => {
        if (event.propertyName !== "opacity" || !settledRef.current) return;
        callbacksRef.current.onExited();
      }}
    >
      <div ref={wipeRef} className="start-lobby__intro-wipe" />
    </div>
  );
}
