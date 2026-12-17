import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { workRoute } from "../../app/routeConfig";
import { generatedExhibitLabels } from "../../generated/exhibitLabels.generated.ts";
import type { SupportedLanguage } from "../../i18n/resolveInitialLanguage";
import { CatalogueCloud } from "./CatalogueCloud";
import { distance, wheelRow, wrap } from "./catalogueMotion";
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
  useLayoutEffect(() => {
    const page = root.current!, nav = list.current!;
    const rows = Array.from(nav.children) as HTMLElement[];
    let position = first, target = first, frame = 0, snap = 0, last = 0;
    let drag: { y: number; x: number; start: number; pointer: number } | undefined;
    function layout() {
      rows.forEach((row, i) => {
        const offset = distance(i, position, size);
        const { scale, opacity } = wheelRow(offset);
        row.style.transform = `translateY(${offset * 100 - 50}%)`;
        row.style.opacity = String(opacity);
        row.style.setProperty("--row-scale", String(scale));
      });
    }
    function step(now: number) {
      const dt = last ? Math.min(64, now - last) : 16;
      last = now;
      position += (target - position) * (1 - Math.exp(-dt / (drag ? 29 : 82)));
      if (Math.abs(position - target) < .002) position = target;
      layout();
      frame = position !== target ? requestAnimationFrame(step) : 0;
    }
    function slide(to: number) {
      target = to;
      choose(wrap(Math.round(to), size));
      if (!frame) {
        last = 0;
        frame = requestAnimationFrame(step);
      }
    }
    center.current = (i) => {
      clearTimeout(snap);
      slide(target + distance(i, target, size));
    };
    function keydown(e: KeyboardEvent) {
      if (e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey || drag) return;
      if (e.target !== document.body && !page.contains(e.target as Node)) return;
      const current = Math.round(target);
      const next = { ArrowUp: current - 1, ArrowDown: current + 1, Home: 0, End: size - 1 }[e.key];
      if (next === undefined) return;
      e.preventDefault();
      center.current(next);
      rows[wrap(next, size)].focus({ preventScroll: true });
    }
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
    document.addEventListener("keydown", keydown);
    page.addEventListener("wheel", wheel, { passive: false });
    page.addEventListener("pointerdown", down);
    page.addEventListener("pointermove", move);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", keydown);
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
      aria-current={!art && active === i ? "true" : undefined}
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

  return <section ref={root} className="works-index" data-lenis-prevent="">
    <nav ref={list} aria-label={heading}>
      {entries.map(([, label], i) => link(i, false, <>
        <span>{number(i)}</span><strong>{label[language]}</strong>
      </>))}
    </nav>
    {link(active, true, <>
      <CatalogueCloud id={id} />
      {caption && <span>{caption(id)}</span>}
    </>)}
    <span className="works-index__announcement" aria-live="polite">{labels[language]}</span>
  </section>;
}
