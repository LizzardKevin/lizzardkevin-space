import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

// Observer keeps [element, vertical getter, horizontal getter] after the
// last trigger dies. The getters also close over the detached page. Only
// release this shell's row, leaving the document and active routes alone.
export function releasePageScroller(scroller: HTMLElement) {
  if (scroller.isConnected) return;
  const { _scrollers } = (ScrollTrigger as typeof ScrollTrigger & {
    core: { _scrollers: unknown[] };
  }).core;
  const index = _scrollers.indexOf(scroller);
  if (index >= 0) _scrollers.splice(index, 3);
}

export { gsap, ScrollTrigger };
