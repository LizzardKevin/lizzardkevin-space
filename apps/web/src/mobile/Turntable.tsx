import { useEffect, useRef, type PointerEvent } from "react";
import { beginTurn, centre, combineView, type StudioView } from "./studioView";
import { frameFor, homeFrame, pickTurntable } from "./turntableFrames";
import lightSheet from "./turntable-light.webp";
import darkSheet from "./turntable-dark.webp";

const width = 376, height = 390;

// The poster remains underneath until a requested angle has decoded. No
// sheet is fetched for a normal visit that proceeds directly into 3D.
export function Turntable({ view, dark, onSelect, onHold, loading, language }: {
  view: StudioView; dark: boolean; onSelect: (id: string) => void;
  onHold: (pressed: boolean) => void;
  loading: boolean; language: "en" | "zh";
}) {
  const surface = useRef<HTMLCanvasElement>(null);
  const shown = useRef(homeFrame);
  const zh = language === "zh";
  useEffect(() => () => onHold(false), [onHold]);
  useEffect(() => {
    const canvas = surface.current!;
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
      wanted = frameFor(combineView(hand, tilt));
      if (wanted !== homeFrame && !sheet.src) sheet.src = dark ? darkSheet : lightSheet;
      paint();
    });
    return () => {
      unsubscribe();
      sheet.onload = null;
      context.clearRect(0, 0, width, height);
      shown.current = homeFrame;
    };
  }, [dark, view]);

  function press(e: PointerEvent<HTMLCanvasElement>) {
    const canvas = e.currentTarget;
    const start = e.nativeEvent;
    const tap = () => {
      // Match object-fit: contain in the available area below the controls.
      const bounds = canvas.getBoundingClientRect();
      const pad = parseFloat(getComputedStyle(canvas).paddingTop);
      const scale = Math.min(bounds.width / width, (bounds.height - pad) / height);
      const x = (start.clientX - bounds.left - bounds.width / 2) / (scale * width);
      const y = (start.clientY - bounds.top - (bounds.height + pad) / 2) / (scale * height);
      const id = pickTurntable(shown.current, (x + .5) * 1000, (y + .5) * 1000);
      if (id) onSelect(id);
      else view.setHand(centre);
    };
    if (beginTurn(canvas, start, view.hand, view.setHand, tap, () => onHold(false))) {
      onHold(true);
      e.preventDefault();
    }
  }
  return <>
    <canvas className="studio-turntable" ref={surface} width={width} height={height} onPointerDown={press}
      aria-label={zh ? "拖动机身转动视角，点屏幕看作品，点小树看简介，点手记看日志" : "Drag to rotate. Tap the screen, tree or journal to open it."} />
    <span className="studio-view-mode" role="status">
      {loading ? (zh ? "正在载入 3D" : "Loading 3D") : (zh ? "轻量模式" : "Lightweight view")}
    </span>
  </>;
}
