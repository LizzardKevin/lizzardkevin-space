import { useEffect, useRef } from "react";
import { publicAssetUrl } from "../platform/publicAssets";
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
  scene: [0.63, 0.54],
  dumbo: [0.32, 0.18],
};

async function photographicPoints(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(url);
  const bitmap = await createImageBitmap(await response.blob());
  const surface = document.createElement("canvas");
  const w = (surface.width = 196),
    h = (surface.height = Math.round((w * bitmap.height) / bitmap.width));
  const ctx = surface.getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const rgba = ctx.getImageData(0, 0, w, h).data;
  const points = new Int16Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const light = (rgba[i] * 0.21 + rgba[i + 1] * 0.72 + rgba[i + 2] * 0.07) / 255;
      points[i] = (x / w - 0.5) * 65534;
      points[i + 1] = (((0.5 - y / h) * h) / w) * 65534;
      points[i + 2] = (light - 0.5) * 5900;
      points[i + 3] = Math.pow(light, 0.74) * 32767;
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
    let points: Int16Array | undefined;
    let image: ImageData, pixels: Uint32Array;
    let surface: Float32Array,
      columns = 0;
    let projection: Float32Array;
    let ink = 0,
      accent = 0,
      fit = 1,
      centerY = 0,
      centerX = 0;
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
      columns = Math.ceil(w / 5);
      surface = new Float32Array(columns * Math.ceil(h / 5));
      projection = new Float32Array(points.length);
      let left = Infinity,
        right = -Infinity,
        top = Infinity,
        bottom = -Infinity;
      for (const delta of [-0.19, 0, 0.19]) {
        const a = azimuth + delta,
          c = Math.cos(a),
          s = Math.sin(a),
          u = Math.cos(pitch),
          v = Math.sin(pitch);
        for (let i = 0; i < points.length; i += 4) {
          const x = points[i],
            y = points[i + 1],
            z = points[i + 2],
            depth = z * c - x * s;
          const px = x * c + z * s,
            py = depth * v - y * u;
          left = Math.min(left, px);
          right = Math.max(right, px);
          top = Math.min(top, py);
          bottom = Math.max(bottom, py);
        }
      }
      fit = 0.935 * Math.min(w / (right - left), h / (bottom - top));
      centerX = (right + left) / 2;
      centerY = (bottom + top) / 2;
      wake();
    }
    function tick(now: number, initial = false) {
      frame = 0;
      if (!points || !image || !context || (!initial && (!visible || document.hidden))) return;
      const moving = drag !== undefined || Math.abs(turn - target) > 0.001;
      if (!motion.matches && !moving && previous && now - previous < 38) {
        wake();
        return;
      }
      const dt = previous ? Math.min(0.06, (now - previous) / 1000) : 0;
      previous = now;
      elapsed += dt;
      turn = motion.matches ? target : turn + (target - turn) * (1 - Math.exp(-dt * 14));
      const time = motion.matches ? 0 : elapsed;
      const angle = azimuth + turn + Math.sin(time * 0.49) * (relief ? 0.078 : 0.175);
      const c = Math.cos(angle),
        s = Math.sin(angle),
        u = Math.cos(pitch),
        v = Math.sin(pitch);
      const w = image.width,
        h = image.height;
      const r = motion.matches ? 1 : Math.min(1, elapsed * 1.55);
      const scan = Math.sin(1.14 * time - 0.7) * 0.8;
      const density = Math.min(2.8, Math.max(1.65, w / 288));
      surface.fill(-2);
      pixels.fill(0);
      for (let i = 0; i < points.length; i += 4) {
        const x = points[i],
          y = points[i + 1],
          z = points[i + 2];
        const depth = z * c - x * s,
          near = (depth * u + y * v) / 32767;
        const drift = Math.max(0, 1 - r * 1.36 + (y + 32767) * 0.000005);
        const px = w * 0.5 + (x * c + z * s - centerX) * fit + drift * drift * (((i * 79) % 181) - 90);
        const py = h * 0.5 + (depth * v - y * u - centerY) * fit + drift * drift * h * 0.42;
        const ix = px | 0,
          iy = py | 0;
        projection[i] = px;
        projection[i + 1] = py;
        projection[i + 2] = near;
        projection[i + 3] = 1 - drift;
        if (ix < 0 || iy < 0 || ix >= w - 2 || iy >= h - 2) continue;
        const cell = Math.floor(iy / 5) * columns + Math.floor(ix / 5);
        if (near > surface[cell]) surface[cell] = near;
      }
      // Keep the near side of the model legible through dense interior samples.
      for (let i = 0; i < points.length; i += 4) {
        const px = projection[i],
          py = projection[i + 1],
          near = projection[i + 2],
          ix = px | 0,
          iy = py | 0;
        if (ix < 0 || iy < 0 || ix >= w - 2 || iy >= h - 2) continue;
        const separation = surface[Math.floor(iy / 5) * columns + Math.floor(ix / 5)] - near;
        const light = relief ? 1 : Math.max(0.15, 1 - separation * 1.6);
        const line = Math.abs(py / h - 0.5 - scan * 0.46) < 0.032;
        const alpha =
          (points[i + 3] / 32767) * projection[i + 3] * density * light * (photo ? 1.32 : 0.96 + 0.43 * near);
        if (alpha < 0.035) continue;
        const rgb = line || (!photo && i % 31 === 0) ? accent : ink;
        const idx = iy * w + ix;
        const fx = px - ix,
          fy = py - iy;
        const a = Math.min(255, alpha * (line ? 410 : 290));
        // Bilinear point footprint avoids the shimmer of rounded pixel positions.
        const m00 = a * (1 - fx * 0.66) * (1 - fy * 0.66),
          m01 = a * (0.34 + fx * 0.66) * (1 - fy * 0.66);
        const m10 = a * (1 - fx * 0.66) * (0.34 + fy * 0.66),
          m11 = a * (0.34 + fx * 0.66) * (0.34 + fy * 0.66);
        if (m00 > pixels[idx] >>> 24) pixels[idx] = rgb | (m00 << 24);
        if (m01 > pixels[idx + 1] >>> 24) pixels[idx + 1] = rgb | (m01 << 24);
        if (m10 > pixels[idx + w] >>> 24) pixels[idx + w] = rgb | (m10 << 24);
        if (m11 > pixels[idx + w + 1] >>> 24) pixels[idx + w + 1] = rgb | (m11 << 24);
      }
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
      if (!e.isPrimary) return;
      drag = e.clientX;
      canvas.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (drag === undefined || !e.isPrimary) return;
      target += (e.clientX - drag) * 0.009;
      drag = e.clientX;
      if (relief) target = Math.max(-0.36, Math.min(0.36, target));
      wake();
    };
    const up = () => {
      drag = undefined;
      if (relief) target = 0;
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
