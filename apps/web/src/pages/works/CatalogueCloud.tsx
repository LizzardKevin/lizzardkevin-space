import { useEffect, useLayoutEffect, useRef } from "react";
import { workCover } from "../../content/workCover";
import { loadPoints, views } from "../../mobile/cloudSource";
import { createProjection, resizeCloudImage } from "../../mobile/cloudProjection";
import { makeWake } from "../../mobile/pointChoreography";
import { arrange, count, interpolate } from "./catalogueMotion";
import { createStudy, type Study } from "./catalogueStudies";

function startCloud(canvas: HTMLCanvasElement, context: CanvasRenderingContext2D) {
  const trail = makeWake(count * 2);
  let lastMove = -Infinity;
  const cache = new Map<string, Int16Array>();
  const points = new Float32Array(count * 4);
  const start = new Float32Array(points.length);
  let end: Float32Array = points;
  let id = "", frame = 0, last = 0, since = 0, flat = 0, fromFlat = 0, toFlat = 0;
  let image: ImageData, pixels: Uint32Array, paint: ReturnType<typeof createProjection>;
  let ink = 0, accent = 0, pointer = 0, turn = 0;
  let section: Study | undefined;
  let opening = 0, target = 1, elapsed = 0;
  const poseSection = () => section?.apply(points, opening * opening * (3 - 2 * opening), elapsed);
  let request: AbortController | undefined;
  const wake = () => {
    if (!frame && image && id && !document.hidden) frame = requestAnimationFrame(draw);
  };
  function draw(now: number) {
    frame = 0;
    const t = since ? Math.min(1, Math.max(0, (now - since) / 740)) : 1;
    const unfolding = section && Math.abs(target - opening) > .001;
    if (!unfolding && t === 1 && now - lastMove > 450 && now - last < 33 && Math.abs(pointer - turn) < .005) {
      wake();
      return;
    }
    const dt = Math.min(.05, (now - last) / 1000);
    last = now;
    if (since) {
      interpolate(points, start, end, t);
      flat = fromFlat + (toFlat - fromFlat) * t * t * (3 - 2*t);
      if (t === 1) since = 0;
    }
    if (!since && (unfolding || section?.continuous)) {
      elapsed += dt;
      opening += Math.sign(target - opening) * Math.min(Math.abs(target - opening), dt / 1.65);
      poseSection();
    }
    turn += (pointer - turn) * (1 - Math.exp(-dt * 6));
    const angle = (.128 * Math.sin(now * .00038) + turn) * (1 - .92 * flat);
    paint(pixels, angle, 1, ink, accent, flat, trail.step(Math.min(dt, 1 / 40)), since ? undefined : section?.rims);
    // Only a moving pointer disturbs the points. Let them close behind it.
    trail.release();
    context.putImageData(image, 0, 0);
    wake();
  }
  function aim(next: string, animate: boolean) {
    if (!image) return;
    const data = cache.get(next)!, aspect = image.width / image.height;
    section = next === "music_peekaboo_live" || next === "game_shenzhen_waters"
      ? undefined : createStudy(next, data, aspect);
    end = section?.model ?? arrange(data, views[next] ?? [0, 0], aspect);
    if (next !== id) { opening = elapsed = 0; target = 1; }
    start.set(points); // A new selection can interrupt an unfinished flight.
    fromFlat = flat;
    toFlat = views[next] ? 0 : 1;
    since = animate && id ? performance.now() : 0;
    if (!since) {
      points.set(end);
      poseSection();
      flat = toFlat;
    }
    canvas.dataset.cloud = id = next;
    wake();
  }
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    const budget = host ? 1260 / Math.max(w, h) : Math.sqrt((1920 * 1080) / (w * h));
    const scale = Math.min(devicePixelRatio, 2, budget);
    const resized = resizeCloudImage(context, image, w * scale, h * scale);
    if (resized === image) return;
    image = resized;
    pixels = new Uint32Array(image.data.buffer);
    const centreY = host ? (innerHeight / 2 - canvas.getBoundingClientRect().top) / h : .5;
    paint = createProjection(points, image.width, image.height, 0, 0, "morph", { catalogue: true, centreY });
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
  const move = (e: PointerEvent) => {
    if (!image || e.pointerType === "touch" || e.buttons) return;
    const rect = canvas.getBoundingClientRect();
    const ratio = image.width / rect.width;
    pointer = .38 * (e.clientX / innerWidth - .5);
    if (section) target = Math.max(0, Math.min(1, 1.55 - 1.65 * (e.clientY - rect.top) / rect.height));
    lastMove = performance.now();
    trail.push((e.clientX - rect.left) * ratio, (e.clientY - rect.top) * ratio,
      Math.min(74, rect.height * .13) * ratio);
  };
  const leave = () => { pointer = 0; target = 1; trail.release(); };
  const box = new ResizeObserver(resize);
  const theme = new MutationObserver(colors);
  const host = canvas.closest(".mobile-terminal-site");
  if (host) theme.observe(host, { attributes: true, attributeFilter: ["class"] });
  colors();
  resize();
  box.observe(canvas);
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
