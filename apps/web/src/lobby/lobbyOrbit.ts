// Project a folded, tilted band around the type. Static filaments are drawn
// once per resize. Only their traveling highlights need a frame callback.
function project(a: number, t: number, w: number, h: number) {
  const x = Math.cos(a),
    y = Math.sin(a);
  const z = 0.31 * Math.sin(2 * a + 0.7 + t * 1.55) + 0.18 * Math.cos(3 * a - t * 0.74);
  const r = 1 / (1.48 - z * 0.44);
  const radius = Math.min(w * 0.66, h * 1.09);
  return {
    x: w * 0.5 + radius * r * (x * (1 + t * 0.27) + 0.18 * y),
    y: h * 0.485 + radius * r * (y * (0.53 + t * 0.1) - 0.14 * x + z * 0.35),
    z,
  };
}

export function paintOrbit(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const sky = ctx.createRadialGradient(w * 0.58, h * 0.42, 0, w * 0.5, h * 0.5, Math.hypot(w, h) * 0.57);
  sky.addColorStop(0, "#497875");
  sky.addColorStop(0.44, "#21464d");
  sky.addColorStop(1, "#0e1a20");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let j = 0; j < 56; j++) {
    const t = j / 28 - 1;
    ctx.beginPath();
    for (let i = 0; i <= 320; i++) {
      const p = project((i * Math.PI) / 160, t, w, h);
      ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle =
      j === 14 ? "rgba(255,154,79,.65)" : j % 8 === 0 ? "rgba(91,196,204,.42)" : "rgba(69,160,171,.15)";
    ctx.lineWidth = j % 8 ? 0.65 : 1;
    ctx.stroke();
  }
  ctx.fillStyle = "#a1edef";
  for (let i = 1; i <= 7300; i++) {
    const t = Math.sin(i * 14.541) * 1.37;
    const a = i * 2.39996;
    const p = project(a, t, w, h);
    const size = 1.25 + p.z * 1.7;
    ctx.globalAlpha = 0.12 + 0.42 * ((i % 23) / 23);
    ctx.fillRect(p.x + Math.sin(64 * a) * t * 12, p.y + Math.cos(35 * a) * t * 12, size, size);
  }
  ctx.restore();
}

export function lightOrbit(ctx: CanvasRenderingContext2D, w: number, h: number, seconds: number) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let j = 0; j < 28; j++) {
    const t = j / 14 - 1;
    const a = j * 1.73 + seconds * (0.072 + 0.0044 * (j % 11));
    const p = project(a, t, w, h);
    const len = 1.3 + p.z * 1.7;
    ctx.fillStyle = j % 7 === 0 ? "#ff9945" : "#bcffff";
    ctx.globalAlpha = 0.62;
    ctx.fillRect(p.x - len, p.y - len, len * 2, len * 2);
    ctx.globalAlpha = 0.22;
    ctx.fillRect(p.x - 4 * len, p.y - 0.38, len * 8, 0.76);
    ctx.fillRect(p.x - 0.38, p.y - 4 * len, 0.76, len * 8);
  }
  ctx.restore();
}
