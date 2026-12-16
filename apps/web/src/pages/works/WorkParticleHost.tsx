import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { loadParticleCache, particleCacheUrlFor } from "../../particles/particleCacheLoader.ts";
import { ScrollTrigger } from "../../scroll/scrollGsap";
import { prefersReducedMotion } from "../../scroll/useLenisScroll";
import { WorkParticleSession, warmNeighbours } from "./WorkParticleSession";
import { particleDeadline } from "../../particles/particleDeadline";

const loadParticleEngine = () => import("../../particles/ParticlePointsRenderer.ts");

/** A persistent canvas/renderer. Only the latest generation may commit a compiled layer. */
export function WorkParticleHost({ exhibitId, nextId, prevId, onReady, onError }: {
  exhibitId?: string; nextId?: string; prevId?: string; onReady?: () => void; onError?: (message: string) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const sessionRef = useRef<WorkParticleSession | null>(null);
  const [engine, setEngine] = useState<Awaited<ReturnType<typeof loadParticleEngine>>>();
  const [bootEpoch, setBootEpoch] = useState(0);
  const callbacks = useRef({ exhibitId, onReady, onError });
  useLayoutEffect(() => { callbacks.current = { exhibitId, onReady, onError }; }, [exhibitId, onReady, onError]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !engine || !callbacks.current.exhibitId) return;
    // StrictMode may retire an async init after its replacement has started.
    // Separate DOM canvases prevent the retired WebGL context from losing the live one.
    const canvas = document.createElement("canvas");
    canvas.dataset.workParticleState = "pending";
    canvas.setAttribute("aria-hidden", "true");
    Object.assign(canvas.style, { width: "100%", height: "100%", display: "block" });
    host.appendChild(canvas);
    const renderer = new engine.ParticlePointsRenderer(true);
    renderer.viewOffsetFactor = .44;
    renderer.reducedMotion = prefersReducedMotion();
    let disposed = false, running = false, hasFrame = false;
    let raf = 0, lastAt = 0;
    const trace = import.meta.env.DEV && new URLSearchParams(location.search).get("wpTrace") === "1";
    const perf = import.meta.env.DEV && new URLSearchParams(location.search).get("wpPerf") === "1";
    let perfFrames = 0, perfMs = 0;
    let morphTrigger: ScrollTrigger | null = null;
    const frame = (now: number) => {
      if (disposed) return;
      if (!callbacks.current.exhibitId) { running = false; lastAt = 0; return; }
      if (perf && lastAt) {
        perfFrames++; perfMs += now - lastAt;
        if (perfMs >= 2000) {
          console.info(`[wpPerf] avg frame ${(perfMs / perfFrames).toFixed(2)}ms (${perfFrames} frames / ${perfMs.toFixed(0)}ms)`);
          perfFrames = 0; perfMs = 0;
        }
      }
      renderer.update(lastAt ? Math.min((now - lastAt) / 1000, .05) : 0);
      if (trace) canvas.dataset.workParticleFrame = JSON.stringify({ at: now, ...renderer.getTransitionState() });
      lastAt = now;
      if (renderer.reducedMotion) {
        running = false;
        lastAt = 0;
      } else {
        raf = requestAnimationFrame(frame);
      }
    };
    const resume = () => {
      if (document.hidden || !hasFrame || disposed || !callbacks.current.exhibitId) {
        cancelAnimationFrame(raf); running = false; lastAt = 0;
        perfFrames = 0; perfMs = 0;
        if (document.hidden) renderer.resetWake();
      } else if (!running) {
        running = true; lastAt = 0; raf = requestAnimationFrame(frame);
      }
    };
    const measure = () => {
      const copy = document.querySelector<HTMLElement>("#work-hero .ark-work-reading");
      if (disposed || !copy) return;
      const rect = copy.getBoundingClientRect();
      const y = copy.closest(".ark-scroll")?.scrollTop ?? 0;
      renderer.setCopyBounds({ right: rect.right, bottom: rect.bottom + y });
      resume();
    };
    const layout = new ResizeObserver(measure);
    const resize = () => {
      renderer.resize(window.innerWidth, window.innerHeight, devicePixelRatio || 1);
      measure();
    };
    const pointer = (event: PointerEvent) => {
      if (!callbacks.current.exhibitId) return;
      const x = event.clientX / window.innerWidth * 2 - 1;
      const y = 1 - event.clientY / window.innerHeight * 2;
      renderer.setCursor(x, y);
      resume();
      if (event.pointerType === "mouse" || (event.pointerType === "pen" && event.buttons === 0)) renderer.moveWake(x, y, event.timeStamp);
      else renderer.leaveWake();
    };
    const leave = () => { renderer.setCursor(10, 10); renderer.leaveWake(); resume(); };
    const blur = () => { renderer.setCursor(10, 10); renderer.resetWake(); resume(); };
    const motion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const motionChanged = () => {
      renderer.reducedMotion = motion?.matches ?? false;
      if (renderer.reducedMotion) {
        renderer.resetWake();
        if (canvas.dataset.workParticleState === "ready") renderer.skipIntro();
      }
      resume();
    };
    motion?.addEventListener("change", motionChanged);
    const bindMorph = () => {
      morphTrigger?.kill(); morphTrigger = null;
      const scroller = document.querySelector<HTMLElement>(".ark-scroll");
      const anchor = document.getElementById("work-media") ?? scroller?.querySelector<HTMLElement>(".ark-footer");
      if (scroller && anchor) {
        const end = () => Math.max(anchor.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - scroller.clientHeight * .25, 1);
        renderer.setMorphProgress(scroller.scrollTop / end());
        morphTrigger = ScrollTrigger.create({
          trigger: anchor, scroller, start: 0, end, invalidateOnRefresh: true,
          onUpdate: self => { renderer.setMorphProgress(self.progress); resume(); },
        });
      }
    };
    const forcedProfile = import.meta.env.DEV && new URLSearchParams(location.search).get("wpBackend") === "webgl2" ? "simplified" : undefined;
    const initialized = particleDeadline(renderer.init(canvas, undefined, forcedProfile).then(() => { if (!disposed) resize(); }));
    const session = new WorkParticleSession(
      renderer, (id, signal, priority) => loadParticleCache(particleCacheUrlFor(id), signal, priority), initialized,
      (id, state, message) => {
        if (disposed || callbacks.current.exhibitId !== id) return;
        canvas.dataset.workParticleState = state;
        canvas.dataset.workParticleExhibit = id;
        if (state === "pending") { layout.disconnect(); morphTrigger?.kill(); morphTrigger = null; resume(); }
        if (state === "ready") {
          canvas.style.visibility = "";
          hasFrame = true;
          layout.disconnect();
          const copy = document.querySelector<HTMLElement>("#work-hero .ark-work-reading");
          if (copy) layout.observe(copy);
          measure();
          bindMorph();
          if (prefersReducedMotion()) renderer.skipIntro();
          if (import.meta.env.DEV) {
            const query = new URLSearchParams(window.location.search);
            const intro = query.get("wpIntro");
            if (intro === "0") renderer.skipIntro();
            else if (intro !== null && Number.isFinite(Number(intro))) renderer.setIntroProgress(Number(intro));
            const morph = query.get("wpMorph");
            if (morph !== null && Number.isFinite(Number(morph))) {
              morphTrigger?.kill(); morphTrigger = null; renderer.setMorphProgress(Number(morph));
            }
            const px = Number.parseFloat(query.get("px") ?? ""), py = Number.parseFloat(query.get("py") ?? "");
            if (Number.isFinite(px) || Number.isFinite(py)) {
              renderer.setCursor(Number.isFinite(px) ? px : 0, Number.isFinite(py) ? py : 0);
              renderer.snapCursorToTarget();
            }
          }
          renderer.update(0);
          resume();
          callbacks.current.onReady?.();
        } else if (state === "failed") {
          // An unavailable file uses its own cover. Keep the last working
          // batch for Back; only a broken renderer needs a new canvas.
          if (!hasFrame || renderer.unavailable) teardown();
          else {
            canvas.style.visibility = "hidden";
            hasFrame = false;
            resume();
          }
          callbacks.current.onError?.(message ?? "Particle field unavailable");
        }
      },
    );
    sessionRef.current = session;
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", pointer, { passive: true });
    document.documentElement?.addEventListener("pointerleave", leave);
    window.addEventListener("pointercancel", leave);
    window.addEventListener("blur", blur);
    const teardown = () => {
      if (disposed) return;
      layout.disconnect();
      disposed = true; session.dispose(); sessionRef.current = null;
      cancelAnimationFrame(raf); morphTrigger?.kill();
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", pointer);
      document.documentElement?.removeEventListener("pointerleave", leave);
      window.removeEventListener("pointercancel", leave);
      window.removeEventListener("blur", blur);
      motion?.removeEventListener("change", motionChanged);
      renderer.dispose();
      canvas.remove();
    };
    return () => teardown();
  }, [bootEpoch, engine]);

  useEffect(() => {
    if (!exhibitId) {
      sessionRef.current?.pause();
      return warmNeighbours([nextId, prevId], (id, signal, priority) =>
        loadParticleCache(particleCacheUrlFor(id), signal, priority));
    }
    // A direct visit to a photo or film only warms adjacent data. Once a
    // model has been opened, keep its renderer across all work transitions.
    if (!engine) {
      let current = true;
      void loadParticleEngine().then(
        module => { if (current) setEngine(module); },
        error => { if (current) callbacks.current.onError?.(String(error)); },
      );
      return () => { current = false; };
    }
    if (sessionRef.current) sessionRef.current.request(exhibitId, [nextId, prevId]);
    else setBootEpoch(epoch => epoch + 1);
  }, [exhibitId, nextId, prevId, bootEpoch, engine]);

  return <div ref={hostRef} aria-hidden="true" style={{
    position: "fixed", inset: 0, zIndex: -1, width: "100%", height: "100%",
    display: exhibitId ? "block" : "none", pointerEvents: "none",
  }} />;
}
