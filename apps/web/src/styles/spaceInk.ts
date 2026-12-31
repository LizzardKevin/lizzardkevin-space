/** The lobby, holograms and room labels share one regular cut, for both languages. */
export function spaceInkFamily() {
  return getComputedStyle(document.documentElement).getPropertyValue("--type-space-ink").trim();
}

export function inkFont(px: number, family: string) {
  return `normal 400 ${px}px ${family}`;
}

/** Canvas fillText(maxWidth) condenses strokes. Fit the whole line at its natural aspect instead. */
export function inkLine(
  ctx: CanvasRenderingContext2D, family: string, px: number, text: string, x: number, y: number, width: number,
) {
  ctx.font = inkFont(px, family);
  const metrics = ctx.measureText(text);
  const advance = Math.max(metrics.width, metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight);
  if (advance > width) ctx.font = inkFont(px * width / advance, family);
  ctx.fillText(text, x, y);
}
