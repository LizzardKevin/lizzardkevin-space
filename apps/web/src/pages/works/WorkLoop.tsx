import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { workRoute } from "../../app/routeConfig";
import { generatedExhibitLabels } from "../../generated/exhibitLabels.generated.ts";
import type { SupportedLanguage } from "../../i18n/resolveInitialLanguage";
import { CatalogueCloud } from "./CatalogueCloud";
import { distance, wrap } from "./catalogueMotion";
import "./works-index.css";

const entries = Object.entries(generatedExhibitLabels);
const size = entries.length;
const number = (i: number) => String(i + 1).padStart(2, "0");

export function WorkLoop({ language, initial, remember, open, caption }: {
  language: SupportedLanguage;
  initial?: string;
  remember: (id: string) => void;
  open?: (id: string) => void;
  caption?: (id: string) => string;
}) {
  const [first] = useState(() => Math.max(0, entries.findIndex(([key]) => key === initial)));
  const [active, choose] = useState(first);
  const root = useRef<HTMLElement>(null);
  const list = useRef<HTMLElement>(null);
  const [id, labels] = entries[active];
  const heading = language === "zh" ? "作品" : "Works";
  const suppress = useRef(false);
  const center = useRef<(i: number) => void>(() => {});
  const moving = useRef(false);
  useLayoutEffect(() => {
    const page = root.current!, nav = list.current!;
    const rows = Array.from(nav.children) as HTMLElement[];
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let position = first, target = first, frame = 0, snap = 0, last = 0;
    let drag: { y: number; x: number; start: number; pointer: number } | undefined;
    function layout() {
      rows.forEach((row, i) => {
        row.style.transform = "translateY(" + (distance(i, position, size) * 100 - 50) + "%)";
      });
    }
    function step(now: number) {
      const dt = last ? Math.min(64, now - last) : 16;
      last = now;
      position += (target - position) * (1 - Math.exp(-dt / (drag ? 29 : 82)));
      if (reduced.matches || Math.abs(position - target) < .002) position = target;
      layout();
      frame = position !== target ? requestAnimationFrame(step) : 0;
      moving.current = !!frame || !!drag;
    }
    function slide(to: number) {
      target = to;
      choose(wrap(Math.round(to), size));
      moving.current = true;
      if (!frame) {
        last = 0;
        frame = requestAnimationFrame(step);
      }
    }
    center.current = (i) => {
      clearTimeout(snap);
      slide(target + distance(i, target, size));
    };
    function wheel(e: WheelEvent) {
      if (e.ctrlKey || !e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      clearTimeout(snap);
      const delta = e.deltaMode ? Math.sign(e.deltaY) : e.deltaY / 100;
      slide(target + Math.max(-3, Math.min(3, delta)));
      snap = window.setTimeout(() => slide(Math.round(target)), 105);
    }
    function down(e: PointerEvent) {
      suppress.current = false;
      if (!e.isPrimary || e.button !== 0) return;
      drag = { y: e.clientY, x: e.clientX, start: position, pointer: e.pointerId };
    }
    function move(e: PointerEvent) {
      if (!drag || e.pointerId !== drag.pointer) return;
      const dy = drag.y - e.clientY;
      if (!suppress.current && (Math.abs(dy) < 6 || Math.abs(dy) < Math.abs(e.clientX - drag.x))) return;
      clearTimeout(snap);
      suppress.current = true;
      if (!page.hasPointerCapture(e.pointerId)) page.setPointerCapture(e.pointerId);
      slide(drag.start + dy / rows[0].offsetHeight);
    }
    function release(e: PointerEvent) {
      if (drag?.pointer !== e.pointerId) return;
      drag = undefined;
      if (suppress.current) slide(Math.round(target));
    }
    layout();
    page.addEventListener("wheel", wheel, { passive: false });
    page.addEventListener("pointerdown", down);
    page.addEventListener("pointermove", move);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(snap);
      page.removeEventListener("wheel", wheel);
      page.removeEventListener("pointerdown", down);
      page.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
    };
  }, [first]);

  useLayoutEffect(() => {
    const nav = list.current;
    if (nav?.contains(document.activeElement)) {
      (nav.children[active] as HTMLElement).focus({ preventScroll: true });
    }
  }, [active]);

  function link(i: number, art: boolean, children: ReactNode) {
    const key = entries[i][0];
    return <Link key={art ? "preview" : key} className={art ? "works-index__art" : "works-index__line"}
      to={workRoute(key)} draggable={false} tabIndex={art || i !== active ? -1 : 0}
      aria-label={art ? labels[language] : undefined}
      data-current={!art && active === i || undefined}
      onPointerMove={art ? undefined : e => {
        if (e.pointerType === "mouse" && !e.buttons && !moving.current && (e.movementX || e.movementY)) choose(i);
      }}
      onClick={e => {
        if (e.detail && suppress.current) { e.preventDefault(); return; }
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        if (!art && i !== active && e.detail) {
          e.preventDefault();
          center.current(i);
          return;
        }
        remember(key);
        if (open) { e.preventDefault(); open(key); }
      }}>{children}</Link>;
  }

  return <section ref={root} className="works-index" data-lenis-prevent=""
    onKeyDown={e => {
      const next = { ArrowUp: active - 1, ArrowDown: active + 1, Home: 0, End: size - 1 }[e.key];
      if (next === undefined || e.altKey || e.metaKey || e.ctrlKey) return;
      e.preventDefault();
      center.current(next);
    }}>
    {!open && <h1>{heading}<sup>{size}</sup></h1>}
    <nav ref={list} aria-label={heading}>
      {entries.map(([, label], i) => link(i, false, <>
        <span>{number(i)}</span><strong>{label[language]}</strong><span aria-hidden="true">↗</span>
      </>))}
    </nav>
    {link(active, true, <>
      <CatalogueCloud id={id} />
      <span aria-live="polite" data-sequence={number(active)}>{caption?.(id) ?? labels[language]}</span>
    </>)}
  </section>;
}
