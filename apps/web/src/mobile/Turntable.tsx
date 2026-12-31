import { useEffect, useEffectEvent, useRef, useState } from "react";
import { cabinetGesture } from "./cabinetGesture";
import { centre, combineView, type StudioView } from "./studioView";
import { frameFor, homeFrame, pickTurntable } from "./turntableFrames";
import lightSheet from "./turntable-light.webp";
import darkSheet from "./turntable-dark.webp";

const width = 376, height = 390;

// The poster remains underneath until a requested angle has decoded. No
// sheet is fetched for a normal visit that proceeds directly into 3D.
export function Turntable({ view, dark, highlight, onSelect, onHold, loading, onFirstFrame, language }: {
  view: StudioView; dark: boolean; highlight: string; onSelect: (id: string) => void;
  onHold: (pressed: boolean) => void;
  onFirstFrame: (ready: boolean) => void;
  loading: boolean; language: "en" | "zh";
}) {
  const surface = useRef<HTMLCanvasElement>(null);
  const sheetCanvas = useRef<HTMLCanvasElement>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const [ready, setPainted] = useState(false);
  useEffect(() => { preview.current?.dispatchEvent(new Event("studio-paint")); }, [dark, highlight]);
  const shown = useRef(homeFrame);
  const select = useEffectEvent((index: number, x: number, y: number) => {
    const id = pickTurntable(index, x, y, highlight);
    if (id) onSelect(id);
    else view.setHand(centre);
  });
  useEffect(() => {
    const canvas = preview.current!;
    const control = new AbortController();
    const lost = () => { control.abort(); setPainted(false); onFirstFrame(true); };
    canvas.addEventListener("webglcontextlost", lost);
    if (loading) {
      void import("./cabinet").then(({ cabinet }) => cabinet(canvas, view, control.signal))
        .then(() => { if (!control.signal.aborted) setPainted(true); })
        .catch(() => { if (!control.signal.aborted) setPainted(false); })
        .finally(() => { if (!control.signal.aborted) onFirstFrame(true); });
    }
    return () => {
      canvas.removeEventListener("webglcontextlost", lost);
      control.abort();
    };
  }, [view, loading, onFirstFrame]);
  const zh = language === "zh";
  useEffect(() => () => onHold(false), [onHold]);
  useEffect(() => {
    const canvas = sheetCanvas.current!;
    if (ready && loading) return;
    const poster = canvas.parentElement!.querySelector<HTMLElement>(".studio-poster");
    const context = canvas.getContext("2d")!;
    const sheet = new Image();
    let wanted = homeFrame;
    function paint() {
      if (wanted === shown.current) return;
      if (wanted === homeFrame) context.clearRect(0, 0, width, height);
      else {
        if (!sheet.naturalWidth) return;
        context.drawImage(sheet, (wanted % 9) * width, Math.floor(wanted / 9) * height,
          width, height, 0, 0, width, height);
      }
      shown.current = wanted;
    }
    sheet.onload = paint;
    const unsubscribe = view.subscribe((hand, tilt) => {
      const { zoom = 1, panX = 0, panY = 0 } = view.pose;
      const matrix = `translate3d(${panX*100}%,${panY*100}%,0) scale(${zoom})`;
      canvas.style.transform = matrix;
      if (poster) poster.style.transform = matrix;
      wanted = frameFor(combineView(hand, tilt));
      if (wanted !== homeFrame && !sheet.src) sheet.src = dark ? darkSheet : lightSheet;
      paint();
    });
    return () => {
      unsubscribe();
      sheet.onload = null;
      context.clearRect(0, 0, width, height);
      canvas.style.transform = "";
      if (poster) poster.style.transform = "";
      shown.current = homeFrame;
    };
  }, [dark, view, ready, loading]);

  useEffect(() => {
    const canvas = surface.current!;
    return cabinetGesture(canvas, {
      enabled: () => true,
      start: () => onHold(true),
      read: () => view.hand,
      framing: () => view.frame,
      change: view.setHand,
      hold: () => false,
      finish: () => onHold(false),
      tap(start) {
        const bounds = canvas.getBoundingClientRect();
        const pad = parseFloat(getComputedStyle(canvas).paddingTop);
        const scale = Math.min(bounds.width / width, (bounds.height - pad) / height);
        const { zoom = 1, panX = 0, panY = 0 } = view.pose;
        const x = (start.clientX - bounds.left - bounds.width * (.5 + panX)) / (scale * width * zoom);
        const y = (start.clientY - bounds.top - (bounds.height + pad * zoom) / 2 - bounds.height * panY) / (scale * height * zoom);
        select(frameFor(combineView(view.hand, view.tilt)), (x + .5) * 1000, (y + .5) * 1000);
        onHold(false);
      },
    });
  }, [view, onHold]);

  return <>
    <canvas ref={preview} data-night={dark} data-highlight={highlight} aria-hidden="true" data-cabinet={ready && loading ? "mesh" : "pending"}
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%", zIndex: 2,
        pointerEvents: "none", visibility: ready && loading ? "visible" : "hidden" }} />
    <canvas ref={sheetCanvas} className="studio-angle" aria-hidden="true" width={width} height={height} />
    <canvas className="studio-turntable" ref={surface} width={width} height={height}
      aria-label={zh ? "拖动机身转动视角，点屏幕看作品，点小树看简介，点手记看日志" : "Drag to rotate. Tap the screen, tree or journal to open it."} />
    {!(ready && loading) && <span className="studio-view-mode" role="status">
      {loading ? (zh ? "正在载入 3D" : "Loading 3D") : (zh ? "轻量模式" : "Lightweight view")}
    </span>}
  </>;
}
