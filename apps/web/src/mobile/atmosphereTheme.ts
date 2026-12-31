import { flushSync } from "react-dom";

let finishWash: (() => void) | undefined;

// Paint the grain once. Scaling this ring and expanding the page clip use the
// same clock, including when the 3D frame is busy. No scene pixels are read.
function inkRing(radius: number, side: number, ink: string, paper: string) {
  const canvas = document.createElement("canvas");
  canvas.className = "studio-grain";
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.width = canvas.style.height = side + "px";
  canvas.width = canvas.height = Math.round(side * devicePixelRatio);
  const pen = canvas.getContext("2d");
  if (!pen) return canvas;
  const unit = canvas.width / (2.2 * radius);
  pen.translate(canvas.width / 2, canvas.height / 2);
  pen.scale(unit, unit);
  for (let i = 0; i < radius * 6; i++) {
    const a = Math.random() * Math.PI * 2;
    const ahead = i % 4 !== 0;
    const spray = i % 10 === 1;
    const offset = spray ? 12 + Math.random() * 62 : Math.random() ** 2 * 19;
    const r = radius + (ahead ? offset : -offset);
    const size = (spray ? 1.8 : .65) + Math.random() * 2;
    pen.fillStyle = ahead ? ink : paper;
    pen.globalAlpha = .28 + Math.random() * .66;
    pen.fillRect(r * Math.cos(a), r * Math.sin(a), size, size);
  }
  return canvas;
}

export function changeStudioTheme(root: HTMLElement, x: number, y: number, dark: boolean, commit: () => void): void {
  finishWash?.();
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || !root.isConnected || document.hidden) {
    commit();
    return;
  }

  const width = window.innerWidth;
  const height = window.innerHeight;
  const radius = Math.hypot(Math.max(x, width - x), Math.max(y, height - y)) + 12;
  const target = dark ? "#272829" : "#ededea";
  const side = Math.min(Math.max(width, height), 1536 / devicePixelRatio);
  const grain = inkRing(radius, side, target, getComputedStyle(root).getPropertyValue("--paper"));
  const html = document.documentElement;
  // Cut a circular opening in the old page. The new page stays live and
  // responds to further touches, even before the reveal reaches the edge.
  const cutout = (r: number) => `path(evenodd, "M0 0H${width}V${height}H0Z M${x - r} ${y} a${r} ${r} 0 1 1 ${2 * r} 0 a${r} ${r} 0 1 1 ${-2 * r} 0Z")`;
  const vars = {
    "--wash-x": x + "px",
    "--wash-y": y + "px",
    "--wash-radius": radius + "px",
    "--wash-scale": String(2.2 * radius / side),
    "--wash-from": cutout(.01),
    "--wash-to": cutout(radius),
  };
  html.dataset.studioWash = "capture";
  for (const [key, value] of Object.entries(vars)) html.style.setProperty(key, value);

  let applied = false;
  let transition: ViewTransition | undefined;
  let veil: HTMLDivElement | undefined;
  function apply() {
    if (applied) return;
    applied = true;
    window.removeEventListener("pointerdown", finish, true);
    window.removeEventListener("keydown", finish, true);
    flushSync(commit);
  }
  function clear() {
    if (finishWash !== finish) return;
    finishWash = undefined;
    grain.remove();
    veil?.remove();
    delete html.dataset.studioWash;
    for (const key of Object.keys(vars)) html.style.removeProperty(key);
    window.removeEventListener("resize", finish);
  }
  function finish() {
    transition?.skipTransition();
    apply();
    clear();
  }
  finishWash = finish;
  window.addEventListener("resize", finish);
  // A second input can arrive while the first page is still being captured.
  // Publish the pending theme before that click computes the next one.
  window.addEventListener("pointerdown", finish, { capture: true, passive: true });
  window.addEventListener("keydown", finish, true);

  if (document.startViewTransition) {
    // WebKit includes the canvas reliably in the old snapshot. Capture the
    // sandboxed iframe inside its parent and the spray as a separate layer.
    root.append(grain);
    transition = document.startViewTransition(() => {
      if (applied) return;
      html.dataset.studioWash = "reveal";
      grain.remove();
      apply();
    });
    void transition.ready.catch(() => { /* Interrupted before the first frame. */ });
    void transition.finished.then(clear, clear);
  } else {
    // Older WebKit has no page snapshots. Switch under the solid ink, then
    // lift it off the live model without replacing or reloading its frame.
    veil = document.createElement("div");
    veil.className = "studio-wash";
    veil.style.backgroundColor = target;
    veil.setAttribute("aria-hidden", "true");
    root.append(veil, grain);
    veil.addEventListener("animationcancel", finish, { once: true });
    veil.addEventListener("animationend", () => {
      apply();
      grain.remove();
      const fade = veil!.animate({ opacity: [1, 0] }, { duration: 180, fill: "forwards" });
      void fade.finished.then(clear, clear);
    }, { once: true });
  }
}
