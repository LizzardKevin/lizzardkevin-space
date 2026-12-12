import { useEffect, useRef } from "react";
import { publicAssetUrl } from "../platform/publicAssets";
import { createProjection } from "./cloudProjection";
import "./pocket-cloud.css";

// Pitch and yaw are chosen for the long axis of each original model.
const views: Record<string, [number, number]> = {
  arch_treehabitat: [0.6, 0.19],
  arch_uabb_exhibit: [3.44, 0.58],
  arch_3d_printing_architecture: [-0.5, 0.53],
  arch_lunar_station: [0.42, 0.6],
  arch_sovereignty_of_voices: [-0.63, 0.58],
  arch_antarctic_station: [1.26, 0.46],
  arch_mongolia_new_city: [-0.52, 0.48],
  arch_the_home_alive: [0.53, 0.48],
  arch_sky_village: [0.44, 0.61],
  arch_storyline_studio: [1.85, 0.21],
  arch_three_circles_in: [-0.36, 0.57],
  game_detective_study: [0.2, 0.42],
  game_shenzhen_waters: [-0.54, 0.34],
  scene: [0.63, 0.54],
  dumbo: [0.32, 0.18],
};

async function photographicPoints(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(url);
  const bitmap = await createImageBitmap(await response.blob());
  const surface = document.createElement("canvas");
  const w = (surface.width = Math.min(240, Math.round(Math.sqrt((28200 * bitmap.width) / bitmap.height)))),
    h = (surface.height = Math.round((w * bitmap.height) / bitmap.width));
  const ctx = surface.getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const rgba = ctx.getImageData(0, 0, w, h).data;
  const tones = new Uint8Array(w * h);
  const distribution = new Uint32Array(256);
  for (let i = 0; i < tones.length; i++) {
    const j = i * 4;
    const value = Math.round(rgba[j] * 0.21 + rgba[j + 1] * 0.72 + rgba[j + 2] * 0.07);
    tones[i] = value;
    distribution[value]++;
  }
  let lo = 0,
    hi = 255,
    n = 0;
  while (lo < 254 && n + distribution[lo] < tones.length * 0.04) n += distribution[lo++];
  n = 0;
  while (hi > lo + 1 && n + distribution[hi] < tones.length * 0.02) n += distribution[hi--];
  const exposure = new Float32Array(256);
  let sum = 0;
  for (let i = 0; i < 256; i++) {
    const contrast = Math.max(0, Math.min(1, (i - lo) / (hi - lo)));
    // Lift detailed shadows without losing the white stage lights or the
    // typeset whites of the black photographic cover.
    const rank = (sum + distribution[i] * 0.5) / tones.length;
    exposure[i] = contrast * 0.51 + rank * 0.49;
    sum += distribution[i];
  }
  const points = new Int16Array(w * h * 4);
  let seed = 16327;
  const jitter = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return 0.5 + (seed / 4294967296 - 0.5) * 0.51;
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const light = exposure[tones[i / 4]];
      points[i] = ((x + jitter()) / w - 0.5) * 65534;
      points[i + 1] = ((h * 0.5 - y - jitter()) / w) * 65534;
      points[i + 2] = (light - 0.5) * 5900;
      points[i + 3] = light * light * (3 - 2 * light) * 32767;
    }
  return points;
}

async function loadPoints(id: string, photo: string | undefined, signal: AbortSignal) {
  if (photo) return photographicPoints(photo, signal);
  const response = await fetch(publicAssetUrl(`/clouds/${id}.bin`), { signal });
  if (!response.ok) throw new Error(id);
  return new Int16Array(await response.arrayBuffer());
}

export function PocketCloud({
  id,
  photo,
  interactive = false,
}: {
  id: string;
  photo?: string;
  interactive?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const controller = new AbortController();
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const host = canvas.closest(".mobile-terminal-site,.mobile-start-menu");
    const [azimuth, pitch] = views[id] ?? [0, 0];
    const relief = !!photo || id.startsWith("cultural");
    let frame = 0,
      visible = false,
      previous = 0,
      elapsed = 0,
      turn = 0,
      target = 0,
      drag: number | undefined;
    let velocity = 0,
      lastMove = 0,
      origin = 0,
      travelled = 0;
    let points: Int16Array | undefined;
    let image: ImageData, pixels: Uint32Array;
    let paint: ReturnType<typeof createProjection>;
    let ink = 0,
      accent = 0;
    const colors = () => {
      const style = getComputedStyle(canvas);
      const pack = (property: string) => {
        const color = parseInt(style.getPropertyValue(property).trim().slice(1), 16);
        return (color >> 16) | (color & 0xff00) | ((color & 255) << 16);
      };
      ink = pack("--cloud-ink");
      accent = pack("--cloud-accent");
      wake();
    };
    function measure() {
      if (!canvas || !context || !points) return;
      const rect = canvas.getBoundingClientRect();
      const ratio = Math.min(2, devicePixelRatio || 1, 1024 / Math.max(1, rect.width));
      const w = (canvas.width = Math.max(1, Math.round(rect.width * ratio)));
      const h = (canvas.height = Math.max(1, Math.round(rect.height * ratio)));
      image = context.createImageData(w, h);
      pixels = new Uint32Array(image.data.buffer);
      paint = createProjection(
        points,
        w,
        h,
        azimuth,
        pitch,
        photo ? "photograph" : relief ? "portrait" : "model",
      );
      wake();
    }
    function tick(now: number, initial = false) {
      frame = 0;
      if (!points || !image || !context || (!initial && (!visible || document.hidden))) return;
      const moving = drag !== undefined || Math.abs(turn - target) > 0.001 || Math.abs(velocity) > 0.01;
      if (!motion.matches && !moving && previous && now - previous < 38) {
        wake();
        return;
      }
      const dt = previous ? Math.min(0.06, (now - previous) / 1000) : 0;
      previous = now;
      elapsed += dt;
      if (drag === undefined && !motion.matches && Math.abs(velocity) > 0.01) {
        const damp = Math.exp(-dt * 6.8);
        target += (velocity * (1 - damp)) / 6.8;
        velocity *= damp;
      }
      turn = motion.matches
        ? target
        : turn + (target - turn) * (1 - Math.exp(-dt * (drag === undefined ? 14 : 29)));
      const time = motion.matches ? 0 : elapsed;
      const angle = azimuth + turn + Math.sin(time * 0.49) * (relief ? 0.078 : 0.175);
      paint(pixels, angle, time, motion.matches ? 1 : Math.min(1, elapsed * 1.55), ink, accent);
      context.putImageData(image, 0, 0);
      if (!motion.matches && !initial) wake();
    }
    function wake() {
      if (points && !frame && visible && !document.hidden && !canvas?.closest("[inert]"))
        frame = requestAnimationFrame(tick);
    }
    // The terminal opens with a zero-width clip. Start the one selected model
    // independently of that mask, then only animate while the canvas is visible.
    const observer = new IntersectionObserver((entries) => {
      visible = entries[entries.length - 1].isIntersecting;
      if (!visible) {
        cancelAnimationFrame(frame);
        frame = previous = 0;
        return;
      }
      wake();
    });
    const resize = new ResizeObserver(measure);
    const theme = new MutationObserver(colors);
    const pause = new MutationObserver(wake);
    const application = canvas.closest("#root");
    if (application) pause.observe(application, { attributes: true, attributeFilter: ["inert"] });
    const down = (e: PointerEvent) => {
      if (!e.isPrimary || e.button !== 0) return;
      lastMove = e.timeStamp;
      velocity = 0;
      travelled = 0;
      origin = drag = e.clientX;
      canvas.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (drag === undefined || !e.isPrimary) return;
      const dt = Math.max(7, e.timeStamp - lastMove);
      const step = (e.clientX - drag) * 0.009;
      travelled = Math.max(travelled, Math.abs(e.clientX - origin));
      velocity = velocity * 0.34 + Math.max(-4.7, Math.min(4.7, (1000 * step) / dt)) * 0.66;
      lastMove = e.timeStamp;
      target += step;
      drag = e.clientX;
      if (relief) target = Math.max(-0.36, Math.min(0.36, target));
      wake();
    };
    const up = (e: PointerEvent) => {
      if (drag === undefined || !e.isPrimary) return;
      drag = undefined;
      if (e.type !== "pointerup" || e.timeStamp - lastMove > 88 || motion.matches || relief) velocity = 0;
      if (relief) target = 0;
      else if (e.type === "pointerup" && travelled < 5) {
        target = Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
        velocity = 0;
      }
      wake();
    };
    canvas.hidden = false;
    colors();
    resize.observe(canvas);
    observer.observe(canvas);
    void loadPoints(id, photo, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        points = data;
        measure();
        if (!visible) {
          elapsed = 1;
          tick(performance.now(), true);
          previous = 0;
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) canvas.hidden = true;
      });
    if (host) theme.observe(host, { attributes: true, attributeFilter: ["class", "data-theme"] });
    if (interactive) {
      canvas.addEventListener("pointerdown", down);
      canvas.addEventListener("pointermove", move);
      canvas.addEventListener("pointerup", up);
      canvas.addEventListener("pointercancel", up);
      canvas.addEventListener("lostpointercapture", up);
    }
    document.addEventListener("visibilitychange", wake);
    motion.addEventListener("change", wake);
    return () => {
      controller.abort();
      resize.disconnect();
      observer.disconnect();
      theme.disconnect();
      pause.disconnect();
      document.removeEventListener("visibilitychange", wake);
      motion.removeEventListener("change", wake);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("lostpointercapture", up);
      cancelAnimationFrame(frame);
    };
  }, [id, photo, interactive]);
  return (
    <canvas
      className="pocket-cloud"
      data-cloud={id}
      data-rotate={interactive || undefined}
      aria-hidden="true"
      ref={ref}
    />
  );
}
