import { draggedView, pinchedView, settledView, fullFrame, type Framing, type View } from "./studioView.ts";

type Actions = {
  enabled(): boolean;
  start?(event: PointerEvent): void;
  read(): View;
  framing?(): Framing;
  change(next: View): void;
  hold(start: PointerEvent): boolean;
  tap(start: PointerEvent): void;
  finish(): void;
};

const distance = (a: PointerEvent, b: PointerEvent) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
const stop = (event: Event) => { event.preventDefault(); event.stopImmediatePropagation(); };

// The stage decides who owns the press before any of the desk's controls
// can lift an object. Only a successful long press hands over the drag.
export function cabinetGesture(canvas: HTMLCanvasElement, actions: Actions) {
  const stage = canvas.parentElement!;
  const points = new Map<number, PointerEvent>();
  let start: PointerEvent | undefined;
  let initial: View, box: DOMRect;
  let origin: ReturnType<typeof midpoint> | undefined, focus: typeof origin;
  let moved = false, holding = false;
  let timer = 0;
  let spring: { frame: number; to: View } | undefined;

  function midpoint() {
    const [a, b] = points.values();
    const { scale, y } = actions.framing?.() ?? fullFrame;
    return {
      x: (((a.clientX + b.clientX) / 2 - box.left) / box.width - .5) / scale,
      y: (((a.clientY + b.clientY) / 2 - box.top) / box.height - .5 - y) / scale,
      distance: Math.max(1, distance(a, b)),
    };
  }
  function reset() {
    clearTimeout(timer);
    points.clear();
    start = origin = focus = undefined;
    moved = holding = false;
  }

  function finish(to: View) {
    spring = undefined;
    actions.change(to);
    actions.finish();
  }
  function settle(animate: boolean) {
    const from = actions.read();
    const to = settledView(from, box, focus);
    reset();
    if (from === to) return actions.finish();
    if (!animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return finish(to);

    // A single damped return for every axis keeps the pinch anchor still.
    // Use elapsed time so dropped frames do not prolong the gesture.
    const began = performance.now();
    const motion = { frame: 0, to };
    function tick(now: number) {
      const t = Math.max(0, now - began) / 1000;
      if (t >= .26) return finish(to);
      const k = Math.exp(-25 * t) * (Math.cos(15 * t) + (25 / 15) * Math.sin(15 * t));
      const mix = (a: number, b: number) => b + (a - b) * k;
      const next = { ...to, yaw: mix(from.yaw, to.yaw), pitch: mix(from.pitch, to.pitch) };
      if (to.zoom !== undefined) {
        next.zoom = mix(from.zoom ?? 1, to.zoom);
        next.panX = mix(from.panX ?? 0, to.panX ?? 0);
        next.panY = mix(from.panY ?? 0, to.panY ?? 0);
      }
      actions.change(next);
      motion.frame = window.requestAnimationFrame(tick);
    }
    spring = motion;
    motion.frame = window.requestAnimationFrame(tick);
  }

  function press(e: PointerEvent) {
    if (e.target !== canvas || e.button !== 0) return;
    if (!start && !actions.enabled()) return;
    stop(e);
    if (holding || points.size >= 2 || (!start && !e.isPrimary)) return;
    canvas.setPointerCapture(e.pointerId);
    points.set(e.pointerId, e);
    initial = actions.read();
    if (start) {
      clearTimeout(timer);
      moved = true;
      origin = focus = midpoint();
      return;
    }
    start = e;
    box = canvas.getBoundingClientRect();
    if (spring) {
      window.cancelAnimationFrame(spring.frame);
      spring = undefined;
      moved = true;
      return;
    }
    actions.start?.(e);
    timer = window.setTimeout(() => {
      if (!moved && start && actions.enabled()) holding = actions.hold(start);
    }, 500);
  }

  function move(e: PointerEvent) {
    const previous = points.get(e.pointerId);
    if (!start || holding || !previous) return;
    stop(e);
    if (previous.clientX === e.clientX && previous.clientY === e.clientY) return;
    points.set(e.pointerId, e);
    if (origin) {
      // Once either finger lifts, the other can only start another pinch.
      if (points.size === 2) {
        focus = midpoint();
        actions.change(pinchedView(initial, origin, focus, box));
      }
      return;
    }
    if (!moved && distance(start, e) < 4) return;
    clearTimeout(timer);
    moved = true;
    actions.change(draggedView(initial, e.clientX - start.clientX, e.clientY - start.clientY, box.width, box.height));
  }

  function release(e: PointerEvent) {
    if (!start || !points.has(e.pointerId)) return;
    if (holding) { reset(); return; } // Native controls receive the release.
    const up = e.type === "pointerup";
    if (up && (moved || distance(start, e) >= 4)) move(e);
    points.delete(e.pointerId);
    if (up && !moved) {
      const first = start;
      reset();
      actions.tap(first);
      // A native button may have claimed the tap and still needs pointerup.
      if (actions.enabled()) stop(e);
      return;
    }
    stop(e);
    if (!points.size) settle(up);
  }

  function blur() {
    if (spring) {
      window.cancelAnimationFrame(spring.frame);
      finish(spring.to);
    } else if (start && !holding) settle(false);
    else reset();
  }
  function resize() {
    if (start || spring || !actions.enabled()) return;
    const hand = actions.read();
    if (!hand.panX && !hand.panY) return;
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const next = settledView(hand, bounds);
    if (next !== hand) finish(next);
  }
  function blockClick(e: Event) {
    if (e.target === canvas) stop(e);
  }
  stage.addEventListener("pointerdown", press, true);
  stage.addEventListener("pointermove", move, true);
  stage.addEventListener("click", blockClick, true);
  stage.addEventListener("contextmenu", blockClick, true);
  const endings = ["pointerup", "pointercancel", "lostpointercapture"] as const;
  for (const name of endings) stage.addEventListener(name, release, true);
  window.addEventListener("blur", blur);
  window.addEventListener("resize", resize);
  return () => {
    if (spring) window.cancelAnimationFrame(spring.frame);
    reset();
    stage.removeEventListener("pointerdown", press, true);
    stage.removeEventListener("pointermove", move, true);
    stage.removeEventListener("click", blockClick, true);
    stage.removeEventListener("contextmenu", blockClick, true);
    for (const name of endings) stage.removeEventListener(name, release, true);
    window.removeEventListener("blur", blur);
    window.removeEventListener("resize", resize);
  };
}
