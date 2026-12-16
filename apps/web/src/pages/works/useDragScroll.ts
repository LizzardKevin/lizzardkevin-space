import { advanceGalleryMotion, galleryOverflowEdges, resolveGalleryCopyCount, wrapGalleryScrollLeft, WORK_GALLERY_FLOW_SPEED_PX_S } from "./workGalleryFlow.ts";
import { observeGalleryVisibility } from "../../scroll/useGalleryEntrance.ts";

export function measureGallerySetWidth(track: HTMLElement, itemCount: number): number {
  const first = track.children[0], marker = track.children[itemCount];
  if (!(first instanceof HTMLElement) || !(marker instanceof HTMLElement)) return 0;
  return marker.getBoundingClientRect().left - first.getBoundingClientRect().left;
}

/** The former independent drag hook is now the single DOM motion owner. */
export function bindGalleryMotion(track: HTMLElement, { itemCount, looping, reduced, onCopyCount, onMotionChange, onEdgesChange }: {
  itemCount: number; looping: boolean; reduced: boolean;
  onCopyCount: (count: number) => void; onMotionChange: () => void;
  onEdgesChange: (edges: { left: boolean; right: boolean }) => void;
}) {
  let period = 0, position = 0, written = 0, velocity = looping ? WORK_GALLERY_FLOW_SPEED_PX_S : 0;
  let pointer: number | null = null, startX = 0, startY = 0, lastX = 0, lastMove = 0, moved = false;
  let suppressClickUntil = 0, raf = 0, lastAt = 0, visible = true;
  let paused = false;
  const reportMotion = () => {
    const state = paused ? "paused" : pointer !== null ? "dragging" : "flowing";
    const speed = String(state === "flowing" ? velocity : 0);
    if (track.dataset.flowVelocity !== speed) track.dataset.flowVelocity = speed;
    if (track.dataset.flowState !== state) track.dataset.flowState = state;
  };
  let lastLeft: boolean | null = null, lastRight: boolean | null = null;
  const reportEdges = () => {
    const edges = galleryOverflowEdges(track.scrollLeft, track.scrollWidth, track.clientWidth, looping);
    if (edges.left === lastLeft && edges.right === lastRight) return;
    lastLeft = edges.left; lastRight = edges.right;
    onEdgesChange(edges);
  };
  track.scrollLeft = 0;
  const write = () => {
    position = looping ? wrapGalleryScrollLeft(position, period) : Math.max(0, Math.min(position, track.scrollWidth - track.clientWidth));
    track.scrollLeft = position;
    written = track.scrollLeft;
  };
  const measure = () => {
    const next = looping ? measureGallerySetWidth(track, itemCount) : 0;
    if (next > 0) {
      if (period > 0) position *= next / period;
      period = next;
      onCopyCount(resolveGalleryCopyCount(track.clientWidth, period));
      write();
    }
    track.dataset.flowPeriod = String(period);
    reportEdges();
  };
  const tick = (now: number) => {
    raf = 0;
    const dt = lastAt ? Math.min((now - lastAt) / 1000, .05) : 0;
    lastAt = now;
    const stopped = pointer !== null;
    if (Math.abs(track.scrollLeft - written) > 1) position = track.scrollLeft;
    if (!stopped && (!looping || period > 0)) {
      const next = advanceGalleryMotion(velocity, dt, looping ? WORK_GALLERY_FLOW_SPEED_PX_S : 0);
      velocity = next.velocity;
      position += next.distance;
      write();
    }
    reportMotion();
    if (visible && !document.hidden) raf = requestAnimationFrame(tick);
  };
  const resume = () => {
    // With automatic motion disabled, drag and native scroll events already
    // keep the rail in sync. Do not rewrite its scroll position every frame.
    if (reduced) { reportMotion(); return; }
    if (paused || document.hidden || !visible) { cancelAnimationFrame(raf); raf = 0; lastAt = 0; }
    else if (!raf) { lastAt = 0; raf = requestAnimationFrame(tick); }
  };
  const onDown = (event: PointerEvent) => {
    if (pointer !== null || (event.pointerType === "mouse" && event.button !== 0)) return;
    suppressClickUntil = 0; // A new tap is independent of the preceding swipe.
    pointer = event.pointerId;
    reportMotion();
    startY = event.clientY;
    startX = lastX = event.clientX; lastMove = event.timeStamp; moved = false;
    position = track.scrollLeft;
  };
  const onMove = (event: PointerEvent) => {
    if (event.pointerId !== pointer) return;
    if (!moved && event.pointerType === "touch" &&
        Math.abs(event.clientY - startY) > Math.abs(event.clientX - startX)) return;
    if (!moved && Math.abs(event.clientX - startX) > 4) {
      moved = true; velocity = 0; track.dataset.dragging = "true"; track.setPointerCapture(event.pointerId);
    }
    if (!moved) return;
    const delta = lastX - event.clientX;
    const dt = Math.max(1, event.timeStamp - lastMove);
    velocity = .55 * velocity + .45 * Math.max(-3000, Math.min(3000, delta / dt * 1000));
    position += delta; write(); lastX = event.clientX; lastMove = event.timeStamp;
  };
  const end = (event: PointerEvent) => {
    if (event.pointerId !== pointer) return;
    if (event.type === "lostpointercapture" && event.target !== track) return;
    pointer = null; delete track.dataset.dragging;
    if (track.hasPointerCapture(event.pointerId)) track.releasePointerCapture(event.pointerId);
    if (moved) {
      suppressClickUntil = Date.now() + 350;
      velocity *= Math.exp(-Math.max(0, event.timeStamp - lastMove - 50) / 100);
    }
    if (event.type === "pointercancel" || reduced) velocity = 0;
    reportMotion();
  };
  const click = (event: MouseEvent) => {
    if (Date.now() >= suppressClickUntil) return;
    suppressClickUntil = 0; event.preventDefault(); event.stopPropagation();
  };
  track.addEventListener("lostpointercapture", end);
  const resize = new ResizeObserver(measure);
  resize.observe(track);
  if (track.firstElementChild) resize.observe(track.firstElementChild);
  const stopObserving = observeGalleryVisibility(track, nextVisible => { visible = nextVisible; resume(); });
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const motionChanged = () => onMotionChange();
  motion.addEventListener("change", motionChanged);
  track.addEventListener("pointerdown", onDown);
  track.addEventListener("pointermove", onMove);
  track.addEventListener("scroll", reportEdges, { passive: true });
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
  track.addEventListener("click", click, true);
  measure(); resume();
  const dispose = () => {
    cancelAnimationFrame(raf); resize.disconnect(); stopObserving();
    motion.removeEventListener("change", motionChanged);
    track.removeEventListener("lostpointercapture", end);
    track.removeEventListener("pointerdown", onDown); track.removeEventListener("pointermove", onMove);
    track.removeEventListener("scroll", reportEdges);
    window.removeEventListener("pointerup", end); window.removeEventListener("pointercancel", end);
    track.removeEventListener("click", click, true);
  };
  return {
    dispose,
    setPaused(next: boolean) {
      if (next === paused) return;
      paused = next;
      if (paused) velocity = 0;
      reportMotion();
      resume();
    },
  };
}
