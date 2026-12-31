import { useEffect, useRef, type RefObject } from "react";
import { flushSync } from "react-dom";

// Mask the ink only. The wordmark, cabinet, photos, controls, sleeve colors
// and the reader's scroll-edge fade stay on their own layers.
const lettering = [
  ".studio-language span", ".studio-about", ".studio-intro-title", ".studio-motion-status", ".studio-view-mode",
  ".md-trigger > span", ".md-print > span", ".md-subject",
  ".projection-sections button > span", ".projection-copy > section",
  ".projection-title > span", ".projection-credit span", ".projection-copy > p",
  ".projection-format", ".projection-photos [role=status]",
  ".studio-page h1", ".studio-links span",
].join(",");

// Time, checker period in CSS pixels, strong and weak square opacity.
// Neither edition completely disappears, even on a slow first frame.
const frames = [
  [0,  3, 1, .70],
  [30, 5, .91, .37],
  [60, 7, .78, .14],
  [90, 8, .72, .10],
  [130,6, .86, .21],
  [171,4, .94, .45],
  [213,3, 1, .65],
  [254,2, 1, .83],
  [300,0, 1, 1],
] as const;

function visibleType(root: HTMLElement) {
  return Array.from(root.querySelectorAll<HTMLElement>(lettering)).filter(node => {
    const box = node.getBoundingClientRect();
    return box.right > 0 && box.left < innerWidth && box.bottom > 0 && box.top < innerHeight;
  });
}

export function useLanguagePixels(root: RefObject<HTMLElement | null>) {
  const running = useRef<(() => boolean) | null>(null);
  useEffect(() => () => { running.current?.(); }, []);

  return (commit: () => void) => {
    // Two quick taps before the handoff cancel each other.
    if (running.current?.()) return;
    const host = root.current;
    if (!host || document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      commit();
      return;
    }

    let nodes = visibleType(host);
    let changed = false, timer = 0;
    const paint = (cell: number, high: number, low: number) => {
      const pattern = cell ? "repeating-conic-gradient(rgb(0 0 0 / " + high + ") 0 25%,rgb(0 0 0 / " + low +
        ") 0 50%) 0 0 / " + cell + "px " + cell + "px" : "";
      for (const node of nodes) node.style.mask = pattern;
      window.dispatchEvent(new CustomEvent("studio-ink", { detail: [cell, high, low] }));
    };
    running.current = () => {
      clearTimeout(timer);
      paint(0, 1, 1);
      running.current = null;
      return !changed;
    };

    const start = performance.now();
    function step(i: number) {
      if (i === 3) {
        changed = true;
        flushSync(commit);
        // React can replace links and individual lines as the text reflows.
        for (const node of nodes) node.style.mask = "";
        nodes = visibleType(host!);
      }
      const [, cell, high, low] = frames[i];
      paint(cell, high, low);
      const next = frames[i + 1];
      if (next) timer = window.setTimeout(() => step(i + 1), start + next[0] - performance.now());
      else running.current = null;
    }
    step(0);
  };
}
