import { publicAssetUrl } from "../../platform/publicAssets.ts";

export const concertId = "music_peekaboo_live";

export function concertCrop(w: number, h: number, sourceW: number, sourceH: number) {
  const width = Math.min(sourceW, sourceH * w / h);
  const height = Math.min(sourceH, sourceW * h / w);
  return { left: (sourceW - width) / 2, top: (sourceH - height) / 2, width, height };
}

// Keep the stage clear of the wheel and both navigation bars. Only the
// region with visible particles needs a video readback and a pixel buffer.
export function concertStage(width: number, height: number) {
  const portrait = height > width;
  const w = Math.max(1, Math.round(portrait ? width * .98 : Math.min(width * .80, height * 1.61)));
  const h = Math.max(1, Math.round(portrait ? Math.min(height * .68, width * 1.26) : height * .85));
  const left = Math.round(width * (portrait ? .5 : .572) - w / 2);
  const top = Math.round(height * (portrait ? .375 : .5) - h / 2);
  const pitch = Math.max(3.6, Math.sqrt(w * h / 79000));
  return { w, h, left, top, cols: Math.max(1, Math.floor(w / pitch)), rows: Math.max(1, Math.floor(h / pitch)) };
}

export function concertFade(x: number, y: number) {
  // A rounded envelope has no visible corners even on a bright strobe.
  const edge = x ** 4 + y ** 4;
  const t = Math.max(0, Math.min(1, (1 - edge) / .80));
  return t * t * (3 - 2*t);
}

export function concertWake(w: number, h: number) {
  // The field stays attached to sample sites as the underlying film changes.
  const cell = Math.max(5, Math.min(w, h) / 120);
  const width = Math.ceil(w / cell)+1, height = Math.ceil(h / cell)+1;
  const x = new Float32Array(width * height), y = new Float32Array(x.length);
  const pressure = new Float32Array(x.length);
  let last = -Infinity, px = 0, py = 0, previous = 0;
  return {
    x, y, width, cell,
    lift() { last = -Infinity; },
    stroke(u: number, v: number, now: number) {
      const tx = u*w/cell, ty = v*h/cell;
      if (now - last > 130) { px = tx; py = ty; }
      const dx = tx-px, dy = ty-py, length = dx*dx + dy*dy;
      const radius = Math.min(8, Math.min(w,h) * .08 / cell);
      const endY = Math.min(height, Math.ceil(Math.max(ty,py)+radius));
      const endX = Math.min(width, Math.ceil(Math.max(tx,px)+radius));
      for (let j = Math.max(0, Math.floor(Math.min(ty,py)-radius)); j < endY; j++) {
        for (let i = Math.max(0, Math.floor(Math.min(tx,px)-radius)); i < endX; i++) {
          const a = i-px, b = j-py;
          const t = length ? Math.min(1, Math.max(0, (a*dx+b*dy)/length)) : 0;
          const rx = a-dx*t, ry = b-dy*t;
          const f = 1 - (rx*rx + ry*ry) / (radius*radius);
          if (f <= 0) continue;
          const k = j*width+i, push = cell*1.65*f*f;
          // Keep the nearest segment as the tip moves on. Otherwise each
          // pointer event stamps another circular edge over the wake.
          if (pressure[k] > f) continue;
          pressure[k] = f;
          x[k] = (rx-.27*ry)*push;
          y[k] = (ry+.27*rx)*push;
        }
      }
      px = tx; py = ty; last = now;
      if (!previous) previous = now;
    },
    step(now: number) {
      const fade = Math.exp(-Math.max(0, now - previous) / 370);
      previous = now;
      for (let i = 0; i < x.length; i++) { x[i] *= fade; y[i] *= fade; pressure[i] *= fade; }
    },
  };
}

function interpolate(field: Float32Array, i: number, width: number, u: number, v: number) {
  const a = field[i] + u*(field[i+1]-field[i]);
  const b = field[i+width] + u*(field[i+width+1]-field[i+width]);
  return a + v*(b-a);
}

// Luminance gives the lights depth and keeps the audience in silhouette.
function liveField(width: number, height: number) {
  const { w, h, left, top, cols, rows } = concertStage(width, height);
  const wake = concertWake(w,h);
  const field = document.createElement("canvas");
  field.width = w;
  field.height = h;
  const context = field.getContext("2d")!;
  const frame = context.createImageData(w, h);
  const pixels = new Uint32Array(frame.data.buffer);
  const sample = document.createElement("canvas");
  sample.width = cols;
  sample.height = rows;
  const reader = sample.getContext("2d", { willReadFrequently: true })!;
  const coords = new Float32Array(cols * rows * 2);
  const coverage = new Float32Array(cols * rows);
  for (let i = 0; i < cols * rows; i++) {
    let noise = Math.imul(i + 43, 0x9e3779b1);
    noise = Math.imul(noise ^ (noise >>> 16), 0x85ebca6b);
    noise ^= noise >>> 13;
    coords[2*i] = (i % cols + .5 + ((noise & 255) / 255 - .5) * .72) * w / cols;
    coords[2*i+1] = (Math.floor(i / cols) + .5 + ((noise >>> 16 & 255) / 255 - .5) * .72) * h / rows;
    const alpha = concertFade(2*coords[2*i]/w-1, 2*coords[2*i+1]/h-1);
    // Thin the outer points consistently across frames, without flicker.
    const density = Math.sqrt(alpha);
    coverage[i] = (noise >>> 16) / 65536 < density ? density : 0;
  }
  const tone = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) tone[i] = (i - 8) * (1.41 - i * .0013);

  function draw(video: HTMLVideoElement, pan: number, now: number) {
    const crop = concertCrop(w, h, video.videoWidth, video.videoHeight);
    reader.drawImage(video, crop.left, crop.top, crop.width, crop.height, 0, 0, cols, rows);
    const rgb = reader.getImageData(0, 0, cols, rows).data;
    pixels.fill(0);
    wake.step(now);
    const drift = Math.sin(video.currentTime * Math.PI / 5) * .004 + pan * .044;
    for (let i = 0; i < cols * rows; i++) {
      const opacity = coverage[i];
      if (!opacity) continue;
      const j = 4*i;
      const r = tone[rgb[j]], g = tone[rgb[j+1]], b = tone[rgb[j+2]];
      const peak = Math.max(r,g,b);
      if (peak < 12) continue;
      const depth = (r + g*2 + b) / 1020;
      let x = coords[2*i] + (depth - .28) * drift * w;
      let y = coords[2*i+1] - (depth - .28) * h * .009;
      const u = coords[2*i]/wake.cell, v = coords[2*i+1]/wake.cell;
      const site = Math.floor(v)*wake.width + Math.floor(u);
      if (wake.x[site] || wake.y[site]) {
        const variation = (Math.imul(i+53, 0x9e3779b1) >>> 24) / 255;
        const strength = .21 + .41*depth + .98*variation;
        x += interpolate(wake.x, site, wake.width, u%1, v%1)*strength;
        y += interpolate(wake.y, site, wake.width, u%1, v%1)*strength;
      }
      const ix = x | 0, iy = y | 0;
      if (ix < 1 || iy < 1 || ix >= w-1 || iy >= h-1) continue;
      const centre = ix + iy*w;
      const color = r | (g << 8) | (b << 16);
      const size = 1.01 + depth * .78;
      const fx = x-ix-.5, fy = y-iy-.5;
      for (let dy = -1; dy <= 1; dy++) {
        const row = size - (dy-fy)*(dy-fy)*.64;
        for (let dx = -1; dx <= 1; dx++) {
          const weight = opacity * Math.min(1, row - (dx-fx)*(dx-fx)*.64);
          if (weight <= .09) continue;
          const at = centre+dy*w+dx;
          const alpha = weight*255;
          if ((pixels[at] >>> 24) < alpha) pixels[at] = color | (alpha << 24);
        }
      }
    }
    context.putImageData(frame, 0, 0);
  }
  return {
    field, draw, width, height, left, top, lift: wake.lift,
    stroke(x: number, y: number, time: number) {
      const u = (x*width-left)/w, v = (y*height-top)/h;
      if (u < 0 || u > 1 || v < 0 || v > 1) wake.lift();
      else wake.stroke(u, v, time);
    },
  };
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
    stroke(x: number, y: number, now: number) { buffer?.stroke(x, y, now); },
    lift() { buffer?.lift(); },
    sample(w: number, h: number, pan: number, now: number) {
      if (failed || video.error) return;
      if (video.readyState < 2 || !video.videoWidth) return buffer ? null : undefined;
      if (buffer?.width !== w || buffer.height !== h) {
        buffer = liveField(w, h);
        stamp = -1;
      }
      const current = Math.floor(video.currentTime * 24);
      if (stamp === current) return null;
      buffer.draw(video, pan, now);
      stamp = current;
      return buffer;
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
