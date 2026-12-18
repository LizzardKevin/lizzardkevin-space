import { publicAssetUrl } from "../../platform/publicAssets.ts";

export const concertId = "music_peekaboo_live";

export function concertCrop(w: number, h: number, sourceW: number, sourceH: number) {
  const width = Math.min(sourceW, sourceH * w / h);
  const height = Math.min(sourceH, sourceW * h / w);
  return { left: (sourceW - width) / 2, top: (sourceH - height) / 2, width, height };
}

// Project a stable field of samples from the current frame. Luminance gives
// the lights a little depth and keeps the audience in silhouette.
function liveField(w: number, h: number) {
  const field = document.createElement("canvas");
  field.width = w;
  field.height = h;
  const context = field.getContext("2d")!;
  const frame = context.createImageData(w, h);
  const pixels = new Uint32Array(frame.data.buffer);
  const sample = document.createElement("canvas");
  const pitch = Math.max(2.5, Math.sqrt(w * h / 206000));
  const cols = sample.width = Math.ceil(w / pitch);
  const rows = sample.height = Math.ceil(h / pitch);
  const reader = sample.getContext("2d", { willReadFrequently: true })!;
  const coords = new Float32Array(cols * rows * 2);
  for (let i = 0; i < cols * rows; i++) {
    let noise = Math.imul(i + 43, 0x9e3779b1);
    noise = Math.imul(noise ^ (noise >>> 16), 0x85ebca6b);
    noise ^= noise >>> 13;
    coords[2*i] = (i % cols + .5 + ((noise & 255) / 255 - .5) * .72) * w / cols;
    coords[2*i+1] = (Math.floor(i / cols) + .5 + ((noise >>> 16 & 255) / 255 - .5) * .72) * h / rows;
  }
  const tone = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) tone[i] = (i - 8) * (1.41 - i * .0013);

  function draw(video: HTMLVideoElement, pan: number, px: number, py: number, force: number) {
    const crop = concertCrop(w, h, video.videoWidth, video.videoHeight);
    reader.drawImage(video, crop.left, crop.top, crop.width, crop.height, 0, 0, cols, rows);
    const rgb = reader.getImageData(0, 0, cols, rows).data;
    pixels.fill(0xff110e0d);
    const reach = Math.min(w, h) * .12;
    const drift = Math.sin(video.currentTime * Math.PI / 5) * .004 + pan * .044;
    for (let i = 0; i < cols * rows; i++) {
      const j = 4*i;
      const r = tone[rgb[j]], g = tone[rgb[j+1]], b = tone[rgb[j+2]];
      const peak = Math.max(r,g,b);
      if (peak < 12) continue;
      const depth = (r + g*2 + b) / 1020;
      let x = coords[2*i] + (depth - .28) * drift * w;
      let y = coords[2*i+1] - (depth - .28) * h * .009;
      if (force > .01) {
        const dx = x - w*px, dy = y - h*py;
        const falloff = 1 - (dx*dx + dy*dy) / (reach * reach);
        if (falloff > 0) {
          const push = force * falloff * falloff;
          x += (dx - .3*dy)*push;
          y += (dy + .3*dx)*push;
        }
      }
      const ix = x | 0, iy = y | 0;
      if (ix < 1 || iy < 1 || ix >= w-1 || iy >= h-1) continue;
      const centre = ix + iy*w;
      const size = 1.01 + depth * .78;
      const fx = x-ix-.5, fy = y-iy-.5;
      for (let dy = -1; dy <= 1; dy++) {
        const row = size - (dy-fy)*(dy-fy)*.64;
        for (let dx = -1; dx <= 1; dx++) {
          const weight = Math.min(1, row - (dx-fx)*(dx-fx)*.64);
          if (weight <= .09) continue;
          const at = centre+dy*w+dx;
          const previous = pixels[at];
          if ((previous & 255) + (previous >>> 8 & 255) + (previous >>> 16 & 255) < (r+g+b)*weight) {
            pixels[at] = (r*weight) | ((g*weight)<<8) | ((b*weight)<<16) | 0xff000000;
          }
        }
      }
    }
    context.putImageData(frame, 0, 0);
  }
  return { field, draw };
}

export function createLiveCloud() {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.loop = true;
  let started = false, failed = false;
  let buffer: ReturnType<typeof liveField> | undefined;
  let stamp = -1;
  function sync() {
    if (!started || failed) return;
    if (document.hidden) video.pause();
    else void video.play().catch(error => {
      if (error.name !== "AbortError") failed = true;
    });
  }
  // Scrolling past the cover should not download or decode any footage.
  const timer = window.setTimeout(() => {
    video.src = publicAssetUrl("/exhibits/music_peekaboo_live/video/cloud-loop.mp4");
    started = true;
    sync();
  }, 320);
  document.addEventListener("visibilitychange", sync);
  return {
    sample(w: number, h: number, pan: number, x: number, y: number, force: number) {
      if (failed || video.error) return;
      if (video.readyState < 2 || !video.videoWidth) return buffer ? null : undefined;
      if (buffer?.field.width !== w || buffer.field.height !== h) {
        buffer = liveField(w, h);
        stamp = -1;
      }
      const current = Math.floor(video.currentTime * 24);
      if (stamp === current) return null;
      buffer.draw(video, pan, x, y, force);
      stamp = current;
      return buffer.field;
    },
    dispose() {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", sync);
      started = false;
      video.pause();
      video.removeAttribute("src");
      video.load();
      buffer = undefined;
    },
  };
}
