import { publicAssetUrl } from "../platform/publicAssets.ts";
import { voxnipWordmark } from "../content/voxnip.ts";

// Pitch and yaw are chosen for the long axis of each original model.
export const views: Record<string, [number, number]> = {
  arch_treehabitat: [0.6, 0.19],
  arch_uabb_exhibit: [3.44, 0.58],
  arch_3d_printing_architecture: [-0.45, 0.31],
  arch_lunar_station: [-0.67, 0.26],
  arch_sovereignty_of_voices: [-0.72, 0.38],
  arch_antarctic_station: [1.23, 0.33],
  arch_mongolia_new_city: [-0.52, 0.48],
  arch_the_home_alive: [0.53, 0.48],
  arch_sky_village: [0.64, 0.36],
  arch_waterfront_complex: [0.47, 0.24],
  game_detective_study: [0.2, 0.42],
  game_shenzhen_waters: [-0.48, 0.24],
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
  const unit = 65534 / Math.max(w, h);
  let seed = 16327;
  const jitter = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return 0.5 + (seed / 4294967296 - 0.5) * 0.51;
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const light = exposure[tones[i / 4]];
      points[i] = (x + jitter() - w * 0.5) * unit;
      points[i + 1] = (h * 0.5 - y - jitter()) * unit;
      points[i + 2] = (light - 0.5) * 5900;
      points[i + 3] = light * light * (3 - 2 * light) * 32767;
    }
  return points;
}

// A screenshot's small type disappears at catalogue density. Sample the whole
// vector lockup instead, keeping its strokes equally visible on paper and charcoal.
async function wordmarkPoints(signal: AbortSignal) {
  const image = new Image();
  image.src = voxnipWordmark();
  await image.decode();
  signal.throwIfAborted();
  const canvas = document.createElement("canvas");
  const w = canvas.width = image.naturalWidth;
  const h = canvas.height = image.naturalHeight;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(image, 0, 0);
  const rgba = ctx.getImageData(0, 0, w, h).data;
  const points = new Int16Array(rgba.length);
  const unit = 65534 / w;
  let n = 0;
  for (let i = 0; i < w * h; i++) {
    if (rgba[4*i + 3] < 128) continue;
    points[n++] = (i % w + .5 - w / 2) * unit;
    points[n++] = (h / 2 - Math.floor(i / w) - .5) * unit;
    points[n++] = 0;
    points[n++] = 16384;
  }
  return points.slice(0, n);
}

export async function loadPoints(id: string, photo: string | undefined, signal: AbortSignal) {
  if (id === "tool_voxnip") return wordmarkPoints(signal);
  if (photo) return photographicPoints(photo, signal);
  const response = await fetch(publicAssetUrl(`/clouds/${id}.bin`), { signal });
  if (!response.ok) throw new Error(id);
  return new Int16Array(await response.arrayBuffer());
}
