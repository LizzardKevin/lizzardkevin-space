import { useEffect, useLayoutEffect, useRef } from "react";
import { workCover } from "../../content/workCover";
import { loadPoints, views } from "../../mobile/cloudSource";
import { createProjection } from "../../mobile/cloudProjection";
import { arrange, count, interpolate } from "./catalogueMotion";

function startCloud(canvas: HTMLCanvasElement, context: CanvasRenderingContext2D) {
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const cache = new Map<string, Int16Array>();
  const points = new Float32Array(count * 4);
  const start = new Float32Array(points.length);
  let end = points, id = "", frame = 0, last = 0, since = 0, flat = 0, fromFlat = 0, toFlat = 0;
  let image: ImageData, pixels: Uint32Array, paint: ReturnType<typeof createProjection>;
  let ink = 0, accent = 0, pointer = 0, turn = 0;
  let request: AbortController | undefined;
  const wake = () => {
    if (!frame && image && id && !document.hidden) frame = requestAnimationFrame(draw);
  };
  function draw(now: number) {
    frame = 0;
    const t = motion.matches ? 1 : Math.min(1, Math.max(0, (now - since) / 740));
    if (t === 1 && !motion.matches && now - last < 33 && Math.abs(pointer - turn) < .005) {
      wake();
      return;
    }
    last = now;
    if (since) {
      interpolate(points, start, end, t);
      flat = fromFlat + (toFlat - fromFlat) * t * t * (3 - 2*t);
      if (t === 1) since = 0;
    }
    turn += (pointer - turn) * .1;
    const angle = motion.matches ? 0 : (.128 * Math.sin(now * .00038) + turn) * (1 - .92 * flat);
    paint(pixels, angle, 1, ink, accent, flat);
    context.putImageData(image, 0, 0);
    if (!motion.matches) wake();
  }
  function aim(next: string, animate: boolean) {
    if (!image) return;
    end = arrange(cache.get(next)!, views[next] ?? [0, 0], image.width / image.height);
    start.set(points); // A new selection can interrupt an unfinished flight.
    fromFlat = flat;
    toFlat = views[next] ? 0 : 1;
    since = animate && id && !motion.matches ? performance.now() : 0;
    if (!since) {
      points.set(end);
      flat = toFlat;
    }
    canvas.dataset.cloud = id = next;
    wake();
  }
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    const scale = Math.min(devicePixelRatio, 2, 1260 / Math.max(w, h));
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    image = context.createImageData(canvas.width, canvas.height);
    pixels = new Uint32Array(image.data.buffer);
    paint = createProjection(points, image.width, image.height, 0, 0, "morph");
    if (id) aim(id, false);
  }
  const colors = () => {
    const style = getComputedStyle(canvas);
    const pack = (key: string) => {
      const rgb = parseInt(style.getPropertyValue(key).trim().slice(1), 16);
      return (rgb >> 16) | (rgb & 0xff00) | ((rgb & 255) << 16);
    };
    ink = pack("--cloud-ink");
    accent = pack("--cloud-accent");
    wake();
  };
  const move = (e: PointerEvent) => { pointer = .38 * (e.offsetX / canvas.clientWidth - .5); };
  const leave = () => { pointer = 0; };
  const box = new ResizeObserver(resize);
  const theme = new MutationObserver(colors);
  const host = canvas.closest(".mobile-terminal-site");
  if (host) theme.observe(host, { attributes: true, attributeFilter: ["class"] });
  colors();
  resize();
  box.observe(canvas);
  motion.addEventListener("change", wake);
  document.addEventListener("visibilitychange", wake);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerleave", leave);
  return {
    async select(next: string) {
      request?.abort();
      const { signal } = request = new AbortController();
      if (id === next) return;
      if (!cache.has(next)) {
        try {
          const data = await loadPoints(next, views[next] ? undefined : workCover(next), signal);
          if (signal.aborted) return;
          cache.set(next, data);
        } catch {
          if (!signal.aborted) canvas.dataset.failed = next;
          return;
        }
      }
      delete canvas.dataset.failed;
      if (!image) id = next;
      else aim(next, true);
    },
    close() {
      request?.abort();
      cancelAnimationFrame(frame);
      box.disconnect();
      theme.disconnect();
      motion.removeEventListener("change", wake);
      document.removeEventListener("visibilitychange", wake);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerleave", leave);
    },
  };
}

export function CatalogueCloud({ id }: { id: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const cloud = useRef<ReturnType<typeof startCloud> | null>(null);
  useLayoutEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    const instance = cloud.current = startCloud(canvas.current!, context);
    return () => instance.close();
  }, []);
  useEffect(() => { void cloud.current?.select(id); }, [id]);
  return <canvas ref={canvas} aria-hidden="true" />;
}
