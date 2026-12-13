import { useEffect, useRef } from "react";
import { workCover } from "../content/workCover";
import { generatedExhibitLabels } from "../generated/exhibitLabels.generated.ts";
import { arrange, count } from "../pages/works/catalogueMotion";
import { createProjection } from "./cloudProjection";
import { loadPoints, views } from "./cloudSource";
import { flightMs, fly, holdMs, makeWake, samples, shuffledCycle, silkPoses, strands, turn, weave } from "./pointChoreography";
import "./pocket-cloud.css";

const works = Object.keys(generatedExhibitLabels);
const poseIds = silkPoses.map((_, i) => String(i));
const smooth = (t: number) => t*t*(3-2*t);

function animate(canvas: HTMLCanvasElement, context: CanvasRenderingContext2D, profile: boolean) {
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const controller = new AbortController();
  const ids = profile ? poseIds : works;
  let queue = shuffledCycle(ids);
  const cache = new Map<string, Int16Array>();
  const length = profile ? strands*samples : count;
  const wake = makeWake(length * 2);
  const points = new Float32Array(4*length);
  let a = new Float32Array(points.length), b = new Float32Array(points.length);
  let current = "", next = "", frame = 0, last = 0, elapsed = 0, clock = 0;
  let image: ImageData, pixels: Uint32Array, paint: ReturnType<typeof createProjection>;
  let visible = false, ink = 0, accent = 0, aspect = 1, ratio = 1, loading = false;
  const parent = canvas.closest(".mobile-terminal-site,.mobile-start-menu")!;
  function request() {
    if (visible && !document.hidden && !frame && image && current) frame = requestAnimationFrame(draw);
  }
  function fit(id: string) {
    return arrange(cache.get(id)!, views[id] ?? [0,0], aspect);
  }
  async function prepare() {
    if (loading || next || (motion.matches && current)) return;
    loading = true;
    // Keep just one target ahead. A missing work must not stop the rest.
    for (let tries = 0; tries < ids.length; tries++) {
      if (!queue.length) queue = shuffledCycle(ids, current);
      const id = queue.shift()!;
      if (id === current) continue;
      if (!profile && !cache.has(id)) {
        try {
          const data = await loadPoints(id, views[id] ? undefined : workCover(id), controller.signal);
          if (controller.signal.aborted) return;
          cache.set(id, data);
        } catch {
          if (controller.signal.aborted) return;
          continue;
        }
      }
      if (!current) {
        current = id;
        if (!profile) a = fit(id);
        canvas.dataset.cloud = profile ? "silk" : id;
      } else {
        next = id;
        if (!profile) b = fit(id);
      }
      break;
    }
    loading = false;
    request();
  }
  function measure() {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    ratio = Math.min(devicePixelRatio, 2, 960 / Math.max(width,height));
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    aspect = canvas.width / canvas.height;
    image = context.createImageData(canvas.width, canvas.height);
    pixels = new Uint32Array(image.data.buffer);
    paint = createProjection(points, canvas.width, canvas.height, 0, 0, "morph");
    if (!profile && current) a = fit(current);
    if (!profile && next) b = fit(next);
    request();
  }
  function colors() {
    const style = getComputedStyle(canvas);
    const pack = (key: string) => {
      const value = parseInt(style.getPropertyValue(key).trim().slice(1), 16);
      return (value >> 16) | (value & 0xff00) | ((value & 255) << 16);
    };
    ink = pack("--cloud-ink");
    accent = pack("--cloud-accent");
    request();
  }
  function draw(now: number) {
    frame = 0;
    if (!visible || document.hidden) { last = 0; return; }
    if (last && now - last < 30 && !motion.matches) { request(); return; }
    const dt = last ? Math.min(80, now - last) : 0;
    last = now;
    if (!motion.matches) { elapsed += dt; clock += dt; }
    const dwell = profile ? 3200 : holdMs;
    const duration = profile ? 3000 : flightMs;
    if (!next && !loading && elapsed > 1100 && elapsed <= dwell) void prepare();
    if (!next) elapsed = Math.min(elapsed, dwell);
    if (next && elapsed >= dwell + duration) {
      current = next;
      next = "";
      [a, b] = [b, a];
      elapsed = 0;
      if (!profile) canvas.dataset.cloud = current;
    }
    const t = motion.matches ? 0 : Math.max(0, (elapsed - dwell) / duration);
    let angle: number, flat = 0;
    if (profile) {
      weave(points, Number(current), clock * .001, aspect);
      if (t > 0) {
        weave(b, Number(next), clock * .001, aspect);
        const blend = smooth(t);
        for (let i = 0; i < points.length; i++) points[i] += (b[i]-points[i])*blend;
      }
      angle = .24 * Math.sin(clock * .00043);
    } else {
      fly(points, a, b, t);
      const blend = smooth(t);
      angle = motion.matches ? 0 : turn * (Math.min(1, elapsed / dwell) - .5 - blend);
      flat = (views[current] ? 0 : 1-blend) + (views[next] ? 0 : blend);
    }
    paint(pixels, angle, 1, ink, accent, flat, wake.step(dt / 1000));
    context.putImageData(image, 0, 0);
    if (!motion.matches) request();
  }
  const touch = (e: PointerEvent) => {
    if (motion.matches || !e.isPrimary || (!e.buttons && e.type !== "pointerdown")) return;
    if (e.type === "pointerdown") canvas.setPointerCapture(e.pointerId);
    const rect = canvas.getBoundingClientRect();
    wake.push((e.clientX-rect.left)*ratio,(e.clientY-rect.top)*ratio,Math.min(74,rect.width*.2)*ratio);
  };
  const release = () => wake.release();
  const resume = () => { last = 0; request(); };
  const viewport = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; resume(); });
  const size = new ResizeObserver(measure), theme = new MutationObserver(colors);
  measure();
  colors();
  size.observe(canvas);
  viewport.observe(canvas);
  theme.observe(parent, { attributes: true, attributeFilter: ["class","data-theme"] });
  const { signal } = controller;
  document.addEventListener("visibilitychange", resume, { signal });
  motion.addEventListener("change", resume, { signal });
  if (!profile) {
    canvas.addEventListener("pointerdown", touch, { signal });
    canvas.addEventListener("pointermove", touch, { signal });
    canvas.addEventListener("lostpointercapture", release, { signal });
    canvas.addEventListener("pointercancel", release, { signal });
    canvas.addEventListener("pointerup", release, { signal });
  }
  void prepare();
  return () => {
    controller.abort();
    cancelAnimationFrame(frame);
    size.disconnect();
    viewport.disconnect();
    theme.disconnect();
  };
}

export function MobileCloudArt({ profile = false }: { profile?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (canvas && context) return animate(canvas, context, profile);
  }, [profile]);
  return <canvas className="pocket-cloud" data-art={profile ? "profile" : "entrance"} aria-hidden="true" ref={ref} />;
}
