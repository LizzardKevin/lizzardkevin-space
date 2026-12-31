import { useLayoutEffect, useRef } from "react";
import { inkFont, spaceInkFamily } from "../styles/spaceInk";
import { SPACE_SMOKE, shellTransmission } from "../styles/spaceOptics";

// Filled, chamfered silhouettes, designed on the same grid as the CD transport keys.
const horn = "M2 9.5 3.5 8H7L13 3H15V21H13L7 16H2Z";
const keyPaths = {
  sliders: "M2 5 3 4H6V3H10V4H22V6H10V8H6V6H2Z M2 11H14V9H18V11H22V13H18V15H14V13H2Z M2 18H8V16H12V18H22V19L21 20H12V21H8V20H2Z",
  sound: horn + "M17 8H18.5L20 10.5V13.5L18.5 16H17L18 13V11Z M19.5 5H21L23 9.5V14.5L21 19H19.5L21 14V10Z",
  silent: horn + "M16.5 9H18.8L20 10.6L21.3 9H23.5L21.2 12L23.5 15H21.3L20 13.4L18.8 15H16.5L18.8 12Z",
};
type Key = keyof typeof keyPaths;
const scale = 4;
const pad = 3;
const reflectance = ((SPACE_SMOKE.ior - 1) / (SPACE_SMOKE.ior + 1)) ** 2;
const transmission = shellTransmission(SPACE_SMOKE);
const tint = [16, 8, 0].map(shift => (((SPACE_SMOKE.absorb >> shift) & 255) / 145) ** (SPACE_SMOKE.wall / 12));

/** Project the same shallow relief for text and controls. Sample the outline at
 * four times its display size, then shade the upper bevel and the exposed side.
 * This runs only on sizing, language or icon changes, never in the gallery loop. */
function drawMark(canvas: HTMLCanvasElement, width: number, height: number, text?: string, icon?: Key) {
  const w = canvas.width = Math.ceil((width + pad * 2) * scale);
  const h = canvas.height = Math.ceil((height + pad * 2) * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;
  ctx.setTransform(scale, 0, 0, scale, w / 2 - 1, h / 2 - 2);
  if (icon) {
    ctx.scale(width / 24, height / 24);
    ctx.transform(1, 0, -.078, 1, 0, 0);
    ctx.translate(-12, -12);
    ctx.fill(new Path2D(keyPaths[icon]));
  } else if (text) {
    const style = getComputedStyle(canvas.parentElement!);
    ctx.font = inkFont(parseFloat(style.fontSize), spaceInkFamily());
    ctx.letterSpacing = style.letterSpacing;
    ctx.textAlign = "center";
    const box = ctx.measureText(text);
    ctx.fillText(text, 0, (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) * .5);
  }
  const coverage = ctx.getImageData(0, 0, w, h).data;
  // Mask the contrast adjustment to the actual ink. Only the pixels under the
  // face react to dark exhibits, without a plate or any readback from the scene.
  const adaptive = CSS.supports("backdrop-filter", "invert(1)") && CSS.supports("mask-image", "none");
  if (adaptive) canvas.parentElement!.style.setProperty("--mark-mask", `url(${canvas.toDataURL()})`);
  const shade = ctx.createImageData(w, h);
  const sample = (i: number) => (coverage[i * 4 + 3] || 0) / 255;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const front = sample(i);
      const mid = sample(i - 4 * w - 2);
      const back = sample(i - 8 * w - 4);
      const solid = Math.max(front, mid, back);
      if (!solid) continue;
      const edge = .7 * (sample(i + w) - sample(i - w)) + .3 * (sample(i + 1) - sample(i - 1));
      const line = (y / h + .165 * x / w - .482) / (.035 + .24 * SPACE_SMOKE.roughness);
      const glint = 84 * SPACE_SMOKE.coat * Math.exp(-line * line);
      const side = 31 + 153 * (1 - mid) + 34 * (1 - back);
      const face = 29 + 255 * reflectance + glint + 150 * Math.max(0, edge) - 17 * y / h;
      const value = side + (face - side) * front;
      shade.data[i * 4] = value * tint[0];
      shade.data[i * 4 + 1] = value * tint[1];
      shade.data[i * 4 + 2] = value * tint[2];
      shade.data[i * 4 + 3] = 255 * solid * (adaptive ? 1 - transmission * (.38 + .22 * front) : .84);
    }
  }
  ctx.putImageData(shade, 0, 0);
  canvas.dataset.ready = "true";
}

export function SmokeMark({ text, icon }: { text?: string; icon?: Key }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const mark = canvas.current!;
    const box = mark.parentElement!;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) drawMark(mark, width, height, text?.toUpperCase(), icon);
    });
    observer.observe(box);
    const font = inkFont(18, spaceInkFamily());
    let active = true;
    if (text && !document.fonts.check(font, text)) {
      void document.fonts.load(font, text).then(() => {
        if (active) {
          observer.unobserve(box);
          observer.observe(box);
        }
      }, () => { /* Retain the already legible label. */ });
    }
    return () => { active = false; observer.disconnect(); };
  }, [text, icon]);
  return <canvas ref={canvas} className="topbar__mark" aria-hidden="true"/>;
}
