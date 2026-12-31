import { useEffect, useRef } from "react";
import { workCover } from "../content/workCover";
import { catalogue } from "./studioCatalogue";
import { count, coverPoints } from "./cloudSource";
import { paintCover, resizeCloudImage } from "./cloudProjection";
import { flightMs, fly, holdMs, makeWake, shuffledCycle, turn } from "./pointChoreography";

const ids = catalogue.map(work => work.id);
type Cover = Awaited<ReturnType<typeof coverPoints>>;

function animate(canvas: HTMLCanvasElement, context: CanvasRenderingContext2D) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const controller = new AbortController();
  const { signal } = controller;
  const wake = makeWake(count * 2);
  const points = new Float32Array(count * 4);
  let queue = shuffledCycle(ids), lastId = "";
  let current: Cover | undefined, next: Cover | undefined, loading = false;
  let frame = 0, last = 0, elapsed = 0, ratio = 1, ink = 0, visible = false;
  let image: ImageData, pixels: Uint32Array;
  function request() {
    if (visible && !document.hidden && !frame && image && current) frame = requestAnimationFrame(draw);
  }
  async function prepare() {
    loading = true;
    for (let tries = 0; tries < ids.length; tries++) {
      if (!queue.length) queue = shuffledCycle(ids, lastId);
      const id = queue.shift()!;
      try {
        const work = await coverPoints(workCover(id), signal);
        if (signal.aborted) return;
        lastId = id;
        if (current) next = work;
        else current = work;
        break;
      } catch {
        if (signal.aborted) return;
      }
    }
    loading = false;
    request();
  }
  function measure() {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    ratio = Math.min(devicePixelRatio, 2, 860 / Math.max(width,height));
    const resized = resizeCloudImage(context, image, width * ratio, height * ratio);
    if (resized === image) return;
    image = resized;
    pixels = new Uint32Array(image.data.buffer);
    request();
  }
  function colors() {
    const value = parseInt(getComputedStyle(canvas).getPropertyValue("--ink").trim().slice(1), 16);
    ink = (value >> 16) | (value & 0xff00) | ((value & 255) << 16);
    request();
  }
  function draw(now: number) {
    frame = 0;
    if (!current || !visible || document.hidden) { last = 0; return; }
    if (!reduced && last && now - last < 32) { request(); return; }
    const dt = last ? Math.min(80, now - last) : 0;
    last = now;
    elapsed += dt;
    if (!next && !loading && elapsed > holdMs - 750 && elapsed < holdMs) void prepare();
    if (!next) elapsed = Math.min(elapsed, holdMs);
    if (next && elapsed >= holdMs + flightMs) {
      current = next;
      next = undefined;
      elapsed = 0;
    }
    const t = Math.max(0, (elapsed - holdMs) / flightMs);
    const blend = t * t * (3 - 2*t);
    const angle = turn * (Math.min(1, elapsed / holdMs) - .5 - blend);
    if (next && t) fly(points, current.points, next.points, t);
    const aspect = current.aspect + ((next?.aspect ?? current.aspect) - current.aspect) * blend;
    paintCover(image, next && t ? points : current.points, angle, aspect, ink, pixels, wake.step(dt / 1000));
    context.putImageData(image, 0, 0);
    if (!reduced) request();
  }
  const resume = () => { last = 0; request(); };
  const viewport = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; resume(); });
  const size = new ResizeObserver(measure), theme = new MutationObserver(colors);
  measure();
  colors();
  size.observe(canvas);
  viewport.observe(canvas);
  theme.observe(canvas.closest(".mobile-studio")!, { attributes: true, attributeFilter: ["data-theme"] });
  document.addEventListener("visibilitychange", resume, { signal });
  if (!reduced) {
    const touch = (e: PointerEvent) => {
      if (!e.isPrimary || (!e.buttons && e.type !== "pointerdown")) return;
      if (e.type === "pointerdown") canvas.setPointerCapture(e.pointerId);
      const rect = canvas.getBoundingClientRect();
      wake.push((e.clientX - rect.left) * ratio, (e.clientY - rect.top) * ratio, Math.min(74, rect.width * .2) * ratio);
    };
    canvas.addEventListener("pointerdown", touch, { signal });
    canvas.addEventListener("pointermove", touch, { signal });
    canvas.addEventListener("lostpointercapture", wake.release, { signal });
    canvas.addEventListener("pointercancel", wake.release, { signal });
    canvas.addEventListener("pointerup", wake.release, { signal });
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

export function MobileCloudArt({ paused }: { paused: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (paused) return;
    const canvas = ref.current!;
    const context = canvas.getContext("2d");
    if (context) return animate(canvas, context);
  }, [paused]);
  // Keep the last pixels behind the frame during resize, release every other resource.
  return <canvas className="pocket-cloud" ref={ref} aria-hidden="true" />;
}
