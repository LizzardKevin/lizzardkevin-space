import { useCallback, useId, useLayoutEffect, useRef, type ButtonHTMLAttributes, type CSSProperties, type PointerEvent } from "react";
import { catalogue, type StudioItem } from "./studioCatalogue";
import "./mediaDrawer.css";

type Mode = "closed" | "open" | "peek";
type DrawerProps = {
  mode: Mode;
  current: string;
  highlight: string;
  language: "zh" | "en";
  onMode: (mode: Mode) => void;
  onPick: (id: string, direction: -1 | 1, origin: { x: number; y: number }) => void;
};

// The mark stays legible when the printed title is inside the drawer.
const marks: Record<StudioItem["id"], string> = {
  arch_treehabitat: "M12 21V9m-4 3 4 4 4-4M8 18a5 5 0 0 1-2-9.6 6 6 0 0 1 12 0A5 5 0 0 1 16 18",
  arch_storyline_studio: "M3 4h18v16H3zM3 8h18M3 16h18M8 4v4m8-4v4M8 16v4m8-4v4M12 8v8",
  arch_uabb_exhibit: "M3 10l2-6h14l2 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0M5 13v7h14v-7M9 10l1-6m5 6-1-6",
  music_peekaboo_live: "M2.5 11v2M6 7v10m4-14v18m4-13v8m4-10v12m3.5-7v2",
  arch_3d_printing_architecture: "m2 8 10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5",
  arch_lunar_station: "M20.5 15A9 9 0 0 1 9 3.5 9 9 0 1 0 20.5 15ZM17 3v7m-3.5-3.5h7",
  arch_sovereignty_of_voices: "M3 4h14v11H9l-5 4v-4H3zM8 8h4M8 11h2m10-3h1v11h-2v3l-4-3h-4",
  arch_antarctic_station: "M12 2v20M3.34 7l17.32 10M3.34 17 20.66 7M9 4l3 3 3-3M9 20l3-3 3 3M4 11l4-1-1-4m10 12-1-4 4-1M4 13l4 1-1 4M17 6l-1 4 4 1",
  arch_mongolia_new_city: "M2 19 10 5l5 9 3-5 4 10zM7 11l3 1 3-1m4-8h.1",
  arch_the_home_alive: "m2.5 11 9.5-8 9.5 8M5 10v10h5v-6h4v6h5V10",
  arch_sky_village: "M3 20V9h5v11M8 12h3V4h6v16m0-9h4v9M2 20h20M14 7v.4m0 3v.4m0 3v.4",
  game_twin_gallery: "M3 20V9a4.5 4.5 0 0 1 9 0v11zm9 0V9a4.5 4.5 0 0 1 9 0v11zM8 20v-7m8 7v-7",
  photo_nyc_storybook: "M2 7h5l2-3h6l2 3h5v13H2zM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  game_shenzhen_waters: "M2 7l6 5-6 5zM8 12q7-11 14 0-7 11-14 0Zm9-1v.5",
  tool_voxnip: "M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M8 9v5m4-7v10m4-7v4",
  game_detective_study: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6M7 10a3 3 0 0 1 3-3",
};

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function stampColor(tint: string) {
  const rgb = Number.parseInt(tint.slice(1), 16);
  const light = .299 * (rgb >> 16) + .587 * ((rgb >> 8) & 255) + .114 * (rgb & 255);
  return light < 123 ? "#fffefa" : "#191b20";
}

function useReel(mode: Mode, selected: string) {
  const rail = useRef<HTMLDivElement>(null);
  const motion = useRef({ step: 0, inset: 0, offset: 0, frame: 0, seam: -1 });
  const drag = useRef({ id: -1, x: 0, y: 0, last: 0, time: 0, speed: 0, moved: false });

  // One real button per work. Move a spine to the far end only after it clears
  // the viewport. One empty slot separates successive catalogue runs.
  const move = useCallback((dx: number) => {
    const row = rail.current!;
    const m = motion.current;
    if (!m.step) return;
    const period = m.step * (catalogue.length + 1);
    m.offset = ((m.offset + dx) % period + period) % period;
    row.style.transform = `translate3d(${m.offset}px,0,0)`;
    const seam = Math.max(0, Math.floor((period - m.inset - m.offset) / m.step));
    if (m.seam === seam) return;
    m.seam = seam;
    for (let i = 0; i < row.children.length; i++) {
      const slot = row.children[i] as HTMLElement;
      slot.style.transform = i >= seam ? `translateX(-${period}px)` : "";
    }
  }, []);

  function stop() {
    cancelAnimationFrame(motion.current.frame);
    motion.current.frame = 0;
  }

  const reveal = useCallback((slot: Element) => {
    const rect = slot.getBoundingClientRect();
    const view = rail.current!.parentElement!.getBoundingClientRect();
    if (rect.left < view.left || rect.right > view.right) {
      stop();
      // A partially visible card must stay under the finger for the second tap.
      if (rect.right <= view.left || rect.left >= view.right) {
        move((view.left + view.right - rect.left - rect.right) / 2);
      } else move(rect.left < view.left ? view.left - rect.left : view.right - rect.right);
    }
  }, [move]);

  useLayoutEffect(() => {
    const row = rail.current!;
    const first = row.firstElementChild as HTMLElement;
    const measure = () => {
      const m = motion.current;
      const step = first.getBoundingClientRect().width;
      if (!step) return;
      if (m.step) m.offset *= step / m.step;
      m.step = step;
      m.inset = first.offsetLeft;
      m.seam = -1;
      move(0);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(first);
    observer.observe(row);
    measure();
    return () => observer.disconnect();
  }, [move]);

  useLayoutEffect(() => {
    drag.current.id = -1;
    return stop;
  }, [mode]);

  useLayoutEffect(() => {
    const i = catalogue.findIndex(item => item.id === selected);
    if (i >= 0) reveal(rail.current!.children[i]);
  }, [selected, reveal]);

  function down(e: PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary) { drag.current.moved = true; return; }
    if (e.button !== 0) return;
    stop();
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, last: e.clientX,
      time: e.timeStamp, speed: 0, moved: false };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }

  function pan(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (d.id !== e.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
    d.moved = true;
    const dx = e.clientX - d.last;
    const dt = Math.max(4, e.timeStamp - d.time);
    d.speed += (dx / dt - d.speed) * (1 - Math.exp(-dt / 32));
    d.time = e.timeStamp;
    d.last = e.clientX;
    move(dx);
  }

  function up(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (d.id !== e.pointerId) return;
    d.id = -1;
    if (!d.moved || reduced() || e.timeStamp - d.time > 80) return;
    let speed = Math.max(-4, Math.min(4, d.speed));
    let time = performance.now();
    const coast = (now: number) => {
      const decay = Math.exp(-Math.max(0, now - time) / 260);
      move(speed * 260 * (1 - decay));
      speed *= decay;
      time = now;
      motion.current.frame = Math.abs(speed) > .025 ? requestAnimationFrame(coast) : 0;
    };
    motion.current.frame = requestAnimationFrame(coast);
  }

  function direction(current: string, x: number): -1 | 1 {
    const i = catalogue.findIndex(item => item.id === current);
    if (i < 0) return -1;
    const row = rail.current!;
    const old = row.children[i].querySelector(".md-cap")!.getBoundingClientRect();
    const view = row.parentElement!.getBoundingClientRect();
    const period = motion.current.step * (catalogue.length + 1);
    let dx = old.left + old.width / 2 - x;
    if ((old.right <= view.left || old.left >= view.right) && Math.abs(dx) > period / 2) {
      dx -= Math.sign(dx) * period;
    }
    return dx > 0 ? 1 : -1;
  }

  return { rail, drag, direction, reveal, handlers: {
    onPointerDown: down, onPointerMove: pan, onPointerUp: up,
    onPointerCancel: () => { drag.current.id = -1; },
    onWheel: (e: React.WheelEvent) => {
      stop();
      move(-(Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * (e.deltaMode === 1 ? 16 : 1));
    },
  } };
}

// A fling can suppress the next synthetic click. Commit touch taps on
// release and leave native clicks for mouse, keyboard and assistive input.
function DrawerButton({ onTap, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
  onTap: (button: HTMLButtonElement, pointer: boolean) => void;
}) {
  return <button type="button" {...props}
    onPointerUp={e => {
      if (e.pointerType === "touch" && e.isPrimary && e.currentTarget.contains(document.elementFromPoint(e.clientX, e.clientY))) {
        onTap(e.currentTarget, true);
      }
    }}
    onClick={e => onTap(e.currentTarget, !!e.detail)} />;
}

export function MediaDrawer({ mode, current, highlight, language, onMode, onPick }: DrawerProps) {
  const zh = language === "zh";
  const works = zh ? "作品" : "Works";
  const collapse = () => onMode(current ? "peek" : "closed");
  const id = useId();
  const { rail, handlers, drag, reveal, direction } = useReel(mode, highlight || current);
  const effects = useRef<HTMLDivElement>(null);
  const touch = useRef(false);
  const open = mode === "open";
  const raised = open && catalogue.find(item => item.id === highlight);

  useLayoutEffect(() => {
    if (mode === "closed") effects.current!.replaceChildren();
  }, [mode]);

  return <nav className="media-drawer" data-mode={mode} aria-label={works}
    onPointerDownCapture={e => { touch.current = e.pointerType === "touch"; }}
    onClickCapture={e => {
      // After release, another control can occupy the same screen coordinates.
      if (e.detail && touch.current) e.stopPropagation();
    }}
    onKeyDown={e => {
      if (open && e.key === "Escape") {
        e.stopPropagation();
        collapse();
      }
    }}>
    <DrawerButton className="md-trigger" aria-controls={id} aria-expanded={open}
      inert={mode !== "closed"} onTap={(button, pointer) => {
        if (pointer && !reduced()) scatter(effects.current!, button.firstElementChild as HTMLElement);
        onMode("open");
      }}><span>{works}</span></DrawerButton>
    <div id={id} className="md-tray" inert={mode === "closed"}>
      <div className="md-window" {...handlers}>
        <div className="md-reel" ref={rail}>
          {catalogue.map((item, index) => {
            const name = item.spine[language];
            const selected = item.id === highlight;
            const active = item.id === current;
            return <div className="md-slot" key={item.id}>
              <DrawerButton className="md-key" data-project={item.id}
                aria-pressed={open ? selected : undefined} aria-current={active || undefined}
                aria-label={selected ? (zh ? "打开" : "Open ") + name : open ? name : (zh ? "展开作品" : "Show works") + " · " + name}
                onFocus={e => {
                  if (e.currentTarget.matches(":focus-visible")) reveal(e.currentTarget.parentElement!);
                }}
                onKeyDown={e => {
                  const target = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: catalogue.length - 1 }[e.key];
                  if (target === undefined) return;
                  e.preventDefault();
                  const slot = rail.current!.children[(target + catalogue.length) % catalogue.length];
                  (slot.firstElementChild as HTMLButtonElement).focus({ preventScroll: true });
                }}
                onTap={(button, pointer) => {
                  if (pointer && drag.current.moved) return;
                  if (!open) return onMode("open");
                  const face = button.firstElementChild as HTMLElement;
                  const head = face.firstElementChild!.getBoundingClientRect();
                  const origin = { x: head.left + head.width / 2, y: head.top + head.height / 2 };
                  const side = direction(current, origin.x);
                  if (selected && pointer && !reduced()) scatter(effects.current!, face, item.color);
                  onPick(item.id, side, origin);
                }}>
                <span className="md-card" aria-hidden="true"
                  style={{ "--tint": item.color, "--stamp": stampColor(item.color) } as CSSProperties}>
                  <span className="md-cap">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.15"
                      strokeLinecap="round" strokeLinejoin="round">{selected ? <path className="md-play" fill="currentColor" d="M7 5.5 18 12 7 18.5Z" /> : <path d={marks[item.id]} />}</svg>
                  </span>
                  <span className="md-print"><span data-long={name.length > 17}>{name}</span></span>
                </span>
              </DrawerButton>
            </div>;
          })}
        </div>
      </div>
    </div>
    <div className="md-lip" {...handlers}>
      {raised && <span className="md-subject" role="status">
        {raised.subject[language]}<span>{raised.code}</span>
      </span>}
    </div>
    <DrawerButton className="md-collapse" inert={!open} aria-controls={id}
      aria-label={zh ? "收起作品" : "Collapse works"} onTap={collapse}>
      <svg width="16" height="11" viewBox="0 0 16 11" fill="currentColor" aria-hidden="true">
        <path d="M1 1h14L8 10z" />
      </svg>
    </DrawerButton>
    <div className="md-effects" ref={effects} aria-hidden="true" />
  </nav>;
}

function scatter(layer: HTMLElement, source: HTMLElement, tint?: string) {
  const box = layer.getBoundingClientRect();
  const rect = source.getBoundingClientRect();
  const x = rect.left - box.left;
  const y = rect.top - box.top;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const ghost = source.cloneNode(true) as HTMLElement;
  Object.assign(ghost.style, { left: x + "px", top: y + "px", width: rect.width + "px", height: rect.height + "px" });
  const { font, color } = getComputedStyle(source);
  const pixels: { x: number; y: number; color: string; spread: number; size: number }[] = [];
  if (tint) {
    const head = source.firstElementChild!.getBoundingClientRect().height;
    for (let i = 0; i < 480; i++) {
      const dy = Math.random() * rect.height;
      pixels.push({ x: Math.random() * rect.width, y: dy,
        color: dy < head || i % 4 === 0 ? tint : i % 3 ? "#eeeeea" : "#24252a",
        spread: Math.random() - .5, size: 1 + Math.random() * 2.8 });
    }
  } else {
    canvas.width = Math.ceil(rect.width);
    canvas.height = Math.ceil(rect.height);
    ctx.font = font;
    ctx.textBaseline = "middle";
    ctx.fillText(source.textContent!, 0, canvas.height / 2);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let row = 0; row < canvas.height; row += 2) for (let col = 0; col < canvas.width; col += 2) {
      if (data[(row * canvas.width + col) * 4 + 3] > 64) {
        pixels.push({ x: col, y: row, color, spread: Math.random() - .5, size: 1 + Math.random() * 1.7 });
      }
    }
  }
  canvas.width = box.width;
  canvas.height = box.height;
  layer.replaceChildren(ghost, canvas);
  if (tint) source.animate([{ opacity: 0 }, { opacity: 0, offset: .6 }, { opacity: 1 }], 480);
  const rise = tint ? y - box.height * .29 : layer.parentElement!.querySelector(".md-tray")!.clientHeight;
  const drift = tint ? (box.width / 2 - x - rect.width / 2) * .7 : 8;
  const start = performance.now();
  const tick = (now: number) => {
    if (!canvas.isConnected) return;
    const t = Math.min(1, Math.max(0, (now - start) / (tint ? 620 : 500)));
    const lift = 1 - (1 - Math.min(1, t * (tint ? 1.25 : 1.6))) ** 3;
    const split = Math.max(0, Math.min(1, (t - .2) * (tint ? 2.7 : 7)));
    ghost.style.transform = `translate3d(${drift * lift}px,${-rise * lift}px,0)`;
    ghost.style.clipPath = `inset(${100 * split}% 0 0)`;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const p of pixels) {
      const v = p.y / rect.height;
      if (v > split) continue;
      const a = (t - .2 - v * (tint ? .37 : .14)) / (.8 - v * (tint ? .37 : .14));
      ctx.fillStyle = p.color;
      ctx.globalAlpha = Math.max(0, 1 - a * a);
      ctx.fillRect(x + p.x + drift * lift + p.spread * a * (tint ? box.width * .82 : 105),
        y + p.y - rise * lift - a * (p.size * 27 + (tint ? p.y : 0)), p.size, p.size);
    }
    if (t < 1) requestAnimationFrame(tick);
    else layer.replaceChildren();
  };
  requestAnimationFrame(tick);
}
