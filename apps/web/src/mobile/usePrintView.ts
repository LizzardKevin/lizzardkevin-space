import { useEffect, useRef, useState, type PointerEvent } from "react";

type Point = { x: number; y: number };
type Pose = Point & { scale: number };
const fit: Pose = { x: 0, y: 0, scale: 1 };
const distance = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);
const point = (e: PointerEvent) => ({ x: e.clientX, y: e.clientY });
const limit = (p: number, edge: number) => Math.sign(p) * Math.max(0, Math.min(Math.abs(p), edge));

function centre(points: Map<number, Point>) {
  const [a, b] = points.values();
  return b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, span: Math.max(1, distance(a, b)) }
    : { ...a, span: 1 };
}

// A turn starts with a single finger on a fitted image. Once a second finger
// joins, the remainder of that gesture belongs to the print, even at a limit.
export function usePrintView(turn: (step: number) => void, canZoom: boolean) {
  const surface = useRef<HTMLDivElement>(null);
  const hand = useRef({ points: new Map<number, Point>(), pose: fit, origin: { x: 0, y: 0 },
    browsing: false, dragged: false, touch: false });
  const [zoomed, setZoomed] = useState(false);
  const pending = useRef<{ at: Point; timer: number; run: () => void } | null>(null);

  function cancelTap() {
    const last = pending.current;
    pending.current = null;
    if (last) clearTimeout(last.timer);
    return last;
  }

  function position({ x, y, scale }: Pose) {
    const frame = surface.current;
    const image = frame?.querySelector<HTMLElement>(":scope > img, :scope > .projection-pair");
    if (!frame || !image) return;
    const next = {
      scale,
      // Clamp to the original print, not the taller or wider area around
      // it. Otherwise a landscape print loses its focal point on the first pinch.
      x: limit(x, image.offsetWidth * (scale - 1) / 2),
      y: limit(y, image.offsetHeight * (scale - 1) / 2),
    };
    if ((hand.current.pose.scale > 1) !== (scale > 1)) setZoomed(scale > 1);
    hand.current.pose = next;
    image.style.transform = scale === 1 ? "" :
      "translate3d(" + next.x + "px," + next.y + "px,0) scale(" + scale + ")";
  }

  function tap(at: Point, step: number) {
    if (!canZoom) return turn(step);
    const prior = cancelTap();
    if (prior && distance(prior.at, at) <= 26) {
      if (hand.current.pose.scale > 1) return position(fit);
      const box = surface.current!.getBoundingClientRect();
      const scale = 2.5;
      position({ scale,
        x: (at.x - box.left - box.width / 2) * (1 - scale),
        y: (at.y - box.top - box.height / 2) * (1 - scale),
      });
      return;
    }
    prior?.run();
    const run = () => {
      pending.current = null;
      if (hand.current.pose.scale > 1) position(fit);
      else turn(step);
    };
    pending.current = { at, run, timer: window.setTimeout(run, 230) };
  }

  useEffect(() => {
    const frame = surface.current!;
    const resized = new ResizeObserver(() => {
      if (hand.current.pose.scale > 1) position(hand.current.pose);
    });
    resized.observe(frame);
    const viewport = window.visualViewport;
    const pageZoom = () => frame.toggleAttribute("data-page-zoom", (viewport?.scale ?? 1) > 1.01);
    pageZoom();
    viewport?.addEventListener("resize", pageZoom);
    return () => { cancelTap(); resized.disconnect(); viewport?.removeEventListener("resize", pageZoom); };
  }, []);

  function press(e: PointerEvent<HTMLButtonElement>) {
    const h = hand.current;
    h.touch = e.pointerType === "touch";
    if (e.button !== 0 || (!canZoom && !e.isPrimary) || h.points.size >= 2 || (window.visualViewport?.scale ?? 1) > 1.01) return;
    if (pending.current && distance(pending.current.at, point(e)) <= 26) clearTimeout(pending.current.timer);
    if (!h.points.size) {
      h.origin = point(e);
      h.browsing = h.pose.scale === 1;
      h.dragged = false;
    } else {
      cancelTap();
      h.browsing = false;
      h.dragged = true;
    }
    h.points.set(e.pointerId, point(e));
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function move(e: PointerEvent<HTMLButtonElement>) {
    const h = hand.current;
    if (!h.points.has(e.pointerId)) return;
    const before = centre(h.points);
    h.points.set(e.pointerId, point(e));
    const after = centre(h.points);
    if (distance(point(e), h.origin) > 8) {
      cancelTap();
      h.dragged = true;
    }
    if (h.browsing) return;
    const rect = surface.current!.getBoundingClientRect();
    const scale = Math.min(7, Math.max(1, h.pose.scale * after.span / before.span));
    // Keep the same detail between the fingers as both the span and centre change.
    const ratio = scale / h.pose.scale;
    const x = before.x - rect.left - rect.width / 2;
    const y = before.y - rect.top - rect.height / 2;
    position({
      scale,
      x: h.pose.x * ratio + after.x - before.x + x * (1 - ratio),
      y: h.pose.y * ratio + after.y - before.y + y * (1 - ratio),
    });
  }

  function release(e: PointerEvent<HTMLButtonElement>, step: number) {
    const h = hand.current;
    if (!h.points.delete(e.pointerId)) return;
    if (e.type === "pointercancel") {
      cancelTap();
      h.dragged = true;
      h.browsing = false;
    }
    if (h.points.size) return;
    const dx = e.clientX - h.origin.x, dy = e.clientY - h.origin.y;
    h.dragged ||= Math.hypot(dx, dy) > 8;
    if (h.touch && !h.dragged) return tap(point(e), step);
    if (!h.browsing) {
      if (h.pose.scale <= 1.04) position(fit);
      return;
    }
    if (Math.abs(dx) >= 26 && Math.abs(dx) > Math.abs(dy) * 1.2) turn(dx < 0 ? 1 : -1);
  }

  function activate(step: number, fromPointer: boolean) {
    if (fromPointer && (hand.current.touch || hand.current.dragged || (window.visualViewport?.scale ?? 1) > 1.01)) return;
    cancelTap();
    if (hand.current.pose.scale > 1) position(fit);
    else turn(step);
  }

  const toggle = () => {
    cancelTap();
    position(zoomed ? fit : { x: 0, y: 0, scale: 2.5 });
  };
  // A browser can omit the synthetic click just after a pinch or fling.
  // Commit a touch on release. Keep native clicks for mouse and keyboard.
  return {
    surface, zoomed, activate,
    toggle: {
      onPointerDown: (e: PointerEvent<HTMLButtonElement>) => { hand.current.touch = e.pointerType === "touch"; },
      onPointerUp: (e: PointerEvent<HTMLButtonElement>) => {
        if (e.pointerType === "touch" && e.isPrimary && e.currentTarget.contains(document.elementFromPoint(e.clientX, e.clientY))) toggle();
      },
      onClick: (e: React.MouseEvent<HTMLButtonElement>) => { if (!e.detail || !hand.current.touch) toggle(); },
    },
    events: (step: number) => ({
      onPointerDown: press, onPointerMove: move,
      onPointerUp: (e: PointerEvent<HTMLButtonElement>) => release(e, step),
      onPointerCancel: (e: PointerEvent<HTMLButtonElement>) => release(e, step),
    }),
  };
}
