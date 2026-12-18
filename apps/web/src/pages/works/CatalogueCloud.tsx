import { useEffect, useLayoutEffect, useRef } from "react";
import { workCover } from "../../content/workCover";
import { loadPoints, views } from "../../mobile/cloudSource";
import { createProjection, resizeCloudImage } from "../../mobile/cloudProjection";
import { makeWake } from "../../mobile/pointChoreography";
import { arrange, count, interpolate } from "./catalogueMotion";
import { createStudy, type Study } from "./catalogueStudies";
import { createMoyuMotion } from "./moyuMotion";
import { concertId, createLiveCloud } from "./liveCloud";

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
  let sea: ReturnType<typeof createMoyuMotion> | undefined;
  let film: ReturnType<typeof createLiveCloud> | undefined;
  let still: { field: HTMLCanvasElement; left: number; top: number } | undefined;
  let liveMix = 0;
  let opening = 0, target = 1, elapsed = 0;
  const poseSection = () => section?.apply(points, opening * opening * (3 - 2 * opening), elapsed);
  let request: AbortController | undefined;
  const wake = () => {
    if (!frame && image && id && !document.hidden) frame = requestAnimationFrame(draw);
  };
  function draw(now: number) {
    frame = 0;
    const t = since ? Math.min(1, Math.max(0, (now - since) / 740)) : 1;
    const unfolding = section && !section.fixed && Math.abs(target - opening) > .001;
    if (liveMix < 1 && !unfolding && t === 1 && now - lastMove > 450 && now - last < 33 && Math.abs(pointer - turn) < .005) {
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
    if (!since && sea) {
      elapsed += dt;
      sea.apply(points, elapsed);
    } else if (!since && (unfolding || section?.continuous)) {
      elapsed += dt;
      opening += Math.sign(target - opening) * Math.min(Math.abs(target - opening), dt / 1.65);
      poseSection();
    }
    turn += (pointer - turn) * (1 - Math.exp(-dt * 6));
    const sway = id === "arch_treehabitat" ? .046 : .128;
    const angle = (sway * Math.sin(now * .00038) + turn) * (1 - .92 * flat);
    const live = film?.sample(image.width, image.height, turn, now);
    // A null result reuses the last decoded frame. An absent result allows
    // the normal cover transition when leaving the work or on playback error.
    if (live === null && liveMix === 1) { wake(); return; }
    if (live) still = live;
    if (still) {
      liveMix = live !== undefined ? Math.min(1, liveMix + dt * 2.6) : Math.max(0, liveMix - dt * 3);
      if (!liveMix) still = undefined;
      canvas.toggleAttribute("data-live", liveMix > .24);
    }
    if (liveMix < 1) {
      paint(pixels, angle, 1, ink, accent, flat, trail.step(Math.min(dt, 1 / 40)), since ? undefined : sea?.rims ?? section?.rims);
      context.putImageData(image, 0, 0);
    }
    if (still) {
      context.globalAlpha = liveMix;
      if (liveMix === 1) context.clearRect(0, 0, image.width, image.height);
      context.drawImage(still.field, still.left, still.top);
      context.globalAlpha = 1;
    }
    // Only a moving pointer disturbs the points. Let them close behind it.
    trail.release();
    wake();
  }
  function aim(next: string, animate: boolean) {
    if (!image) return;
    const data = cache.get(next)!, aspect = image.width / image.height;
    sea = next === "game_shenzhen_waters" ? createMoyuMotion(data, aspect) : undefined;
    if (next !== id || (next === concertId && !film)) {
      film?.dispose();
      film = next === concertId ? createLiveCloud() : undefined;
      opening = elapsed = 0;
      target = 1;
    }
    section = next === concertId || sea ? undefined : createStudy(next, data, aspect);
    end = sea?.model ?? section?.model ?? arrange(data, [0, 0], aspect);
    start.set(points); // A new selection can interrupt an unfinished flight.
    fromFlat = flat;
    toFlat = views[next] ? 0 : 1;
    since = animate && id ? performance.now() : 0;
    if (!since) {
      points.set(end);
      sea?.apply(points, elapsed);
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
    if (!image || e.pointerType === "touch" || (e.buttons && !film)) return;
    const rect = canvas.getBoundingClientRect();
    const ratio = image.width / rect.width;
    pointer = .38 * (e.clientX / innerWidth - .5);
    const mouseX = (e.clientX - rect.left) / rect.width;
    const mouseY = (e.clientY - rect.top) / rect.height;
    if (section) target = Math.max(0, Math.min(1, 1.55 - 1.65 * mouseY));
    lastMove = performance.now();
    film?.stroke(mouseX, mouseY, lastMove);
    trail.push((e.clientX - rect.left) * ratio, (e.clientY - rect.top) * ratio,
      Math.min(74, rect.height * .13) * ratio);
  };
  const leave = () => { film?.lift(); pointer = 0; target = 1; trail.release(); };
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
      film?.dispose();
      canvas.removeAttribute("data-live");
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
